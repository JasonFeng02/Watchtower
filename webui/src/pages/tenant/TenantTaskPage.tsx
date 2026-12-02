import { useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, createIdempotentSubmit } from "@/lib/api";
import { getTaskTypeLabel } from "@/lib/taskType";
import { isAdminRole, normalizeRoleType } from "@/lib/permission";
import type { TenantTaskOptions } from "@/lib/tenantQuota";
import { useAuthStore } from "@/stores";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableHeader, TableRow, TableHead, TableCell, TableBody } from "@/components/ui/table";
import { ProbeChoices, type TenantProbe } from "@/components/task/ProbeChoices";
import { CreateTaskDialog } from "./CreateTaskDialog";

interface TenantTask {
  id: number;
  name: string;
  desc: string;
  taskType: string;
  mode: "Scheduled" | "OneTime";
  cron: string;
  enabled: boolean;
  probeIds: number[];
  status: string;
}
interface Run {
  dispatchKey: string;
  createdAt: string;
  results: { probeId: number; status: string; finishedAt?: string }[];
}
interface Health {
  summary: { sampleCount: number; successCount: number; successRate: number; lastRunAt?: string; avgLatencyMs?: number; lastSuccess?: boolean };
  trend: { timestamp: string; sampleCount: number; successRate: number }[];
}

const statusLabels: Record<string, string> = {
  ready: "就绪", waiting: "等待执行", no_probes: "无可用探针", disabled: "已停用",
  quota_exceeded: "额度不足，已暂停执行",
  pending: "待下发", sent: "已下发", success: "成功", failed: "失败", timeout: "超时",
};

function statusLabel(status: string) {
  return statusLabels[status] || status || "暂无状态";
}
function formatTime(time?: string) {
  return time ? new Date(time).toLocaleString() : "—";
}

