import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Trash2,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";

import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import {
  channelNames,
  channelName,
  supportsSigning,
  methodPayload,
  tokenLabels,
  type NotificationChannel,
} from "@/lib/tenantNotifications";
import { TablePagination } from "@/components/common/TablePagination";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ACTION_TYPE_OPTIONS,
  type ActionKind,
  actionTypeLabel,
  arrayToCsv,
  csvToArray,
  inferActionKind,
  mergeLegacyActionConfig,
  pickActionTypeByKind,
  safeParseJSON,
} from "./shared";

type ActionFormState = {
  name: string;
  kind: ActionKind;
  actionType: string;
  enabled: boolean;
  dimensionId: string;
  rateLimitSeconds: string;
  tagFilterInput: string;

  webhook: string;
  method: string;
  secret: string;

  botToken: string;
  chatId: string;
  msgType: string;
  headersJson: string;

  network: string;
  address: string;
  appName: string;
  facility: string;
  severity: string;

  dispatchTaskId: string;
  dispatchProbeIds: string;
  useEventProbe: boolean;
};

const DEFAULT_ACTION_FORM: ActionFormState = {
  name: "",
  kind: "channel",
  actionType: "TelegramAction",
  enabled: true,
  dimensionId: "none",
  rateLimitSeconds: "300",
  tagFilterInput: "",

  webhook: "",
  method: "POST",
  secret: "",

  botToken: "",
  chatId: "",
  msgType: "markdown",
  headersJson: "",

  network: "udp",
  address: "",
  appName: "watchtower",
  facility: "1",
  severity: "5",

  dispatchTaskId: "",
  dispatchProbeIds: "",
  useEventProbe: true,
};

function normalizeActionFormByKind(form: ActionFormState): ActionFormState {
  const options = ACTION_TYPE_OPTIONS.filter((x) => x.kind === form.kind);
  const valid = options.some((x) => x.value === form.actionType);
  return {
    ...form,
    actionType: valid ? form.actionType : pickActionTypeByKind(form.kind),
  };
}

function buildActionPayload(form: ActionFormState) {
  const rateLimit = Number(form.rateLimitSeconds || 0);
  const tagFilter = csvToArray(form.tagFilterInput);

  const payload: any = {
    name: form.name.trim(),
    kind: form.kind,
    actionType: form.actionType,
    enabled: form.enabled,
    dimensionId: form.dimensionId === "none" ? 0 : Number(form.dimensionId),
    rateLimitSeconds: Number.isFinite(rateLimit) ? rateLimit : 0,
    tagFilter,
  };

  let config: any = {};

  switch (form.actionType) {
    case "WebhookAction": {
      const headersParsed = safeParseJSON(form.headersJson || "{}");
      if (!headersParsed.ok) {
        throw new Error(`Headers JSON 无效: ${headersParsed.error}`);
      }
      config = {
        webhook: form.webhook.trim(),
        method: form.method.trim() || "POST",
        ...(form.headersJson.trim() && { headers: headersParsed.value }),
      };
      payload.webhook = config.webhook;
      payload.method = config.method;
      break;
    }
    case "TelegramAction": {
      config = {
        webhook: form.webhook.trim(),
        botToken: form.botToken.trim(),
        chatId: form.chatId.trim(),
      };
      if (config.webhook) payload.webhook = config.webhook;
      break;
    }
    case "WeComAction": {
      config = {
        webhook: form.webhook.trim(),
        msgType: form.msgType || "markdown",
      };
      payload.webhook = config.webhook;
      break;
    }
    case "FeishuAction": {
      config = {
        webhook: form.webhook.trim(),
        secret: form.secret.trim(),
      };
      payload.webhook = config.webhook;
      if (config.secret) payload.secret = config.secret;
      break;
    }
    case "DingtalkAction": {
      config = {
        webhook: form.webhook.trim(),
        secret: form.secret.trim(),
        msgType: form.msgType || "markdown",
      };
      payload.webhook = config.webhook;
      if (config.secret) payload.secret = config.secret;
      break;
    }
    case "SyslogAction": {
      config = {
        network: form.network || "udp",
        address: form.address.trim(),
        appName: form.appName.trim() || "watchtower",
        facility: Number(form.facility || 1),
        severity: Number(form.severity || 5),
      };
      payload.webhook = config.address;
      break;
    }
    case "DispatchOneTimeTaskAction": {
      config = {
        taskId: Number(form.dispatchTaskId || 0),
        probeIds: csvToArray(form.dispatchProbeIds).map((x) => Number(x)),
        useEventProbe: form.useEventProbe,
      };
      break;
    }
    default:
      config = {};
  }

  payload.config = config;
  return payload;
}

