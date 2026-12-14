import { queryKeys, scopeForBase } from "@/lib/queryKeys";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProbeChoices, type TenantProbe } from "@/components/task/ProbeChoices";
import type { Tenant } from "./TenantManagePage";
import type { TenantTaskOptions } from "@/lib/tenantQuota";

interface LegacyTask {
  id: number;
  name: string;
  enabled: boolean;
  tenantId: number;
  legacyClaim: boolean;
  legacyMetricsMigrated: boolean;
}
interface Counts { samples: number; minuteSamples: number }

export function TenantLegacyClaim({ tenant, close }: { tenant: Tenant; close: () => void }) {
  const qc = useQueryClient();
  const tasks = useQuery({ queryKey: ["legacy-task-candidates"], queryFn: () => apiGet<LegacyTask[]>("/tasks") });
  const base = "/tenants/" + tenant.id;
  const probes = useQuery({ queryKey: queryKeys.probes.scope(scopeForBase(base)), queryFn: () => apiGet<TenantProbe[]>(base + "/probes") });
  const options = useQuery({ queryKey: queryKeys.taskOptions.scope(scopeForBase(base)), queryFn: () => apiGet<TenantTaskOptions>(base + "/task-options") });
  const [taskId, setTaskId] = useState(0);
  const [probeIds, setProbeIds] = useState<number[]>([]);
  const [preview, setPreview] = useState<Counts | null>(null);
  const action = useMutation({
    mutationFn: (dryRun: boolean) => apiPost<Counts>(base + "/legacy-tasks/" + taskId + "/claim", { dryRun, probeIds }),
    onSuccess: (counts, dryRun) => {
      if (dryRun) { setPreview(counts); return; }
      qc.invalidateQueries({ queryKey: ["legacy-task-candidates"] });
      qc.invalidateQueries({ queryKey: queryKeys.tasks.scope(scopeForBase(base)) });
      qc.invalidateQueries({ queryKey: queryKeys.taskOptions.scope(scopeForBase(base)) });
      qc.invalidateQueries({ queryKey: ["tenants", "capacity"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      close();
    },
  });
  const candidates = (tasks.data || []).filter(task => !task.enabled &&
    (!task.tenantId || (task.tenantId === tenant.id && task.legacyClaim && !task.legacyMetricsMigrated)));
  return <Dialog open onOpenChange={open => { if (!open && !action.isPending) close(); }}>
    <DialogContent aria-describedby={undefined} className="max-h-[88vh] overflow-y-auto">
      <DialogHeader><DialogTitle>迁移旧任务到{tenant.name}</DialogTitle></DialogHeader>
      <label className="grid gap-2 text-sm">已停用的旧任务
        <select className="rounded border bg-background p-2" disabled={action.isPending || !!preview} value={taskId} onChange={e => setTaskId(Number(e.target.value))}>
          <option value={0}>请选择任务</option>
          {candidates.map(task => <option key={task.id} value={task.id}>{task.name}（#{task.id}）</option>)}
        </select>
      </label>
      {!tasks.isLoading && !tasks.error && !candidates.length && <p>暂无可迁移任务。请先在平台任务管理中停用原任务。</p>}
      {!preview && <ProbeChoices probes={probes.data || []} selected={probeIds} onChange={setProbeIds} limit={options.data?.limits.maxBoundProbesPerTask} />}
      {preview && <p>将确认此任务及其历史归属，包括 {preview.samples} 条明细和分钟聚合中的 {preview.minuteSamples} 个样本。确认后任务只能归属于{tenant.name}，迁移完成后由管理员启用。</p>}
      {(tasks.error || probes.error || options.error || action.error) && <p role="alert" className="text-destructive">{(tasks.error || probes.error || options.error || action.error)?.message}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={action.isPending} onClick={close}>取消</Button>
        <Button disabled={!taskId || !probeIds.length || !options.data || probeIds.length > options.data.limits.maxBoundProbesPerTask || action.isPending} onClick={() => action.mutate(!preview)}>
          {action.isPending ? "处理中…" : preview ? "确认迁移" : "预演迁移"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
