import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { TaskParamsForm, defaultParams, normalizeTaskParams, validateTaskParams } from "@/components/task/TaskParamsForm";
import { ProbeChoices, type TenantProbe } from "@/components/task/ProbeChoices";
import { createIdempotentSubmit } from "@/lib/api";
import type { TenantTaskOptions } from "@/lib/tenantQuota";
import { getTaskTypeLabel } from "@/lib/taskType";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

const selectStyle = "h-9 rounded-md border bg-background px-3 text-sm";

export function CreateTaskDialog({ base, probes, options, fixedMode, onClose }: {
  base: string;
  probes: TenantProbe[];
  options: TenantTaskOptions;
  fixedMode?: "Scheduled" | "OneTime";
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [mode, setMode] = useState<string>(fixedMode || "OneTime");
  const [cron, setCron] = useState(() => "@every " + Math.max(60, options.limits.minTaskIntervalSeconds) + "s");
  const [taskType, setTaskType] = useState("");
  const [params, setParams] = useState<Record<string, unknown>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [submitIntent] = useState(createIdempotentSubmit);
  const available = probes.filter(p => taskType !== "websocket" || p.capabilities?.includes("websocket"));
  const probeIds = selected.filter(id => available.some(p => p.id === id && p.available !== false));
  const quotaFull = options.usedTasks >= options.limits.maxTasks;
  const tooManyProbes = probeIds.length > options.limits.maxBoundProbesPerTask;
  const create = useMutation({
    mutationFn: () => submitIntent(base + "/tasks", {
      name: name.trim(), desc: desc.trim(), taskType, mode,
      cron: mode === "Scheduled" ? cron.trim() : "", params: normalizeTaskParams(taskType, params), probeIds,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [base, "tasks"] });
      qc.invalidateQueries({ queryKey: [base, "task-options"] });
      if (base.startsWith("/tenants/")) qc.invalidateQueries({ queryKey: ["tenants", "capacity"] });
      toast.success(mode === "OneTime" ? "单次任务已创建并提交下发" : "定时任务已创建");
      onClose();
    },
    // A dispatch may fail after the server has accepted the task.
    onError: () => { qc.invalidateQueries({ queryKey: [base] }); },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    const issues = validateTaskParams(taskType, params);
    if (!probeIds.length) issues.push("请选择至少一个执行探针");
    if (quotaFull) issues.push("本租户任务名额已用完");
    if (tooManyProbes) issues.push("所选探针超过单任务上限");
    if (!name.trim()) issues.push("请输入任务名称");
    setErrors(issues);
    if (!issues.length) create.mutate();
  }
  return (
    <Dialog open onOpenChange={open => { if (!open && !create.isPending) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>新建任务</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid gap-5">
          <div className="grid gap-2"><Label htmlFor="task-name">任务名称</Label><Input id="task-name" required value={name} onChange={e => setName(e.target.value)} /></div>
          <div className="grid gap-2"><Label htmlFor="task-desc">说明（可选）</Label><Input id="task-desc" value={desc} onChange={e => setDesc(e.target.value)} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2"><Label htmlFor="task-mode">执行方式</Label>
              <select className={selectStyle} id="task-mode" disabled={!!fixedMode} value={mode} onChange={e => setMode(e.target.value)}>
                <option value="OneTime">单次，创建后立即下发</option><option value="Scheduled">定时执行</option>
              </select>
            </div>
            <div className="grid gap-2"><Label htmlFor="task-type">拨测类型</Label>
              <select className={selectStyle} id="task-type" required value={taskType} onChange={e => {
                const nextType = e.target.value;
                setTaskType(nextType);
                setParams({ ...defaultParams[nextType] });
                setErrors([]);
              }}>
                <option value="" disabled>请选择类型</option>
                {options.taskTypes.map(type => <option key={type} value={type}>{getTaskTypeLabel(type)}</option>)}
              </select>
            </div>
          </div>
          {mode === "Scheduled" && <div className="grid gap-2">
            <Label htmlFor="task-cron">执行周期（Cron 或 @every）</Label>
            <Input id="task-cron" value={cron} required onChange={e => setCron(e.target.value)} />
            {options.limits.minTaskIntervalSeconds > 0 && <p className="text-xs text-muted-foreground">本租户最短任务间隔为 {options.limits.minTaskIntervalSeconds} 秒。</p>}
          </div>}
          {taskType && <TaskParamsForm taskType={taskType} params={params} setParams={setParams} />}
          {["ping", "http", "websocket", "dns", "webspeedtest", "sql", "mtr"].includes(taskType) &&
            <details className="rounded-md border p-3">
              <summary className="cursor-pointer text-sm font-medium">高级参数</summary>
              <div className="mt-3"><TaskParamsForm taskType={taskType} params={params} setParams={setParams} step={2} /></div>
            </details>}
          <ProbeChoices probes={available} selected={probeIds} limit={options.limits.maxBoundProbesPerTask} onChange={setSelected} />
          {tooManyProbes && <p className="text-sm text-destructive">请将执行探针减少至 {options.limits.maxBoundProbesPerTask} 个以内。</p>}
          {quotaFull && <p role="alert" className="text-sm text-destructive">本租户任务名额已用完。</p>}
          {!probes.length && <p className="text-sm text-muted-foreground">请联系系统管理员为本租户授权执行探针。</p>}
          {errors.length > 0 && <ul role="alert" className="text-sm text-destructive">{errors.map(e => <li key={e}>{e}</li>)}</ul>}
          {create.error && <p role="alert" className="text-destructive">{create.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={create.isPending}>取消</Button>
            <Button disabled={create.isPending || quotaFull || tooManyProbes || !taskType || !probeIds.length}>{mode === "OneTime" ? "创建并下发" : "创建定时任务"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