function actionToForm(item: any): ActionFormState {
  const cfg = mergeLegacyActionConfig(item);
  const kind = inferActionKind(item);
  return normalizeActionFormByKind({
    ...DEFAULT_ACTION_FORM,
    name: item?.name || "",
    kind,
    actionType: item?.actionType || pickActionTypeByKind(kind),
    enabled: item?.enabled !== false,
    dimensionId:
      Number(item?.dimensionId || 0) > 0 ? String(item.dimensionId) : "none",
    rateLimitSeconds: String(item?.rateLimitSeconds ?? 300),
    tagFilterInput: arrayToCsv(item?.tagFilter || []),

    webhook: "",
    method: cfg?.method || "POST",
    secret: "",

    botToken: "",
    chatId: "",
    msgType: cfg?.msgType || "markdown",
    headersJson: "",

    network: cfg?.network || "udp",
    address: cfg?.address || "",
    appName: cfg?.appName || "watchtower",
    facility: String(cfg?.facility ?? 1),
    severity: String(cfg?.severity ?? 5),

    dispatchTaskId: String(cfg?.taskId ?? ""),
    dispatchProbeIds: Array.isArray(cfg?.probeIds)
      ? cfg.probeIds.join(", ")
      : "",
    useEventProbe: cfg?.useEventProbe !== false,
  });
}

