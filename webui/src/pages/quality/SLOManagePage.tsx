import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
  Target,
} from "lucide-react";
import { toast } from "sonner";

import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import {
  joinList,
  parseJSONSafe,
  parseList,
  stringifyJSON,
} from "@/lib/frontend-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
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
import { Textarea } from "@/components/ui/textarea";

type SLOForm = {
  name: string;
  desc: string;
  enabled: boolean;
  scopeType: string;
  scopeId: string;
  sliType: string;
  objectivePercent: string;
  periodDays: string;
  latencyThresholdMs: string;
  dnsExpectedIps: string;
  certMinValidDays: string;
  labels: string;
  owner: string;
  burnRateAlerts: string;
};

const DEFAULT_BURN_RATES = [
  {
    name: "fast-burn",
    shortWindowMinutes: 5,
    longWindowMinutes: 60,
    threshold: 14,
    enabled: true,
  },
  {
    name: "slow-burn",
    shortWindowMinutes: 60,
    longWindowMinutes: 360,
    threshold: 6,
    enabled: true,
  },
];

const EMPTY_FORM: SLOForm = {
  name: "",
  desc: "",
  enabled: true,
  scopeType: "global",
  scopeId: "",
  sliType: "availability",
  objectivePercent: "99.9",
  periodDays: "30",
  latencyThresholdMs: "1000",
  dnsExpectedIps: "",
  certMinValidDays: "7",
  labels: "",
  owner: "",
  burnRateAlerts: stringifyJSON(DEFAULT_BURN_RATES),
};

function sliLabel(value: string) {
  const map: Record<string, string> = {
    availability: "可用性",
    latency: "延迟",
    dns_correctness: "DNS 正确性",
    cert_validity: "证书有效性",
    region_availability: "区域可用性",
  };
  return map[value] || value || "-";
}

function scopeLabel(item: any) {
  const scope = String(item?.scopeType || "global");
  if (scope === "global") return "全局";
  if (scope === "task") return `任务 #${item?.scopeId || "-"}`;
  if (scope === "site") return `站点 #${item?.scopeId || "-"}`;
  if (scope === "dimension") return `维度 #${item?.scopeId || "-"}`;
  return scope || "-";
}

function formFromItem(item: any): SLOForm {
  return {
    name: item?.name || "",
    desc: item?.desc || "",
    enabled: item?.enabled !== false,
    scopeType: item?.scopeType || "global",
    scopeId: item?.scopeId ? String(item.scopeId) : "",
    sliType: item?.sliType || "availability",
    objectivePercent: String(item?.objectivePercent ?? "99.9"),
    periodDays: String(item?.periodDays || 30),
    latencyThresholdMs: String(item?.latencyThresholdMs || 1000),
    dnsExpectedIps: joinList(item?.dnsExpectedIps),
    certMinValidDays: String(item?.certMinValidDays || 7),
    labels: joinList(item?.labels),
    owner: item?.owner || "",
    burnRateAlerts: stringifyJSON(item?.burnRateAlerts || DEFAULT_BURN_RATES),
  };
}

function buildPayload(form: SLOForm) {
  const burnRateAlerts = parseJSONSafe<any[]>(form.burnRateAlerts, []);
  if (!Array.isArray(burnRateAlerts)) {
    throw new Error("燃烧率告警必须是 JSON 数组");
  }
  const payload: any = {
    name: form.name.trim(),
    desc: form.desc.trim(),
    enabled: form.enabled,
    scopeType: form.scopeType,
    scopeId: form.scopeType === "global" ? 0 : Number(form.scopeId || 0),
    sliType: form.sliType,
    objectivePercent: Number(form.objectivePercent || 0),
    periodDays: Number(form.periodDays || 30),
    latencyThresholdMs: Number(form.latencyThresholdMs || 0),
    dnsExpectedIps: parseList(form.dnsExpectedIps),
    certMinValidDays: Number(form.certMinValidDays || 0),
    labels: parseList(form.labels),
    owner: form.owner.trim(),
    burnRateAlerts,
  };
  if (!payload.name) throw new Error("SLO 名称不能为空");
  if (payload.scopeType !== "global" && payload.scopeId <= 0) {
    throw new Error("非全局服务目标必须填写对象 ID");
  }
  if (payload.objectivePercent <= 0 || payload.objectivePercent >= 100) {
    throw new Error("目标百分比必须在 0-100 之间");
  }
  return payload;
}

