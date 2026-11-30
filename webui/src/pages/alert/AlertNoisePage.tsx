import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus, RotateCw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import {
  formatDateTime,
  joinList,
  parseJSONSafe,
  parseList,
  stringifyJSON,
} from "@/lib/frontend-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

type NoiseKind = "maintenance" | "inhibit" | "template";

type NoiseForm = {
  name: string;
  desc: string;
  enabled: boolean;
  startsAt: string;
  endsAt: string;
  timezone: string;
  weekdays: string;
  startMinute: string;
  endMinute: string;
  scopeMatchers: string;
  sourceMatchers: string;
  targetMatchers: string;
  equalKeys: string;
  durationSeconds: string;
  matchers: string;
  suggestedActions: string;
  labels: string;
  runbookId: string;
};

const EMPTY_FORM: NoiseForm = {
  name: "",
  desc: "",
  enabled: true,
  startsAt: "",
  endsAt: "",
  timezone: "Asia/Shanghai",
  weekdays: "",
  startMinute: "0",
  endMinute: "1440",
  scopeMatchers: "[]",
  sourceMatchers: "[]",
  targetMatchers: "[]",
  equalKeys: "alertType\nscope",
  durationSeconds: "3600",
  matchers: "[]",
  suggestedActions: "",
  labels: "",
  runbookId: "",
};

const CONFIG: Record<NoiseKind, { title: string; path: string; queryKey: string }> = {
  maintenance: {
    title: "维护窗口",
    path: "/alert-policies/maintenance-windows",
    queryKey: "alert-maintenance-windows",
  },
  inhibit: {
    title: "抑制规则",
    path: "/alert-policies/inhibit-rules",
    queryKey: "alert-inhibit-rules",
  },
  template: {
    title: "症状模板",
    path: "/alert-policies/symptom-templates",
    queryKey: "alert-symptom-templates",
  },
};

function formFromItem(kind: NoiseKind, item: any): NoiseForm {
  return {
    ...EMPTY_FORM,
    name: item?.name || "",
    desc: item?.desc || "",
    enabled: item?.enabled !== false,
    startsAt: item?.startsAt ? String(item.startsAt).slice(0, 16) : "",
    endsAt: item?.endsAt ? String(item.endsAt).slice(0, 16) : "",
    timezone: item?.timezone || "Asia/Shanghai",
    weekdays: joinList(item?.weekdays),
    startMinute: String(item?.startMinute ?? 0),
    endMinute: String(item?.endMinute ?? 1440),
    scopeMatchers: stringifyJSON(item?.scopeMatchers || []),
    sourceMatchers: stringifyJSON(item?.sourceMatchers || []),
    targetMatchers: stringifyJSON(item?.targetMatchers || []),
    equalKeys: joinList(item?.equalKeys),
    durationSeconds: String(item?.durationSeconds || 3600),
    matchers: stringifyJSON(item?.matchers || []),
    suggestedActions: joinList(item?.suggestedActions),
    labels: joinList(item?.labels),
    runbookId: item?.runbookId ? String(item.runbookId) : "",
  };
}

function parseWeekdays(value: string): number[] {
  return parseList(value)
    .map((item) => Number(item))
    .filter((item) => Number.isInteger(item) && item >= 0 && item <= 6);
}

function buildPayload(kind: NoiseKind, form: NoiseForm) {
  const base: any = {
    name: form.name.trim(),
    desc: form.desc.trim(),
    enabled: form.enabled,
  };
  if (!base.name) throw new Error("名称不能为空");
  if (kind === "maintenance") {
    const scopeMatchers = parseJSONSafe<any[]>(form.scopeMatchers, []);
    if (!Array.isArray(scopeMatchers)) throw new Error("范围匹配条件必须是 JSON 数组");
    return {
      ...base,
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
      timezone: form.timezone.trim(),
      weekdays: parseWeekdays(form.weekdays),
      startMinute: Number(form.startMinute || 0),
      endMinute: Number(form.endMinute || 0),
      scopeMatchers,
    };
  }
  if (kind === "inhibit") {
    const sourceMatchers = parseJSONSafe<any[]>(form.sourceMatchers, []);
    const targetMatchers = parseJSONSafe<any[]>(form.targetMatchers, []);
    if (!Array.isArray(sourceMatchers) || !Array.isArray(targetMatchers)) {
      throw new Error("匹配条件必须是 JSON 数组");
    }
    return {
      ...base,
      sourceMatchers,
      targetMatchers,
      equalKeys: parseList(form.equalKeys),
      durationSeconds: Number(form.durationSeconds || 0),
    };
  }
  const matchers = parseJSONSafe<any[]>(form.matchers, []);
  if (!Array.isArray(matchers)) throw new Error("匹配条件必须是 JSON 数组");
  return {
    ...base,
    matchers,
    suggestedActions: parseList(form.suggestedActions),
    labels: parseList(form.labels),
    runbookId: form.runbookId ? Number(form.runbookId) : null,
  };
}