function DispatchDialog({ task, base, probes, limit, onClose }: {
  task: TenantTask; base: string; probes: TenantProbe[]; limit: number; onClose: () => void;
}) {
  const qc = useQueryClient();
  const available = probes.filter(p => task.taskType !== "websocket" || p.capabilities?.includes("websocket"));
  const [selected, setSelected] = useState(task.probeIds || []);
  const [submitIntent] = useState(createIdempotentSubmit);
  const ids = selected.filter(id => available.some(p => p.id === id && p.available !== false));
  const dispatch = useMutation({
    mutationFn: () => submitIntent(base + "/tasks/" + task.id + "/dispatch", { probeIds: [...ids].sort((a, b) => a - b) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [base, "tasks"] });
      toast.success("已提交下发");
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={open => { if (!open && !dispatch.isPending) onClose(); }}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>下发任务 · {task.name}</DialogTitle></DialogHeader>
        <ProbeChoices probes={available} selected={ids} limit={limit} onChange={setSelected} />
        {ids.length > limit && <p className="text-sm text-destructive">请将本次下发的探针减少至 {limit} 个以内。</p>}
        {dispatch.error && <p role="alert" className="text-destructive">{dispatch.error.message}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={dispatch.isPending} onClick={onClose}>取消</Button>
          <Button disabled={!ids.length || ids.length > limit || dispatch.isPending} onClick={() => dispatch.mutate()}>确认下发</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TaskDetail({ id, base, probes, onClose }: {
  id: number; base: string; probes: TenantProbe[]; onClose: () => void;
}) {
  const path = base + "/tasks/" + id;
  const queryKey = [base, "tasks", id];
  const task = useQuery({ queryKey, queryFn: () => apiGet<TenantTask>(path), refetchInterval: 15_000 });
  const runs = useQuery({
    queryKey: [...queryKey, "runs"], queryFn: () => apiGet<Run[]>(path + "/runs"),
    enabled: !!task.data, refetchInterval: 5_000,
  });
  const health = useQuery({
    queryKey: [...queryKey, "health"], queryFn: () => apiGet<Health>(path + "/health"),
    enabled: !!task.data, refetchInterval: 15_000,
  });
  const summary = health.data?.summary;
  const names = new Map(probes.map(p => [p.id, p.name]));
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="max-h-[88vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>{task.data?.name || "任务详情"}</DialogTitle></DialogHeader>
        {task.isLoading && <p>正在读取任务…</p>}
        {task.error && <p role="alert" className="text-destructive">{task.error.message}</p>}
        {task.data && !task.error && <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge>{statusLabel(task.data.status)}</Badge><span>{getTaskTypeLabel(task.data.taskType)}</span>
            <span>{task.data.mode === "OneTime" ? "单次任务" : "定时 · " + task.data.cron}</span>
          </div>
          {task.data.desc && <p className="text-sm">{task.data.desc}</p>}
          <section className="grid gap-3">
            <h3 className="font-semibold">运行统计</h3>
            {health.isLoading ? <p>加载中…</p> : health.error ? <p role="alert" className="text-destructive">{health.error.message}</p> :
              summary?.sampleCount ? (
                <>
                  <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
                    {[
                      ["成功次数 / 总次数", summary.successCount + " / " + summary.sampleCount],
                      ["成功率", summary.successRate.toFixed(1) + "%"], ["最近执行", formatTime(summary.lastRunAt)],
                      ["平均时延", summary.avgLatencyMs == null ? "—" : summary.avgLatencyMs.toFixed(1) + " ms"],
                      ["最近结果", typeof summary.lastSuccess === "boolean" ? (summary.lastSuccess ? "成功" : "失败") : "—"],
                    ].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="font-medium">{value}</dd></div>)}
                  </dl>
                  {!!health.data?.trend?.length && <details>
                    <summary className="cursor-pointer text-sm">成功率趋势</summary>
                    <Table><TableHeader><TableRow><TableHead>时间</TableHead><TableHead>样本数</TableHead><TableHead>成功率</TableHead></TableRow></TableHeader>
                      <TableBody>{health.data.trend.map(point => <TableRow key={point.timestamp}>
                        <TableCell>{formatTime(point.timestamp)}</TableCell><TableCell>{point.sampleCount}</TableCell>
                        <TableCell>{point.successRate.toFixed(1)}%</TableCell>
                      </TableRow>)}</TableBody>
                    </Table>
                  </details>}
                </>
              ) : <p className="text-sm text-muted-foreground">当前统计窗口暂无拨测样本。</p>}
          </section>
          <section className="grid gap-3">
            <h3 className="font-semibold">下发历史</h3>
            {runs.isLoading ? <p>加载中…</p> : runs.error ? <p role="alert" className="text-destructive">{runs.error.message}</p> :
              runs.data?.length ? runs.data.map(run => <div key={run.dispatchKey} className="rounded-md border p-3">
                <p className="mb-2 text-sm font-medium">{formatTime(run.createdAt)}</p>
                <Table>
                  <TableHeader><TableRow><TableHead>执行探针</TableHead><TableHead>状态</TableHead><TableHead>完成时间</TableHead></TableRow></TableHeader>
                  <TableBody>{run.results?.map(result => <TableRow key={result.probeId}>
                    <TableCell>{names.get(result.probeId) || "历史执行探针"}</TableCell><TableCell>{statusLabel(result.status)}</TableCell>
                    <TableCell>{formatTime(result.finishedAt)}</TableCell>
                  </TableRow>)}</TableBody>
                </Table>
              </div>) : <p className="text-sm text-muted-foreground">暂无下发记录。</p>}
          </section>
        </>}
      </DialogContent>
    </Dialog>
  );
}

function TaskWorkspace({ base, tenantId, canCreate, mode }: { mode?: TenantTask["mode"]; base: string; tenantId?: string; canCreate: boolean }) {
  const [createOpen, setCreateOpen] = useState(false);
  const [dispatch, setDispatch] = useState<TenantTask | null>(null);
  const [detail, setDetail] = useState<number | null>(null);
  const tasks = useQuery({ queryKey: [base, "tasks"], queryFn: () => apiGet<TenantTask[]>(base + "/tasks"), refetchInterval: 15_000 });
  const probes = useQuery({ queryKey: [base, "probes"], queryFn: () => apiGet<TenantProbe[]>(base + "/probes"), refetchInterval: 30_000 });
  const options = useQuery({
    queryKey: [base, "task-options"], queryFn: () => apiGet<TenantTaskOptions>(base + "/task-options"), refetchInterval: 30_000,
  });
  const visibleTasks = tasks.data?.filter(task => !mode || task.mode === mode);
  const canAddTask = options.data && options.data.usedTasks < options.data.limits.maxTasks;
  return (
    <div className="page-shell">
      <div className="page-header">
        <div className="grid gap-1">
          {tenantId && <Link to="/tenants" className="text-sm text-muted-foreground">返回租户管理</Link>}
          <h2 className="page-title">{tenantId ? "租户 #" + tenantId + " 的任务" : mode === "Scheduled" ? "定时任务" : mode === "OneTime" ? "单次任务" : "租户任务"}</h2>
          {options.data && <p className="text-sm text-muted-foreground">已用任务 {options.data.usedTasks} / {options.data.limits.maxTasks}
            {canCreate && !canAddTask && " · 任务名额已用完"}
          </p>}
        </div>
        {canCreate && <Button onClick={() => setCreateOpen(true)} disabled={probes.isLoading || !!probes.error || !canAddTask}>新建任务</Button>}
      </div>
      {probes.error && <p role="alert" className="text-destructive">{probes.error.message}</p>}
      {options.error && <p role="alert" className="text-destructive">无法读取租户额度 · {options.error.message}</p>}
      <div className="rounded-lg border">
        <Table><TableHeader><TableRow>
          {["任务名称", "拨测类型", "执行方式", "状态", "操作"].map(h => <TableHead key={h}>{h}</TableHead>)}
        </TableRow></TableHeader>
          <TableBody>
            {tasks.isLoading || tasks.error || !visibleTasks?.length ? <TableRow><TableCell colSpan={5} className="py-8 text-center">
              {tasks.error?.message || (tasks.isLoading ? "正在读取任务…" : "本租户暂无任务")}
            </TableCell></TableRow> : visibleTasks.map(task => <TableRow key={task.id}>
              <TableCell className="font-medium">{task.name}</TableCell><TableCell>{getTaskTypeLabel(task.taskType)}</TableCell>
              <TableCell>{task.mode === "OneTime" ? "单次" : "定时"}</TableCell><TableCell>{statusLabel(task.status)}</TableCell>
              <TableCell><div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setDetail(task.id)}>运行详情</Button>
                {canCreate && <Button size="sm" variant="outline"
                  disabled={!task.enabled || task.status === "quota_exceeded" || !probes.data?.length || !options.data}
                  onClick={() => setDispatch(task)}>手动下发</Button>}
              </div></TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
      </div>
      {createOpen && options.data && <CreateTaskDialog fixedMode={mode} base={base} probes={probes.data || []} options={options.data} onClose={() => setCreateOpen(false)} />}
      {dispatch && options.data && <DispatchDialog task={dispatch} base={base} probes={probes.data || []}
        limit={options.data.limits.maxBoundProbesPerTask} onClose={() => setDispatch(null)} />}
      {detail && <TaskDetail id={detail} base={base} probes={probes.data || []} onClose={() => setDetail(null)} />}
    </div>
  );
}

export function TenantTaskPage({ mode }: { mode?: TenantTask["mode"] } = {}) {
  const user = useAuthStore(s => s.user);
  const { tenantId } = useParams({ strict: false });
  const base = tenantId ? "/tenants/" + encodeURIComponent(tenantId) : "/tenant";
  const canCreate = isAdminRole(user?.roleType) || normalizeRoleType(user?.roleType) === "user";
  return <TaskWorkspace mode={mode} key={[base, mode, user?.id, user?.tenantId, user?.roleType].join(":")} base={base} tenantId={tenantId} canCreate={canCreate} />;
}