export function SLOManagePage({ embedded = false }: { embedded?: boolean }) {
  const qc = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<SLOForm>(EMPTY_FORM);

  const { data = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ["slo-objects-manage"],
    queryFn: () => apiGet("/slo/objects"),
  });

  const rows = Array.isArray(data) ? data : [];
  const enabledCount = useMemo(
    () => rows.filter((item: any) => item.enabled !== false).length,
    [rows],
  );

  const saveMut = useMutation({
    mutationFn: (payload: any) =>
      editing?.id
        ? apiPut(`/slo/objects/${editing.id}`, payload)
        : apiPost("/slo/objects", payload),
    onSuccess: () => {
      toast.success(editing ? "SLO 已更新" : "SLO 已创建");
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: ["slo-objects-manage"] });
      qc.invalidateQueries({ queryKey: ["slo-objects"] });
    },
    onError: (err: any) => toast.error(err?.message || "保存失败"),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => apiDelete(`/slo/objects/${id}`),
    onSuccess: () => {
      toast.success("SLO 已删除");
      qc.invalidateQueries({ queryKey: ["slo-objects-manage"] });
      qc.invalidateQueries({ queryKey: ["slo-objects"] });
    },
    onError: (err: any) => toast.error(err?.message || "删除失败"),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (item: any) => {
    setEditing(item);
    setForm(formFromItem(item));
    setDialogOpen(true);
  };

  const submit = () => {
    try {
      saveMut.mutate(buildPayload(form));
    } catch (err: any) {
      toast.error(err?.message || "参数无效");
    }
  };

  return (
    <div className="page-shell">
      {!embedded ? (
        <div className="page-header">
          <div>
            <h2 className="page-title">服务目标</h2>
          </div>
          <div className="page-toolbar">
            <Badge variant="secondary">{enabledCount} 个启用</Badge>
            <Button variant="outline" size="icon" onClick={() => refetch()}>
              <RotateCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            </Button>
            <Button onClick={openCreate}>
              <Plus className="mr-2 h-4 w-4" />
              新建目标
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-end gap-2">
          <Badge variant="secondary">{enabledCount} 个启用</Badge>
          <Button variant="outline" size="icon" onClick={() => refetch()}>
            <RotateCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
          <Button onClick={openCreate}>
            <Plus className="mr-2 h-4 w-4" />
            新建目标
          </Button>
        </div>
      )}

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>ID</TableHead>
              <TableHead>名称</TableHead>
              <TableHead>对象范围</TableHead>
              <TableHead>SLI</TableHead>
              <TableHead>目标</TableHead>
              <TableHead>周期</TableHead>
              <TableHead>状态</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center text-muted-foreground">
                  暂无服务目标
                </TableCell>
              </TableRow>
            ) : (
              rows.map((item: any) => (
                <TableRow key={item.id}>
                  <TableCell className="font-mono text-xs">{item.id}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Target className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <div className="font-medium">{item.name}</div>
                        <div className="text-xs text-muted-foreground">{item.owner || item.desc || "-"}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{scopeLabel(item)}</TableCell>
                  <TableCell>{sliLabel(item.sliType)}</TableCell>
                  <TableCell>{Number(item.objectivePercent || 0).toFixed(3)}%</TableCell>
                  <TableCell>{item.periodDays || 30} 天</TableCell>
                  <TableCell>
                    <Badge variant={item.enabled === false ? "outline" : "secondary"}>
                      {item.enabled === false ? "停用" : "启用"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(item)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="hover:text-destructive"
                        onClick={() => deleteMut.mutate(item.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing ? "编辑服务目标" : "新建服务目标"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label>名称</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label>负责人</Label>
              <Input value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>描述</Label>
              <Input value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label>对象类型</Label>
              <Select value={form.scopeType} onValueChange={(scopeType) => setForm({ ...form, scopeType })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="global">全局</SelectItem>
                  <SelectItem value="task">任务</SelectItem>
                  <SelectItem value="site">站点</SelectItem>
                  <SelectItem value="dimension">维度</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>对象 ID</Label>
              <Input
                type="number"
                disabled={form.scopeType === "global"}
                value={form.scopeId}
                onChange={(e) => setForm({ ...form, scopeId: e.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label>SLI 类型</Label>
              <Select value={form.sliType} onValueChange={(sliType) => setForm({ ...form, sliType })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="availability">可用性</SelectItem>
                  <SelectItem value="latency">延迟达标率</SelectItem>
                  <SelectItem value="dns_correctness">DNS 正确率</SelectItem>
                  <SelectItem value="cert_validity">证书有效率</SelectItem>
                  <SelectItem value="region_availability">区域可用率</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>目标百分比</Label>
              <Input type="number" step="0.001" value={form.objectivePercent} onChange={(e) => setForm({ ...form, objectivePercent: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label>周期天数</Label>
              <Input type="number" value={form.periodDays} onChange={(e) => setForm({ ...form, periodDays: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label>延迟阈值 ms</Label>
              <Input type="number" value={form.latencyThresholdMs} onChange={(e) => setForm({ ...form, latencyThresholdMs: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label>证书最小有效天数</Label>
              <Input type="number" value={form.certMinValidDays} onChange={(e) => setForm({ ...form, certMinValidDays: e.target.value })} />
            </div>
            <div className="flex items-center gap-2 pt-6">
              <Switch checked={form.enabled} onCheckedChange={(enabled) => setForm({ ...form, enabled })} />
              <Label>启用</Label>
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>DNS 期望 IP（逗号或换行）</Label>
              <Textarea value={form.dnsExpectedIps} onChange={(e) => setForm({ ...form, dnsExpectedIps: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>标签（逗号或换行）</Label>
              <Textarea value={form.labels} onChange={(e) => setForm({ ...form, labels: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>燃烧率告警 JSON</Label>
              <Textarea
                className="min-h-[160px] font-mono text-xs"
                value={form.burnRateAlerts}
                onChange={(e) => setForm({ ...form, burnRateAlerts: e.target.value })}
              />
            </div>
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