function NoiseTable({
  kind,
  items,
  isLoading,
  onEdit,
  onDelete,
}: {
  kind: NoiseKind;
  items: any[];
  isLoading: boolean;
  onEdit: (item: any) => void;
  onDelete: (id: number) => void;
}) {
  return (
    <Card className="overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>ID</TableHead>
            <TableHead>名称</TableHead>
            <TableHead>状态</TableHead>
            <TableHead>范围</TableHead>
            <TableHead>时间/规则</TableHead>
            <TableHead className="text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            <TableRow>
              <TableCell colSpan={6} className="h-32 text-center">
                <Loader2 className="mx-auto h-5 w-5 animate-spin" />
              </TableCell>
            </TableRow>
          ) : items.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                暂无数据
              </TableCell>
            </TableRow>
          ) : (
            items.map((item) => (
              <TableRow key={item.id || item.name}>
                <TableCell className="font-mono text-xs">{item.id || "-"}</TableCell>
                <TableCell>
                  <div className="font-medium">{item.name}</div>
                  <div className="text-xs text-muted-foreground">{item.desc || "-"}</div>
                </TableCell>
                <TableCell>
                  <Badge variant={item.enabled === false ? "outline" : "secondary"}>
                    {item.enabled === false ? "停用" : "启用"}
                  </Badge>
                </TableCell>
                <TableCell className="max-w-[260px] truncate text-xs text-muted-foreground">
                  {kind === "maintenance"
                    ? stringifyJSON(item.scopeMatchers || [])
                    : kind === "inhibit"
                      ? stringifyJSON({ source: item.sourceMatchers, target: item.targetMatchers })
                      : stringifyJSON(item.matchers || [])}
                </TableCell>
                <TableCell className="max-w-[260px] truncate text-xs">
                  {kind === "maintenance"
                    ? `${formatDateTime(item.startsAt)} - ${formatDateTime(item.endsAt)}`
                    : kind === "inhibit"
                      ? `${item.durationSeconds || 0}s / ${(item.equalKeys || []).join(",")}`
                      : (item.labels || []).join(",") || "-"}
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon" onClick={() => onEdit(item)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    {item.id ? (
                      <Button variant="ghost" size="icon" className="hover:text-destructive" onClick={() => onDelete(item.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </Card>
  );
}

export function AlertNoisePage({ embedded = false }: { embedded?: boolean }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<NoiseKind>("maintenance");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<NoiseForm>(EMPTY_FORM);

  const maintenance = useQuery({
    queryKey: [CONFIG.maintenance.queryKey],
    queryFn: () => apiGet(CONFIG.maintenance.path),
  });
  const inhibit = useQuery({
    queryKey: [CONFIG.inhibit.queryKey],
    queryFn: () => apiGet(CONFIG.inhibit.path),
  });
  const template = useQuery({
    queryKey: [CONFIG.template.queryKey],
    queryFn: () => apiGet(CONFIG.template.path),
  });

  const queryByKind = { maintenance, inhibit, template }[kind];
  const itemsByKind: Record<NoiseKind, any[]> = {
    maintenance: Array.isArray(maintenance.data) ? maintenance.data : [],
    inhibit: Array.isArray(inhibit.data) ? inhibit.data : [],
    template: Array.isArray(template.data) ? template.data : [],
  };

  const saveMut = useMutation({
    mutationFn: (payload: any) =>
      editing?.id
        ? apiPut(`${CONFIG[kind].path}/${editing.id}`, payload)
        : apiPost(CONFIG[kind].path, payload),
    onSuccess: () => {
      toast.success(`${CONFIG[kind].title} 已保存`);
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: [CONFIG[kind].queryKey] });
    },
    onError: (err: any) => toast.error(err?.message || "保存失败"),
  });

  const deleteMut = useMutation({
    mutationFn: ({ nextKind, id }: { nextKind: NoiseKind; id: number }) =>
      apiDelete(`${CONFIG[nextKind].path}/${id}`),
    onSuccess: (_res, vars) => {
      toast.success("已删除");
      qc.invalidateQueries({ queryKey: [CONFIG[vars.nextKind].queryKey] });
    },
    onError: (err: any) => toast.error(err?.message || "删除失败"),
  });

  const openCreate = (nextKind = kind) => {
    setKind(nextKind);
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (nextKind: NoiseKind, item: any) => {
    setKind(nextKind);
    setEditing(item);
    setForm(formFromItem(nextKind, item));
    setDialogOpen(true);
  };

  const submit = () => {
    try {
      saveMut.mutate(buildPayload(kind, form));
    } catch (err: any) {
      toast.error(err?.message || "参数无效");
    }
  };

  const refresh = () => {
    maintenance.refetch();
    inhibit.refetch();
    template.refetch();
  };

  return (
    <div className="page-shell">
      {!embedded ? (
        <div className="page-header">
          <div>
            <h2 className="page-title">告警策略</h2>
          </div>
          <div className="page-toolbar">
            <Button variant="outline" size="icon" onClick={refresh}>
              <RotateCw
                className={`h-4 w-4 ${
                  maintenance.isFetching || inhibit.isFetching || template.isFetching ? "animate-spin" : ""
                }`}
              />
            </Button>
            <Button onClick={() => openCreate()}>
              <Plus className="mr-2 h-4 w-4" />
              新建
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="icon" onClick={refresh}>
            <RotateCw
              className={`h-4 w-4 ${
                maintenance.isFetching || inhibit.isFetching || template.isFetching ? "animate-spin" : ""
              }`}
            />
          </Button>
          <Button onClick={() => openCreate()}>
            <Plus className="mr-2 h-4 w-4" />
            新建
          </Button>
        </div>
      )}

      <Tabs value={kind} onValueChange={(value) => setKind(value as NoiseKind)}>
        <TabsList>
          <TabsTrigger value="maintenance">维护窗口</TabsTrigger>
          <TabsTrigger value="inhibit">抑制规则</TabsTrigger>
          <TabsTrigger value="template">症状模板</TabsTrigger>
        </TabsList>
        <TabsContent value="maintenance">
          <NoiseTable
            kind="maintenance"
            items={itemsByKind.maintenance}
            isLoading={maintenance.isLoading}
            onEdit={(item) => openEdit("maintenance", item)}
            onDelete={(id) => deleteMut.mutate({ nextKind: "maintenance", id })}
          />
        </TabsContent>
        <TabsContent value="inhibit">
          <NoiseTable
            kind="inhibit"
            items={itemsByKind.inhibit}
            isLoading={inhibit.isLoading}
            onEdit={(item) => openEdit("inhibit", item)}
            onDelete={(id) => deleteMut.mutate({ nextKind: "inhibit", id })}
          />
        </TabsContent>
        <TabsContent value="template">
          <NoiseTable
            kind="template"
            items={itemsByKind.template}
            isLoading={template.isLoading}
            onEdit={(item) => openEdit("template", item)}
            onDelete={(id) => deleteMut.mutate({ nextKind: "template", id })}
          />
        </TabsContent>
      </Tabs>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {editing ? "编辑" : "新建"} {CONFIG[kind].title}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label>名称</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="flex items-center gap-2 pt-6">
              <Switch checked={form.enabled} onCheckedChange={(enabled) => setForm({ ...form, enabled })} />
              <Label>启用</Label>
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>描述</Label>
              <Input value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} />
            </div>

            {kind === "maintenance" ? (
              <>
                <div className="grid gap-2">
                  <Label>开始时间</Label>
                  <Input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <Label>结束时间</Label>
                  <Input type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <Label>时区</Label>
                  <Input value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <Label>星期 0-6（逗号或换行）</Label>
                  <Input value={form.weekdays} onChange={(e) => setForm({ ...form, weekdays: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <Label>每日开始分钟</Label>
                  <Input type="number" value={form.startMinute} onChange={(e) => setForm({ ...form, startMinute: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <Label>每日结束分钟</Label>
                  <Input type="number" value={form.endMinute} onChange={(e) => setForm({ ...form, endMinute: e.target.value })} />
                </div>
                <div className="grid gap-2 md:col-span-2">
                  <Label>范围匹配条件 JSON</Label>
                  <Textarea className="min-h-[130px] font-mono text-xs" value={form.scopeMatchers} onChange={(e) => setForm({ ...form, scopeMatchers: e.target.value })} />
                </div>
              </>
            ) : null}

            {kind === "inhibit" ? (
              <>
                <div className="grid gap-2 md:col-span-2">
                  <Label>源告警匹配条件 JSON</Label>
                  <Textarea className="min-h-[120px] font-mono text-xs" value={form.sourceMatchers} onChange={(e) => setForm({ ...form, sourceMatchers: e.target.value })} />
                </div>
                <div className="grid gap-2 md:col-span-2">
                  <Label>目标告警匹配条件 JSON</Label>
                  <Textarea className="min-h-[120px] font-mono text-xs" value={form.targetMatchers} onChange={(e) => setForm({ ...form, targetMatchers: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <Label>相同字段</Label>
                  <Textarea value={form.equalKeys} onChange={(e) => setForm({ ...form, equalKeys: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <Label>持续秒数</Label>
                  <Input type="number" value={form.durationSeconds} onChange={(e) => setForm({ ...form, durationSeconds: e.target.value })} />
                </div>
              </>
            ) : null}

            {kind === "template" ? (
              <>
                <div className="grid gap-2 md:col-span-2">
                  <Label>匹配条件 JSON</Label>
                  <Textarea className="min-h-[120px] font-mono text-xs" value={form.matchers} onChange={(e) => setForm({ ...form, matchers: e.target.value })} />
                </div>
                <div className="grid gap-2 md:col-span-2">
                  <Label>建议动作（换行）</Label>
                  <Textarea value={form.suggestedActions} onChange={(e) => setForm({ ...form, suggestedActions: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <Label>标签</Label>
                  <Textarea value={form.labels} onChange={(e) => setForm({ ...form, labels: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <Label>处置预案 ID</Label>
                  <Input type="number" value={form.runbookId} onChange={(e) => setForm({ ...form, runbookId: e.target.value })} />
                </div>
              </>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>取消</Button>
            <Button onClick={submit} disabled={saveMut.isPending}>
              {saveMut.isPending ? "保存中..." : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
