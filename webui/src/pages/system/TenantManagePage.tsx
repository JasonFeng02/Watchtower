import { useState, type FormEvent } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { TenantLegacyClaim } from "./TenantLegacyClaim";
import { TenantIdentifierField } from "@/components/TenantIdentifierField";
import { Link } from "@tanstack/react-router";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { taskAllocationRange, usesSharedTaskQuota, type TenantCapacity } from "@/lib/tenantQuota";
import { ProbeChoices, type TenantProbe } from "@/components/task/ProbeChoices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";

export interface Tenant {
  id: number;
  name: string;
  identifier: string;
  enabled: boolean;
  maxTasks: number;
  quotaVersion?: number;
  maxProbes?: number;
  maxBoundProbesPerTask?: number;
  minTaskIntervalSeconds?: number;
  probeIds: number[];
  targetCidrs?: string[];
}

function TenantForm({ tenant, capacity, onClose }: { tenant: Tenant; capacity: TenantCapacity; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(tenant);
  const [cidrs, setCidrs] = useState((tenant.targetCidrs || []).join("\n"));
  const [taskQuota, setTaskQuota] = useState(usesSharedTaskQuota(tenant) || !tenant.id ? "" : String(tenant.maxTasks));
  const range = taskAllocationRange(capacity, tenant.id);
  const { limits } = capacity;
  const probeLimit = Math.min(form.maxProbes || limits.maxProbes, limits.maxProbes);
  const boundLimit = limits.maxBoundProbesPerTask;
  const minInterval = form.minTaskIntervalSeconds || limits.minTaskIntervalSeconds;
  const probes = useQuery({ queryKey: ["probes"], queryFn: () => apiGet<TenantProbe[]>("/prober") });
  // Retired probes still referenced by an older grant must remain removable.
  const probeChoices = [...(probes.data || [])];
  if (probes.isSuccess) {
    for (const id of tenant.probeIds) {
      if (!probeChoices.some(p => p.id === id)) probeChoices.push({ id, name: "已退役探针 #" + id, licenseRunnable: false });
    }
  }
  const invalidGrant = probeChoices.some(p => form.probeIds.includes(p.id) && p.licenseRunnable === false);
  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: form.name.trim(), enabled: form.enabled, maxTasks: Number(taskQuota), probeIds: form.probeIds,
        ...(!tenant.id || form.identifier !== tenant.identifier ? { identifier: form.identifier } : {}),
        maxProbes: form.maxProbes ?? 0, maxBoundProbesPerTask: form.maxBoundProbesPerTask ?? 0,
        minTaskIntervalSeconds: form.minTaskIntervalSeconds ?? 0,
        targetCidrs: cidrs.split(/[\s,，]+/).filter(Boolean),
      };
      return tenant.id ? apiPut("/tenants/" + tenant.id, payload) : apiPost("/tenants", payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenants"] });
      qc.invalidateQueries({ queryKey: ["/tenants/" + tenant.id] });
      qc.invalidateQueries({ queryKey: ["status-pages", "overview"] });
      toast.success("租户已保存");
      onClose();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form.name.trim()) save.mutate();
  };
  return (
    <Dialog open onOpenChange={open => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="max-h-[88vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{tenant.id ? "编辑租户" : "新建租户"}</DialogTitle></DialogHeader>
        <form className="grid gap-5" onSubmit={submit}>
          <div className="grid gap-2"><Label htmlFor="tenant-name">租户名称</Label>
            <Input id="tenant-name" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          </div>
          <TenantIdentifierField value={form.identifier} onChange={identifier => setForm({ ...form, identifier })} />
          <div className="grid gap-2"><Label htmlFor="tenant-quota">分配任务名额</Label>
            <Input id="tenant-quota" type="number" required min={range.used} max={range.max} step={1} value={taskQuota}
              onChange={e => setTaskQuota(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              {usesSharedTaskQuota(tenant) && "原配置使用共享余量。"}当前已使用 {range.used} 个，可分配至 {range.max} 个。{range.used === 0 && "设为 0 将禁止新建任务。"}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2"><Label htmlFor="quota-probes">授权探针数上限</Label>
              <Input id="quota-probes" type="number" min={0} max={limits.maxProbes} step={1} value={form.maxProbes ?? 0}
                onChange={e => setForm({ ...form, maxProbes: Number(e.target.value) })} />
              <span className="text-xs text-muted-foreground">0 继承实例上限 {limits.maxProbes}</span>
            </div>
            <div className="grid gap-2"><Label htmlFor="quota-bindings">单任务探针数上限</Label>
              <Input id="quota-bindings" type="number" min={0} max={boundLimit} step={1} value={form.maxBoundProbesPerTask ?? 0}
                onChange={e => setForm({ ...form, maxBoundProbesPerTask: Number(e.target.value) })} />
              <span className="text-xs text-muted-foreground">0 继承有效上限 {boundLimit}</span>
            </div>
          </div>
          <div className="grid gap-2"><Label htmlFor="quota-interval">最短任务间隔（秒）</Label>
            <Input id="quota-interval" type="number" min={0} step={1} value={form.minTaskIntervalSeconds ?? 0}
              onChange={e => setForm({ ...form, minTaskIntervalSeconds: Number(e.target.value) })} />
            <p className="text-xs text-muted-foreground">0 继承实例下限 {limits.minTaskIntervalSeconds} 秒。</p>
            {minInterval < limits.minTaskIntervalSeconds && <p className="text-sm text-destructive">任务间隔须达到实例下限。</p>}
          </div>
          <div className="grid gap-2"><Label htmlFor="tenant-networks">目标网段（CIDR，可选）</Label>
            <Textarea id="tenant-networks" value={cidrs} onChange={e => setCidrs(e.target.value)} placeholder="每行一个网段，留空时仅允许公网目标" />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={form.enabled} onCheckedChange={v => setForm({ ...form, enabled: v === true })} /> 启用租户
          </label>
          {probes.isLoading ? <p>正在读取探针…</p> : probes.error ? <p role="alert">{probes.error.message}</p> :
            <ProbeChoices probes={probeChoices} selected={form.probeIds} label="授权探针（可与其他租户共享）"
              limit={probeLimit} onChange={probeIds => setForm({ ...form, probeIds })} />}
          {invalidGrant && <p className="text-sm text-destructive">请取消选择已退役或超出实例授权的探针。</p>}
          {save.error && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>取消</Button>
            <Button disabled={save.isPending || !form.name.trim() || !taskQuota || invalidGrant || form.probeIds.length > probeLimit || minInterval < limits.minTaskIntervalSeconds}>保存</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TenantManagePage() {
  const tenants = useQuery({ queryKey: ["tenants"], queryFn: () => apiGet<Tenant[]>("/tenants") });
  const capacity = useQuery({ queryKey: ["tenants", "capacity"], queryFn: () => apiGet<TenantCapacity>("/tenants/capacity"), refetchInterval: 30_000 });
  const [migration, setMigration] = useState<Tenant | null>(null);
  const [selected, setSelected] = useState<Tenant | null>(null);
  return (
    <div className="page-shell">
      <div className="page-header">
        <h2 className="page-title">租户管理</h2>
        <Button disabled={!capacity.data} onClick={() => setSelected({ id: 0, name: "", identifier: "", enabled: true, maxTasks: 0, probeIds: [] })}>新建租户</Button>
      </div>
      {capacity.error && <p role="alert" className="text-destructive">无法读取实例额度 · {capacity.error.message} <Button variant="outline" size="sm" onClick={() => capacity.refetch()}>重试</Button></p>}
      {capacity.data && <section className="rounded-lg border p-4">
        <h3 className="mb-3 font-semibold">实例授权与任务分配</h3>
        {!!capacity.data.overallocatedTasks && <p className="mb-3 text-sm text-destructive">
          平台任务与租户预留名额合计超出当前授权 {capacity.data.overallocatedTasks} 个，请调整任务分配。
        </p>}
        <dl className="grid grid-cols-2 gap-x-5 gap-y-3 text-sm sm:grid-cols-4">
          {[
            ["任务总额", capacity.data.limits.maxTasks], ["平台任务占用", capacity.data.platformTasks],
            ["租户保留名额（含停用租户）", capacity.data.allocatedTasks], ["剩余可分配", capacity.data.remainingTasks],
            ["实例探针上限", capacity.data.limits.maxProbes], ["单任务探针上限", capacity.data.limits.maxBoundProbesPerTask],
            ["最短任务间隔", capacity.data.limits.minTaskIntervalSeconds + " 秒"], ["IPAM 模块", capacity.data.modules.ipam ? "已授权" : "未授权"],
          ].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="mt-1 font-semibold">{value}</dd></div>)}
        </dl>
      </section>}
      <div className="rounded-lg border">
        <Table>
          <TableHeader><TableRow>{["租户", "状态", "已授权探针数", "已用任务 / 分配名额", "操作"].map(h => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {tenants.isLoading || tenants.error || !tenants.data?.length ?
              <TableRow><TableCell colSpan={5} className="py-8 text-center">{tenants.error?.message || (tenants.isLoading ? "加载中…" : "暂无租户")}</TableCell></TableRow> :
              tenants.data.map(tenant => <TableRow key={tenant.id}>
                <TableCell className="font-medium">{tenant.name}<div className="text-xs text-muted-foreground">{tenant.identifier}</div></TableCell><TableCell>{tenant.enabled ? "启用" : "停用"}</TableCell>
                <TableCell>{tenant.probeIds?.length || 0}</TableCell><TableCell>
                  {capacity.data?.tenants.find(entry => entry.id === tenant.id)?.usedTasks ?? "—"} / {usesSharedTaskQuota(tenant) ? "共享余量" : tenant.maxTasks}
                </TableCell>
                <TableCell><div className="flex gap-2">
                  <Button asChild variant="outline" size="sm"><Link to="/tenants/$tenantId/tasks" params={{ tenantId: String(tenant.id) }}>任务</Link></Button>
                  <Button variant="outline" size="sm" disabled={!tenant.enabled} onClick={() => setMigration(tenant)}>迁移旧任务</Button>
                  <Button variant="outline" size="sm" disabled={!capacity.data} onClick={() => setSelected({ ...tenant, probeIds: tenant.probeIds || [] })}>编辑</Button>
                </div></TableCell>
              </TableRow>)}
          </TableBody>
        </Table>
      </div>
      {migration && <TenantLegacyClaim tenant={migration} close={() => setMigration(null)} />}
      {selected && capacity.data && <TenantForm tenant={selected} capacity={capacity.data} onClose={() => setSelected(null)} />}
    </div>
  );
}
