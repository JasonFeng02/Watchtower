import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import {
  History,
  Loader2,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Trash2,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";

import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { channelName, canMarkDeliveryRead } from "@/lib/tenantNotifications";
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

type ActionForm = {
  name: string;
  enabled: boolean;
  dimensionId: string;
  rateLimitSeconds: string;
  actionType: string;
  taskId: string;
  probeIds: string;
  useEventProbe: boolean;
};

const EXECUTOR_OPTIONS = [
  { value: "DispatchOneTimeTaskAction", label: "下发单次任务" },
];

const DEFAULT_FORM: ActionForm = {
  name: "",
  enabled: true,
  dimensionId: "none",
  rateLimitSeconds: "0",
  actionType: "DispatchOneTimeTaskAction",
  taskId: "",
  probeIds: "",
  useEventProbe: true,
};

function inferExecutorConfig(item: any): any {
  const cfg =
    item?.config && typeof item.config === "object" ? item.config : {};
  return {
    taskId: cfg.taskId || "",
    probeIds: Array.isArray(cfg.probeIds) ? cfg.probeIds.join(", ") : "",
    useEventProbe: cfg.useEventProbe !== false,
  };
}

function parseProbeIds(input: string): number[] {
  return input
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((x) => Number.isFinite(x) && x > 0);
}

export function AlertActionPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { isTenant, canWrite } = useWorkspace();
  const editable = !isTenant || canWrite;

  const [searchQuery, setSearchQuery] = useState("");
  const [dimensionFilter, setDimensionFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [logTarget, setLogTarget] = useState<any>(null);
  const [logResultFilter, setLogResultFilter] = useState<
    "failed" | "all" | "success"
  >("failed");
  const [logPolicyIdFilter, setLogPolicyIdFilter] = useState("");
  const [logDimensionFilter, setLogDimensionFilter] = useState("all");
  const [form, setForm] = useState<ActionForm>(DEFAULT_FORM);
  const [tenantForm, setTenantForm] = useState({
    name: "",
    policyId: "",
    methodId: "",
    enabled: true,
  });

  const {
    data: actions = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["actions", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/ops/actions" : "/actions"),
  });
  const { data: dimensions = [] } = useQuery({
    queryKey: ["dimensions"],
    queryFn: () => apiGet("/dimensions"),
    enabled: !isTenant,
  });
  const { data: tenantPolicies = [] } = useQuery({
    queryKey: ["alertPolicies", "tenant"],
    queryFn: () => apiGet("/tenant/ops/policies"),
    enabled: isTenant,
  });
  const { data: tenantMethods = [] } = useQuery({
    queryKey: ["actions", "tenant-methods"],
    queryFn: () => apiGet("/tenant/ops/methods"),
    enabled: isTenant,
  });
  const { data: tenantDeliveries = [], refetch: refetchDeliveries } = useQuery({
    queryKey: ["tenant", "deliveries"],
    queryFn: () => apiGet("/tenant/ops/deliveries"),
    enabled: isTenant,
    refetchInterval: 15_000,
  });
  const {
    data: actionLogs = [],
    isLoading: logsLoading,
    refetch: refetchLogs,
  } = useQuery({
    queryKey: ["actionLogs", logTarget?.id, logDimensionFilter],
    queryFn: () =>
      apiGet("/actions/logs", {
        actionId: logTarget?.id,
        limit: 100,
        ...(logDimensionFilter === "all"
          ? {}
          : { dimensionId: Number(logDimensionFilter) }),
      }),
    enabled: !isTenant && !!logTarget?.id,
  });

  useEffect(() => {
    if (!logTarget?.id) {
      return;
    }
    setLogResultFilter("failed");
    setLogPolicyIdFilter("");
    setLogDimensionFilter("all");
  }, [logTarget?.id]);

  const filteredActionLogs = useMemo(() => {
    const raw = Array.isArray(actionLogs) ? actionLogs : [];
    const policyID = Number(logPolicyIdFilter.trim());
    return raw.filter((row: any) => {
      if (logResultFilter === "failed" && row.success) {
        return false;
      }
      if (logResultFilter === "success" && !row.success) {
        return false;
      }
      if (logPolicyIdFilter.trim() !== "") {
        if (!Number.isFinite(policyID) || policyID <= 0) {
          return false;
        }
        if (Number(row.policyId || 0) !== policyID) {
          return false;
        }
      }
      return true;
    });
  }, [actionLogs, logResultFilter, logPolicyIdFilter]);

  const dimensionNameMap = useMemo(() => {
    const map: Record<number, string> = {};
    (Array.isArray(dimensions) ? dimensions : []).forEach((dim: any) => {
      map[Number(dim.id)] = dim.name || `维度#${dim.id}`;
    });
    return map;
  }, [dimensions]);

  const executorActions = useMemo(
    () =>
      (Array.isArray(actions) ? actions : [])
        .filter((x: any) =>
          isTenant
            ? true
            : x.kind === "executor" ||
              x.actionType === "DispatchOneTimeTaskAction",
        )
        .filter((x: any) =>
          isTenant || dimensionFilter === "all"
            ? true
            : Number(x.dimensionId || 0) === Number(dimensionFilter),
        )
        .filter((x: any) => {
          const kw = searchQuery.toLowerCase();
          return (
            (x.name || "").toLowerCase().includes(kw) ||
            (x.actionType || "").toLowerCase().includes(kw)
          );
        }),
    [actions, searchQuery, dimensionFilter, isTenant],
  );

  const {
    page,
    pageSize,
    total,
    totalPages,
    pagedItems,
    setPage,
    setPageSize,
  } = useTablePagination(executorActions);

  const createMut = useMutation({
    mutationFn: (payload: any) =>
      apiPost(isTenant ? "/tenant/ops/actions" : "/actions", payload),
    onSuccess: () => {
      toast.success("告警动作创建成功");
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: ["actions"] });
      qc.invalidateQueries({ queryKey: ["alertPolicies"] });
    },
    onError: (err: any) => toast.error(`创建失败: ${err.message}`),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: number | string; payload: any }) =>
      apiPut(isTenant ? `/tenant/ops/actions/${id}` : `/actions/${id}`, payload),
    onSuccess: () => {
      toast.success("告警动作更新成功");
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: ["actions"] });
      qc.invalidateQueries({ queryKey: ["alertPolicies"] });
    },
    onError: (err: any) => toast.error(`更新失败: ${err.message}`),
  });

  const markDeliveryReadMut = useMutation({
    mutationFn: (id: string) =>
      apiPut(`/tenant/ops/deliveries/${id}`, { status: "read" }),
    onSuccess: () => {
      toast.success("已标记为已读");
      qc.invalidateQueries({ queryKey: ["tenant", "deliveries"] });
    },
    onError: (err: any) => toast.error(`操作失败: ${err.message}`),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number | string) =>
      apiDelete(isTenant ? `/tenant/ops/actions/${id}` : `/actions/${id}`),
    onSuccess: () => {
      toast.success("告警动作已删除");
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ["actions"] });
      qc.invalidateQueries({ queryKey: ["alertPolicies"] });
    },
    onError: (err: any) => toast.error(`删除失败: ${err.message}`),
  });

  const openNew = () => {
    setEditingItem(null);
    if (isTenant) {
      setTenantForm({ name: "", policyId: "", methodId: "", enabled: true });
      setDialogOpen(true);
      return;
    }
    setForm(DEFAULT_FORM);
    setDialogOpen(true);
  };

  const openEdit = (item: any) => {
    setEditingItem(item);
    if (isTenant) {
      setTenantForm({
        name: item.name || "",
        policyId: item.policyId || "",
        methodId: item.methodId || "",
        enabled: item.enabled !== false,
      });
      setDialogOpen(true);
      return;
    }
    const cfg = inferExecutorConfig(item);
    setForm({
      name: item.name || "",
      enabled: item.enabled !== false,
      dimensionId:
        Number(item.dimensionId || 0) > 0 ? String(item.dimensionId) : "none",
      rateLimitSeconds: String(item.rateLimitSeconds || 0),
      actionType: item.actionType || "DispatchOneTimeTaskAction",
      taskId: String(cfg.taskId || ""),
      probeIds: cfg.probeIds || "",
      useEventProbe: cfg.useEventProbe,
    });
    setDialogOpen(true);
  };

  const submit = () => {
    if (isTenant) {
      if (!tenantForm.name.trim()) {
        toast.error("动作名称不能为空");
        return;
      }
      if (!tenantForm.policyId || !tenantForm.methodId) {
        toast.error("请选择触发策略和通知渠道");
        return;
      }
      const payload = {
        name: tenantForm.name.trim(),
        enabled: tenantForm.enabled,
        policyId: tenantForm.policyId,
        methodId: tenantForm.methodId,
      };
      if (editingItem?.id) {
        updateMut.mutate({ id: editingItem.id, payload });
      } else {
        createMut.mutate(payload);
      }
      return;
    }
    if (!form.name.trim()) {
      toast.error("动作名称不能为空");
      return;
    }
    const taskId = Number(form.taskId || 0);
    if (!Number.isFinite(taskId) || taskId <= 0) {
      toast.error("请填写有效的 taskId");
      return;
    }

    const payload = {
      name: form.name.trim(),
      kind: "executor",
      actionType: form.actionType,
      enabled: form.enabled,
      dimensionId: form.dimensionId === "none" ? 0 : Number(form.dimensionId),
      rateLimitSeconds: Number(form.rateLimitSeconds || 0),
      tagFilter: [],
      config: {
        taskId,
        probeIds: parseProbeIds(form.probeIds),
        useEventProbe: form.useEventProbe,
      },
    };

    if (editingItem?.id) {
      updateMut.mutate({ id: editingItem.id, payload });
    } else {
      createMut.mutate(payload);
    }
  };

  const saving = createMut.isPending || updateMut.isPending;

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">{t("alert.action")}</h2>
        </div>
        <div className="flex items-center space-x-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="搜索告警动作..."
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
              <Button
                variant="outline"
                size="icon"
                onClick={() => {
                  refetch();
                  if (isTenant) refetchDeliveries();
                }}
              >
                <RotateCw className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>刷新</TooltipContent>
          </Tooltip>
          {editable && (
            <Button onClick={openNew}>
              <Plus className="mr-2 h-4 w-4" />
              新建动作
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-6">
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <Table className={isTenant ? "" : "min-w-[1020px]"}>
              <TableHeader>
                {isTenant ? (
                  <TableRow>
                    <TableHead className="w-[100px]">ID</TableHead>
                    <TableHead>{t("common.name")}</TableHead>
                    <TableHead>触发策略</TableHead>
                    <TableHead>通知渠道</TableHead>
                    <TableHead>{t("common.status")}</TableHead>
                    {editable && (
                      <TableHead className="text-right w-[120px]">
                        {t("common.actions")}
                      </TableHead>
                    )}
                  </TableRow>
                ) : (
                  <TableRow>
                    <TableHead className="w-[80px]">ID</TableHead>
                    <TableHead>{t("common.name")}</TableHead>
                    <TableHead>类型</TableHead>
                    <TableHead>维度</TableHead>
                    <TableHead>配置</TableHead>
                    <TableHead>{t("common.status")}</TableHead>
                    <TableHead className="text-right w-[160px]">
                      {t("common.actions")}
                    </TableHead>
                  </TableRow>
                )}
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell
                      colSpan={isTenant ? (editable ? 6 : 5) : 7}
                      className="h-32 text-center text-muted-foreground"
                    >
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : executorActions.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={isTenant ? (editable ? 6 : 5) : 7}
                      className="h-32 text-center text-muted-foreground"
                    >
                      {t("common.noData")}
                    </TableCell>
                  </TableRow>
                ) : (
                  pagedItems.map((item: any) => {
                    if (isTenant) {
                      const policy = (Array.isArray(tenantPolicies) ? tenantPolicies : []).find(
                        (p: any) => p.id === item.policyId,
                      );
                      const method = (Array.isArray(tenantMethods) ? tenantMethods : []).find(
                        (m: any) => m.id === item.methodId,
                      );
                      return (
                        <TableRow key={item.id}>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {item.id}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Wrench className="h-4 w-4 text-muted-foreground" />
                              <span className="font-medium">{item.name}</span>
                            </div>
                          </TableCell>
                          <TableCell>{policy?.name || item.policyId || "-"}</TableCell>
                          <TableCell>
                            {method
                              ? `${method.name} · ${channelName(method.channel)}`
                              : item.methodId || "-"}
                          </TableCell>
                          <TableCell>
                            {item.enabled !== false ? (
                              <Badge variant="secondary">启用</Badge>
                            ) : (
                              <Badge variant="secondary">停用</Badge>
                            )}
                          </TableCell>
                          {editable && (
                            <TableCell>
                              <div className="flex justify-end items-center gap-1">
                                <Switch
                                  size="sm"
                                  checked={item.enabled !== false}
                                  disabled={updateMut.isPending}
                                  onCheckedChange={(checked) =>
                                    updateMut.mutate({
                                      id: item.id,
                                      payload: {
                                        name: item.name,
                                        enabled: !!checked,
                                        policyId: item.policyId,
                                        methodId: item.methodId,
                                      },
                                    })
                                  }
                                />
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-muted-foreground hover:text-foreground"
                                  onClick={() => openEdit(item)}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-muted-foreground hover:text-destructive"
                                  onClick={() => setDeleteTarget(item)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    }
                    const cfg = inferExecutorConfig(item);
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="font-mono text-muted-foreground">
                          {item.id}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Wrench className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">{item.name}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="font-mono">
                            {item.actionType || "DispatchOneTimeTaskAction"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {Number(item.dimensionId || 0) > 0
                            ? dimensionNameMap[Number(item.dimensionId)] ||
                              `维度#${item.dimensionId}`
                            : "-"}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          taskId={cfg.taskId || "-"}; probes=
                          {cfg.probeIds || "-"}
                        </TableCell>
                        <TableCell>
                          {item.enabled !== false ? (
                            <Badge variant="secondary">启用</Badge>
                          ) : (
                            <Badge variant="secondary">停用</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-muted-foreground hover:text-foreground"
                              onClick={() => setLogTarget(item)}
                            >
                              <History className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-muted-foreground hover:text-foreground"
                              onClick={() => openEdit(item)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-muted-foreground hover:text-destructive"
                              onClick={() => setDeleteTarget(item)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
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

        {isTenant && (
          <div className="space-y-3">
            <h3 className="text-base font-semibold">通知投递记录</h3>
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>通知</TableHead>
                      <TableHead>渠道</TableHead>
                      <TableHead>投递状态</TableHead>
                      <TableHead>时间</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(Array.isArray(tenantDeliveries) ? tenantDeliveries : []).length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                          暂无投递记录
                        </TableCell>
                      </TableRow>
                    ) : (
                      (Array.isArray(tenantDeliveries) ? tenantDeliveries : []).map((d: any) => {
                        const method = (Array.isArray(tenantMethods) ? tenantMethods : []).find(
                          (m: any) => m.id === d.methodId,
                        );
                        const channel = d.channel || method?.channel || "inbox";
                        const statusMap: Record<string, string> = {
                          read: "已读",
                          unread: "未读",
                          pending: "待发送",
                          sending: "发送中",
                          retry: "等待重试",
                          sent: "已发送",
                          failed: "发送失败",
                        };
                        return (
                          <TableRow key={d.id}>
                            <TableCell>
                              <div className="font-medium">{d.name}</div>
                              {d.transition && (
                                <div className="text-xs text-muted-foreground">
                                  {d.transition === "recovered" ? "恢复" : "触发"}
                                  {d.probeId ? ` · 探针 #${d.probeId}` : ""}
                                </div>
                              )}
                            </TableCell>
                            <TableCell>
                              {method?.name || "—"} · {channelName(channel)}
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <Badge variant={d.status === "failed" ? "destructive" : "secondary"}>
                                  {statusMap[d.status || ""] || d.status || "—"}
                                </Badge>
                                {canWrite && canMarkDeliveryRead(channel, d.status) && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={markDeliveryReadMut.isPending}
                                    onClick={() => markDeliveryReadMut.mutate(d.id)}
                                  >
                                    标记已读
                                  </Button>
                                )}
                              </div>
                              {channel !== "inbox" && (
                                <div className="mt-1 text-xs text-muted-foreground">
                                  已尝试 {d.attempts || 0} 次
                                </div>
                              )}
                              {d.lastError && (
                                <div className="mt-1 text-xs text-destructive">{d.lastError}</div>
                              )}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              <div>{dayjs(d.deliveredAt || d.createdAt).format("YYYY-MM-DD HH:mm:ss")}</div>
                              {d.status === "retry" && d.nextAttemptAt && (
                                <div className="text-xs">
                                  下次重试 {dayjs(d.nextAttemptAt).format("YYYY-MM-DD HH:mm:ss")}
                                </div>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className={isTenant ? "sm:max-w-[520px]" : "sm:max-w-[680px]"}>
          <DialogHeader>
            <DialogTitle>
              {editingItem ? "编辑告警动作" : "新建告警动作"}
            </DialogTitle>
            <DialogDescription>配置告警触发后的执行动作。</DialogDescription>
          </DialogHeader>

          {isTenant ? (
            <div className="grid gap-4 py-2">
              <div className="grid gap-2">
                <Label>动作名称</Label>
                <Input
                  maxLength={256}
                  value={tenantForm.name}
                  onChange={(e) =>
                    setTenantForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label>触发策略</Label>
                <Select
                  value={tenantForm.policyId}
                  onValueChange={(v) =>
                    setTenantForm((prev) => ({ ...prev, policyId: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="请选择策略" />
                  </SelectTrigger>
                  <SelectContent>
                    {(Array.isArray(tenantPolicies) ? tenantPolicies : []).map((p: any) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label>通知渠道</Label>
                <Select
                  value={tenantForm.methodId}
                  onValueChange={(v) =>
                    setTenantForm((prev) => ({ ...prev, methodId: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="请选择渠道" />
                  </SelectTrigger>
                  <SelectContent>
                    {(Array.isArray(tenantMethods) ? tenantMethods : []).map((m: any) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name} · {channelName(m.channel)}
                        {m.enabled === false ? "（已停用）" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  同一策略可添加多个动作，分别投递到选定的渠道。
                </p>
              </div>
              <div className="flex items-center justify-between rounded border p-3">
                <Label>启用动作</Label>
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
              <Label>动作名称</Label>
              <Input
                value={form.name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, name: e.target.value }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div className="grid gap-2">
                <Label>动作类型</Label>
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
                    {EXECUTOR_OPTIONS.map((item) => (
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

            <div className="grid grid-cols-1 gap-4 rounded border p-3 md:grid-cols-2">
              <div className="grid gap-2">
                <Label>taskId</Label>
                <Input
                  type="number"
                  value={form.taskId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, taskId: e.target.value }))
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label>probeIds（逗号分隔，可选）</Label>
                <Input
                  value={form.probeIds}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, probeIds: e.target.value }))
                  }
                />
              </div>
              <div className="md:col-span-2 flex items-center gap-2">
                <Switch
                  checked={form.useEventProbe}
                  onCheckedChange={(checked) =>
                    setForm((prev) => ({ ...prev, useEventProbe: !!checked }))
                  }
                />
                <span className="text-sm">自动带入触发告警的探针</span>
              </div>
            </div>
          </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button disabled={saving} onClick={submit}>
              {saving ? "保存中..." : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!logTarget}
        onOpenChange={(open) => !open && setLogTarget(null)}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[960px]">
          <DialogHeader>
            <DialogTitle>执行日志 - {logTarget?.name || "-"}</DialogTitle>
            <DialogDescription>
              展示当前动作最近 100 条执行记录。
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <Select
                value={logResultFilter}
                onValueChange={(v) =>
                  setLogResultFilter(v as "failed" | "all" | "success")
                }
              >
                <SelectTrigger className="w-[150px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="failed">仅失败（默认）</SelectItem>
                  <SelectItem value="all">全部结果</SelectItem>
                  <SelectItem value="success">仅成功</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={logDimensionFilter}
                onValueChange={setLogDimensionFilter}
              >
                <SelectTrigger className="w-[150px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部维度</SelectItem>
                  {(Array.isArray(dimensions) ? dimensions : []).map(
                    (dim: any) => (
                      <SelectItem key={dim.id} value={String(dim.id)}>
                        {dim.name}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
              <Input
                type="number"
                min={1}
                placeholder="按策略ID过滤"
                className="w-[180px]"
                value={logPolicyIdFilter}
                onChange={(e) => setLogPolicyIdFilter(e.target.value)}
              />
              <div className="text-xs text-muted-foreground">
                当前展示 {filteredActionLogs.length} 条
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => refetchLogs()}>
              <RotateCw className="mr-2 h-4 w-4" />
              刷新
            </Button>
          </div>
          <div className="rounded border overflow-x-auto">
            <Table className="min-w-[980px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[168px]">时间</TableHead>
                  <TableHead className="w-[80px]">策略ID</TableHead>
                  <TableHead className="w-[90px]">类别</TableHead>
                  <TableHead className="w-[120px]">类型</TableHead>
                  <TableHead className="w-[70px]">尝试</TableHead>
                  <TableHead className="w-[90px]">结果</TableHead>
                  <TableHead className="w-[220px]">上下文</TableHead>
                  <TableHead>说明</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logsLoading ? (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="h-24 text-center text-muted-foreground"
                    >
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : filteredActionLogs.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="h-24 text-center text-muted-foreground"
                    >
                      暂无日志
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredActionLogs.map((row: any) => (
                    <TableRow key={row.id}>
                      <TableCell className="text-xs text-muted-foreground">
                        {dayjs(row.timestamp).format("YYYY-MM-DD HH:mm:ss")}
                      </TableCell>
                      <TableCell>{row.policyId ?? "-"}</TableCell>
                      <TableCell>
                        <Badge
                          variant="secondary"
                          className="font-mono text-xs"
                        >
                          {row.actionKind || "-"}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {row.actionType || "-"}
                      </TableCell>
                      <TableCell>{row.attempt ?? "-"}</TableCell>
                      <TableCell>
                        {row.success ? (
                          <Badge variant="secondary">Success</Badge>
                        ) : (
                          <Badge variant="destructive">Failed</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        measure={row.measurement || "-"}; task=
                        {row.taskId ?? "-"}; probe={row.probeId ?? "-"}; data=
                        {row.dataId || "-"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.result || "-"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLogTarget(null)}>
              关闭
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
            <AlertDialogTitle>确认删除告警动作？</AlertDialogTitle>
            <AlertDialogDescription>
              删除后不可恢复，动作「{deleteTarget?.name}」将从策略绑定中失效。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteTarget?.id) deleteMut.mutate(deleteTarget.id);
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