export function AlertMethodPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { isTenant, canWrite } = useWorkspace();
  const editable = !isTenant || canWrite;

  const [searchQuery, setSearchQuery] = useState("");
  const [dimensionFilter, setDimensionFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [testingActionID, setTestingActionID] = useState<number | null>(null);
  const [form, setForm] = useState<ActionFormState>(DEFAULT_ACTION_FORM);
  const [tenantForm, setTenantForm] = useState<{
    name: string;
    channel: NotificationChannel;
    enabled: boolean;
    webhook: string;
    signingSecret: string;
    token: string;
    chatId: string;
  }>({
    name: "",
    channel: "inbox",
    enabled: true,
    webhook: "",
    signingSecret: "",
    token: "",
    chatId: "",
  });

  const {
    data: methods = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["actions", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/ops/methods" : "/actions"),
  });
  const { data: dimensions = [] } = useQuery({
    queryKey: ["dimensions"],
    queryFn: () => apiGet("/dimensions"),
    enabled: !isTenant,
  });
  const dimensionNameMap = useMemo(() => {
    const map: Record<number, string> = {};
    (Array.isArray(dimensions) ? dimensions : []).forEach((dim: any) => {
      map[Number(dim.id)] = dim.name || `维度#${dim.id}`;
    });
    return map;
  }, [dimensions]);

  const createActionMut = useMutation({
    mutationFn: (payload: any) =>
      apiPost(isTenant ? "/tenant/ops/methods" : "/actions", payload),
    onSuccess: () => {
      toast.success("告警方式创建成功");
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: ["actions"] });
      qc.invalidateQueries({ queryKey: ["alertPolicies"] });
    },
    onError: (err: any) => toast.error(`创建失败: ${err.message}`),
  });

  const updateActionMut = useMutation({
    mutationFn: ({ id, payload }: { id: number | string; payload: any }) =>
      apiPut(isTenant ? `/tenant/ops/methods/${id}` : `/actions/${id}`, payload),
    onSuccess: () => {
      toast.success("告警方式更新成功");
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: ["actions"] });
      qc.invalidateQueries({ queryKey: ["alertPolicies"] });
    },
    onError: (err: any) => toast.error(`更新失败: ${err.message}`),
  });

  const deleteActionMut = useMutation({
    mutationFn: (id: number | string) =>
      apiDelete(isTenant ? `/tenant/ops/methods/${id}` : `/actions/${id}`),
    onSuccess: () => {
      toast.success("告警方式已删除");
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ["actions"] });
      qc.invalidateQueries({ queryKey: ["alertPolicies"] });
    },
    onError: (err: any) => toast.error(`删除失败: ${err.message}`),
  });
  const testActionMut = useMutation({
    mutationFn: (id: number) => apiPost(`/actions/${id}/test`),
    onSuccess: () => {
      toast.success("测试通知发送成功");
    },
    onError: (err: any) => toast.error(`测试失败: ${err.message}`),
    onSettled: () => setTestingActionID(null),
  });

  const filteredMethods = (Array.isArray(methods) ? methods : [])
    .filter((m: any) => isTenant || inferActionKind(m) === "channel")
    .filter((m: any) =>
      isTenant || dimensionFilter === "all"
        ? true
        : Number(m.dimensionId || 0) === Number(dimensionFilter),
    )
    .filter((m: any) => {
      const keyword = searchQuery.toLowerCase();
      return (
        (m.name || "").toLowerCase().includes(keyword) ||
        (m.actionType || "").toLowerCase().includes(keyword) ||
        channelName(m.channel).toLowerCase().includes(keyword)
      );
    });

  const {
    page,
    pageSize,
    total,
    totalPages,
    pagedItems: pagedMethods,
    setPage,
    setPageSize,
  } = useTablePagination(filteredMethods);

  const openNew = () => {
    setEditingItem(null);
    if (isTenant) {
      setTenantForm({
        name: "",
        channel: "inbox",
        enabled: true,
        webhook: "",
        signingSecret: "",
        token: "",
        chatId: "",
      });
      setDialogOpen(true);
      return;
    }
    setForm({
      ...DEFAULT_ACTION_FORM,
      kind: "channel",
      actionType: pickActionTypeByKind("channel"),
    });
    setDialogOpen(true);
  };

  const openEdit = (item: any) => {
    setEditingItem(item);
    if (isTenant) {
      setTenantForm({
        name: item.name || "",
        channel: (item.channel || "inbox") as NotificationChannel,
        enabled: item.enabled !== false,
        webhook: "",
        signingSecret: "",
        token: "",
        chatId: "",
      });
      setDialogOpen(true);
      return;
    }
    setForm({
      ...actionToForm(item),
      kind: "channel",
    });
    setDialogOpen(true);
  };

  const submitAction = () => {
    if (isTenant) {
      if (!tenantForm.name.trim()) {
        toast.error("方式名称不能为空");
        return;
      }
      let payload: any;
      try {
        payload = methodPayload(
          tenantForm.name,
          tenantForm.enabled,
          tenantForm.channel,
          {
            webhook: tenantForm.webhook,
            signingSecret: tenantForm.signingSecret,
            token: tenantForm.token,
            chatId: tenantForm.chatId,
          },
          !!editingItem,
        );
      } catch (e: any) {
        toast.error(e?.message || "参数不合法");
        return;
      }
      if (editingItem?.id) {
        updateActionMut.mutate({ id: editingItem.id, payload });
      } else {
        createActionMut.mutate(payload);
      }
      return;
    }
    if (!form.name.trim()) {
      toast.error("方式名称不能为空");
      return;
    }

    let payload: any;
    try {
      payload = buildActionPayload({
        ...form,
        kind: "channel",
      });
    } catch (e: any) {
      toast.error(e?.message || "参数不合法");
      return;
    }

    if (editingItem?.id) {
      updateActionMut.mutate({ id: editingItem.id, payload });
    } else {
      createActionMut.mutate(payload);
    }
  };

  const saving = createActionMut.isPending || updateActionMut.isPending;
  const actionTypeOptions = useMemo(
    () => ACTION_TYPE_OPTIONS.filter((x) => x.kind === "channel"),
    [],
  );

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">{t("alert.method")}</h2>
        </div>
        <div className="flex items-center space-x-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="搜索告警方式..."
              className="w-72 pl-8"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          {!isTenant && (
            <Select value={dimensionFilter} onValueChange={setDimensionFilter}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="筛选维度" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部维度</SelectItem>
                {(Array.isArray(dimensions) ? dimensions : []).map((dim: any) => (
                  <SelectItem key={dim.id} value={String(dim.id)}>
                    {dim.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="icon" onClick={() => refetch()}>
                <RotateCw className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>刷新</TooltipContent>
          </Tooltip>
          {editable && (
            <Button onClick={openNew}>
              <Plus className="mr-2 h-4 w-4" />
              新建方式
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1">
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <Table className={isTenant ? "" : "min-w-[980px]"}>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[80px]">ID</TableHead>
                  <TableHead>{t("common.name")}</TableHead>
                  <TableHead>类型</TableHead>
                  {!isTenant && (
                    <>
                      <TableHead>维度</TableHead>
                      <TableHead>限流</TableHead>
                    </>
                  )}
                  <TableHead>{t("common.status")}</TableHead>
                  {editable && (
                    <TableHead className="text-right w-[160px]">
                      {t("common.actions")}
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell
                      colSpan={isTenant ? (editable ? 5 : 4) : 7}
                      className="h-32 text-center text-muted-foreground"
                    >
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : filteredMethods.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={isTenant ? (editable ? 5 : 4) : 7}
                      className="h-32 text-center text-muted-foreground"
                    >
                      {t("common.noData")}
                    </TableCell>
                  </TableRow>
                ) : (
                  pagedMethods.map((m: any) => {
                    return (
                      <TableRow key={m.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {m.id}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Megaphone className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">{m.name}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="font-mono">
                            {isTenant ? channelName(m.channel) : actionTypeLabel(m.actionType)}
                          </Badge>
                        </TableCell>
                        {!isTenant && (
                          <>
                            <TableCell>
                              {Number(m.dimensionId || 0) > 0
                                ? dimensionNameMap[Number(m.dimensionId)] ||
                                  `维度#${m.dimensionId}`
                                : "-"}
                            </TableCell>
                            <TableCell>{m.rateLimitSeconds || 0}s</TableCell>
                          </>
                        )}
                        <TableCell>
                          {m.enabled !== false ? (
                            <Badge variant="secondary">启用</Badge>
                          ) : (
                            <Badge variant="secondary">停用</Badge>
                          )}
                        </TableCell>
                        {editable && (
                          <TableCell>
                            <div className="flex justify-end items-center gap-1">
                              {isTenant ? (
                                <Switch
                                  size="sm"
                                  checked={m.enabled !== false}
                                  disabled={updateActionMut.isPending}
                                  onCheckedChange={(checked) =>
                                    updateActionMut.mutate({
                                      id: m.id,
                                      payload: methodPayload(
                                        m.name,
                                        !!checked,
                                        (m.channel || "inbox") as NotificationChannel,
                                        {},
                                        true,
                                      ),
                                    })
                                  }
                                />
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-muted-foreground hover:text-foreground"
                                  onClick={() => {
                                    setTestingActionID(m.id);
                                    testActionMut.mutate(m.id);
                                  }}
                                  disabled={
                                    testActionMut.isPending &&
                                    testingActionID === m.id
                                  }
                                >
                                  {testActionMut.isPending &&
                                  testingActionID === m.id ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <Volume2 className="h-4 w-4" />
                                  )}
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-muted-foreground hover:text-foreground"
                                onClick={() => openEdit(m)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-muted-foreground hover:text-destructive"
                                onClick={() => setDeleteTarget(m)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </Card>

        <TablePagination
          className="px-4 py-3"
          page={page}
          pageSize={pageSize}
          total={total}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className={isTenant ? "max-h-[90vh] overflow-y-auto sm:max-w-[560px]" : "max-h-[90vh] overflow-y-auto sm:max-w-[900px]"}>
          <DialogHeader>
            <DialogTitle>
              {editingItem ? "编辑告警方式" : "新建告警方式"}
            </DialogTitle>
            <DialogDescription>配置通知渠道参数。</DialogDescription>
          </DialogHeader>

          {isTenant ? (
            <div className="grid gap-4 py-2">
              <div className="grid gap-2">
                <Label>名称</Label>
                <Input
                  maxLength={256}
                  value={tenantForm.name}
                  onChange={(e) =>
                    setTenantForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label>渠道类型</Label>
                <Select
                  value={tenantForm.channel}
                  disabled={!!editingItem}
                  onValueChange={(v) =>
                    setTenantForm((prev) => ({
                      ...prev,
                      channel: v as NotificationChannel,
                      webhook: "",
                      signingSecret: "",
                      token: "",
                      chatId: "",
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(channelNames).map(([id, label]) => (
                      <SelectItem key={id} value={id}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {tokenLabels[tenantForm.channel] && (
                <>
                  <div className="grid gap-2">
                    <Label>{tokenLabels[tenantForm.channel]}</Label>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      spellCheck={false}
                      value={tenantForm.token}
                      onChange={(e) =>
                        setTenantForm((prev) => ({ ...prev, token: e.target.value }))
                      }
                    />
                  </div>
                  {tenantForm.channel === "telegram" && (
                    <div className="grid gap-2">
                      <Label>Chat ID</Label>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        spellCheck={false}
                        value={tenantForm.chatId}
                        onChange={(e) =>
                          setTenantForm((prev) => ({ ...prev, chatId: e.target.value }))
                        }
                      />
                    </div>
                  )}
                  {editingItem && (
                    <p className="text-xs text-muted-foreground">
                      {tenantForm.channel === "telegram"
                        ? "留空沿用当前凭据。更换时请同时填写 Bot Token 和 Chat ID。"
                        : "留空沿用当前凭据。"}
                    </p>
                  )}
                </>
              )}
              {tenantForm.channel !== "inbox" && !tokenLabels[tenantForm.channel] && (
                <>
                  <div className="grid gap-2">
                    <Label>
                      {tenantForm.channel === "slack"
                        ? "Slack Incoming Webhook"
                        : `${channelNames[tenantForm.channel]}机器人 Webhook`}
                    </Label>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      spellCheck={false}
                      maxLength={2048}
                      value={tenantForm.webhook}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTenantForm((prev) => ({
                          ...prev,
                          webhook: val,
                          signingSecret: val.trim() ? prev.signingSecret : "",
                        }));
                      }}
                    />
                    {editingItem && (
                      <p className="text-xs text-muted-foreground">
                        留空沿用当前凭据。输入新地址会替换该渠道的凭据。
                      </p>
                    )}
                  </div>
                  {supportsSigning(tenantForm.channel) && (
                    <div className="grid gap-2">
                      <Label>签名密钥（可选）</Label>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        spellCheck={false}
                        disabled={!tenantForm.webhook.trim()}
                        maxLength={512}
                        value={tenantForm.signingSecret}
                        onChange={(e) =>
                          setTenantForm((prev) => ({
                            ...prev,
                            signingSecret: e.target.value,
                          }))
                        }
                      />
                      <p className="text-xs text-muted-foreground">
                        机器人已开启签名时，填写与此地址配套的密钥。
                      </p>
                    </div>
                  )}
                </>
              )}
              <div className="flex items-center justify-between rounded border p-3">
                <Label>启用渠道</Label>
                <Switch
                  checked={tenantForm.enabled}
                  onCheckedChange={(checked) =>
                    setTenantForm((prev) => ({ ...prev, enabled: !!checked }))
                  }
                />
              </div>
            </div>
          ) : (
            <div className="grid gap-4 py-2">
              <div className="grid gap-2">
                <Label>名称</Label>
              <Input
                value={form.name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, name: e.target.value }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="grid gap-2">
                <Label>类型</Label>
                <Select
                  value={form.actionType}
                  onValueChange={(v) =>
                    setForm((prev) => ({ ...prev, actionType: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {actionTypeOptions.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label>关联维度</Label>
                <Select
                  value={form.dimensionId}
                  onValueChange={(v) =>
                    setForm((prev) => ({ ...prev, dimensionId: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">不绑定维度</SelectItem>
                    {(Array.isArray(dimensions) ? dimensions : []).map(
                      (dim: any) => (
                        <SelectItem key={dim.id} value={String(dim.id)}>
                          {dim.name}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label>RateLimitSeconds</Label>
                <Input
                  type="number"
                  value={form.rateLimitSeconds}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      rateLimitSeconds: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="grid gap-2">
                <Label>TagFilter（逗号分隔）</Label>
                <Input
                  value={form.tagFilterInput}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      tagFilterInput: e.target.value,
                    }))
                  }
                  placeholder="measurement:http, task:12"
                />
              </div>
              <div className="flex items-end gap-2 rounded border p-3">
                <Switch
                  checked={form.enabled}
                  onCheckedChange={(checked) =>
                    setForm((prev) => ({ ...prev, enabled: !!checked }))
                  }
                />
                <span className="text-sm">启用</span>
              </div>
            </div>

            {editingItem && (editingItem.webhookSet || editingItem.secretSet || editingItem.headersSet || editingItem.botTokenSet) && (
              <p className="text-sm text-muted-foreground">已保存的渠道凭据留空时保留。填写新值可替换。</p>
            )}
            {form.actionType === "WebhookAction" && (
              <div className="grid gap-3 rounded border p-3">
                <Label>Webhook 配置</Label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Webhook URL"
                  value={form.webhook}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, webhook: e.target.value }))
                  }
                />
                <Input
                  placeholder="Method"
                  value={form.method}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, method: e.target.value }))
                  }
                />
                <Input type="password" autoComplete="new-password"
                  className="font-mono text-xs"
                  placeholder='请求头 JSON，例如 {"X-Token":"abc"}。输入 {} 可清空。'
                  value={form.headersJson}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      headersJson: e.target.value,
                    }))
                  }
                />
              </div>
            )}

            {form.actionType === "TelegramAction" && (
              <div className="grid gap-3 rounded border p-3">
                <Label>Telegram 配置</Label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Webhook（可选）"
                  value={form.webhook}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, webhook: e.target.value }))
                  }
                />
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="机器人令牌（Webhook 为空时必填）"
                  value={form.botToken}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, botToken: e.target.value }))
                  }
                />
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="ChatID（Webhook 为空时必填）"
                  value={form.chatId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, chatId: e.target.value }))
                  }
                />
              </div>
            )}

            {form.actionType === "WeComAction" && (
              <div className="grid gap-3 rounded border p-3">
                <Label>企业微信配置</Label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Webhook URL"
                  value={form.webhook}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, webhook: e.target.value }))
                  }
                />
                <Select
                  value={form.msgType}
                  onValueChange={(v) =>
                    setForm((prev) => ({ ...prev, msgType: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="消息类型" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="markdown">markdown</SelectItem>
                    <SelectItem value="text">text</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {form.actionType === "FeishuAction" && (
              <div className="grid gap-3 rounded border p-3">
                <Label>飞书配置</Label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Webhook URL"
                  value={form.webhook}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, webhook: e.target.value }))
                  }
                />
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Secret（可选）"
                  value={form.secret}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, secret: e.target.value }))
                  }
                />
              </div>
            )}

            {form.actionType === "DingtalkAction" && (
              <div className="grid gap-3 rounded border p-3">
                <Label>钉钉配置</Label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Webhook URL"
                  value={form.webhook}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, webhook: e.target.value }))
                  }
                />
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Secret（可选）"
                  value={form.secret}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, secret: e.target.value }))
                  }
                />
                <Select
                  value={form.msgType}
                  onValueChange={(v) =>
                    setForm((prev) => ({ ...prev, msgType: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="消息类型" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="markdown">markdown</SelectItem>
                    <SelectItem value="text">text</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {form.actionType === "SyslogAction" && (
              <div className="grid gap-3 rounded border p-3 md:grid-cols-2">
                <Label className="md:col-span-2">Syslog 配置</Label>
                <Input
                  placeholder="Address（如 127.0.0.1:514）"
                  value={form.address}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, address: e.target.value }))
                  }
                />
                <Input
                  placeholder="Network（udp/tcp）"
                  value={form.network}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, network: e.target.value }))
                  }
                />
                <Input
                  placeholder="AppName"
                  value={form.appName}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, appName: e.target.value }))
                  }
                />
                <Input
                  placeholder="Facility"
                  type="number"
                  value={form.facility}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, facility: e.target.value }))
                  }
                />
                <Input
                  placeholder="Severity"
                  type="number"
                  value={form.severity}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, severity: e.target.value }))
                  }
                />
              </div>
            )}
          </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button disabled={saving} onClick={submitAction}>
              {saving ? "保存中..." : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除告警方式？</AlertDialogTitle>
            <AlertDialogDescription>
              删除后不可恢复，方式「{deleteTarget?.name}」将从策略绑定中失效。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteTarget?.id) deleteActionMut.mutate(deleteTarget.id);
              }}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
