import { queryKeys, scopeForBase } from "@/lib/queryKeys";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { TaskParamsForm, initialTaskParams, normalizeTaskParams, validateTaskParams } from "@/components/task/TaskParamsForm";
import { OneTimeStatusPageNotice, TaskFormFooter, TaskFormSection, TaskFormSteps, type TaskFormStep } from "@/components/task/TaskFormSteps";
import { ProbeChoices, type TenantProbe } from "@/components/task/ProbeChoices";
import { StatusPageSelect } from "@/components/task/StatusPageSelect";
import { apiGet, createIdempotentSubmit } from "@/lib/api";
import type { TenantTaskOptions } from "@/lib/tenantQuota";
import { getTaskTypeLabel } from "@/lib/taskType";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

const selectStyle = "h-9 w-full appearance-none rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-ring";

export interface TenantTask {
  id: number;
  name: string;
  desc: string;
  taskType: string;
  mode: "Scheduled" | "OneTime";
  cron: string;
  enabled: boolean;
  params: Record<string, unknown>;
  probeIds: number[];
  statusPageIds?: number[];
  statusPageName?: string;
  status: string;
}

export function CreateTaskDialog({ base, probes, options, fixedMode, source, onClose }: {
  base: string;
  probes: TenantProbe[];
  options: TenantTaskOptions;
  fixedMode?: TenantTask["mode"];
  source?: TenantTask;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [step, setStep] = useState<TaskFormStep>(1);
  const [name, setName] = useState(source ? source.name + "（副本）" : "");
  const [desc, setDesc] = useState(source?.desc || "");
  const [mode, setMode] = useState<TenantTask["mode"]>(fixedMode || source?.mode || "OneTime");
  const [cron, setCron] = useState(() => source?.cron || "@every " + Math.max(60, options.limits.minTaskIntervalSeconds) + "s");
  const [enabled, setEnabled] = useState(source?.enabled ?? true);
  const [taskType, setTaskType] = useState(source?.taskType || "");
  const [params, setParams] = useState<Record<string, unknown>>(() => initialTaskParams(taskType, source?.params));
  const [selected, setSelected] = useState(source?.probeIds || []);
  const [publication, setPublication] = useState(() => ({
    enabled: !!source?.statusPageIds?.length,
    ids: source?.statusPageIds || [],
    name: source?.statusPageName || "",
  }));
  const [errors, setErrors] = useState<string[]>([]);
  const [submitIntent] = useState(createIdempotentSubmit);
  const available = probes
    .filter(probe => taskType !== "websocket" || probe.capabilities?.includes("websocket"))
    .map(probe => mode === "OneTime" && probe.executable === false ? { ...probe, available: false } : probe);
  const probeIds = selected.filter(id => available.some(probe =>
    probe.id === id && probe.available !== false && probe.licenseRunnable !== false,
  ));
  const dispatchOnCreate = mode === "OneTime" && probeIds.length > 0;
  const quotaFull = options.usedTasks >= options.limits.maxTasks;
  const create = useMutation({
    mutationFn: () => submitIntent(base + "/tasks", {
      name: name.trim(), desc: desc.trim(), taskType, mode, enabled,
      cron: mode === "Scheduled" ? cron.trim() : "", params: normalizeTaskParams(taskType, params), probeIds,
      ...(mode === "Scheduled" && {
        statusPageIds: publication.enabled ? publication.ids : [],
        statusPageName: publication.name.trim(),
      }),
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.tasks.scope(scopeForBase(base)) });
      qc.invalidateQueries({ queryKey: queryKeys.taskOptions.scope(scopeForBase(base)) });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["status-pages"] });
      if (base.startsWith("/tenants/")) qc.invalidateQueries({ queryKey: ["tenants", "capacity"] });
      toast.success(dispatchOnCreate ? "单次任务已创建并提交下发" : mode === "OneTime" ? "单次任务已创建" : "定时任务已创建");
      onClose();
    },
    // A dispatch may fail after the server has accepted the task.
    onError: () => { qc.invalidateQueries({ queryKey: [base] }); },
  });

  function validateBasics() {
    const issues = validateTaskParams(taskType, params);
    if (!name.trim()) issues.push("请输入任务名称");
    if (!options.taskTypes.includes(taskType)) issues.push("请选择有效的拨测类型");
    if (mode === "Scheduled" && !cron.trim()) issues.push("请输入执行周期");
    if (!source && !probeIds.length) issues.push("请选择至少一个执行探针");
    if (probeIds.length > options.limits.maxBoundProbesPerTask) issues.push("所选探针超过单任务上限");
    if (quotaFull) issues.push("本租户任务名额已用完");
    setErrors(issues);
    if (issues.length) setStep(1);
    return issues.length === 0;
  }

  function nextStep() {
    if (step === 1 && !validateBasics()) return;
    setErrors([]);
    setStep(step === 1 ? 2 : 3);
  }

  function submit() {
    if (create.isPending || !validateBasics()) return;
    if (mode === "Scheduled" && publication.enabled && (!publication.ids.length || !publication.name.trim())) {
      setStep(3);
      setErrors(["请选择状态页面并填写公开展示名称"]);
      return;
    }
    create.mutate();
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !create.isPending) onClose(); }}>
      <DialogContent aria-describedby={undefined} showCloseButton={false} className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="shrink-0 gap-4 p-5 pb-0 sm:px-6">
          <DialogTitle>{source ? "复制任务" : "新建任务"}</DialogTitle>
          <TaskFormSteps step={step} />
        </DialogHeader>
        <form className="flex min-h-0 flex-col" noValidate onSubmit={event => {
          event.preventDefault();
          if (step === 3) submit();
          else nextStep();
        }}>
          <div key={step} className="min-h-0 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            {step === 1 && <>
              <TaskFormSection title="任务信息">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <Label htmlFor="task-name">任务名称</Label>
                    <Input id="task-name" required value={name} onChange={e => setName(e.target.value)} />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="task-type">拨测类型</Label>
                    <select className={selectStyle} id="task-type" required value={taskType} onChange={e => {
                      setTaskType(e.target.value);
                      setParams(initialTaskParams(e.target.value));
                      setErrors([]);
                    }}>
                      <option value="" disabled>请选择类型</option>
                      {options.taskTypes.map(type => <option key={type} value={type}>{getTaskTypeLabel(type)}</option>)}
                    </select>
                  </div>
                  <div className="grid gap-2 sm:col-span-2">
                    <Label htmlFor="task-desc">说明（可选）</Label>
                    <Input id="task-desc" value={desc} onChange={e => setDesc(e.target.value)} />
                  </div>
                  <div className="grid content-start gap-2">
                    <Label htmlFor="task-mode">执行方式</Label>
                    <select className={selectStyle} id="task-mode" disabled={!!fixedMode} value={mode} onChange={e => setMode(e.target.value as TenantTask["mode"])}>
                      <option value="OneTime">单次执行</option><option value="Scheduled">定时执行</option>
                    </select>
                  </div>
                  {mode === "Scheduled" && <div className="grid gap-2">
                    <Label htmlFor="task-cron">执行周期（Cron 或 @every）</Label>
                    <Input id="task-cron" value={cron} required onChange={e => setCron(e.target.value)} />
                    {options.limits.minTaskIntervalSeconds > 0 && <p className="text-xs text-muted-foreground">本租户最短任务间隔为 {options.limits.minTaskIntervalSeconds} 秒。</p>}
                  </div>}
                  {source && <div className="flex items-center gap-3">
                    <Label htmlFor="task-enabled">启用任务</Label>
                    <Switch id="task-enabled" checked={enabled} onCheckedChange={setEnabled} />
                  </div>}
                </div>
              </TaskFormSection>
              {taskType && <TaskFormSection title="拨测参数">
                <TaskParamsForm taskType={taskType} params={params} setParams={setParams} />
              </TaskFormSection>}
              <ProbeChoices
                label={source ? "执行探针（可选）" : "执行探针"}
                probes={available}
                selected={probeIds}
                limit={options.limits.maxBoundProbesPerTask}
                onChange={setSelected}
              />
              {!probes.length && <p className="text-sm text-muted-foreground">请联系系统管理员为本租户授权执行探针。</p>}
              {quotaFull && <p role="alert" className="text-sm text-destructive">本租户任务名额已用完。</p>}
            </>}
            {step === 2 && <TaskParamsForm taskType={taskType} params={params} setParams={setParams} step={2} />}
            {step === 3 && (mode === "Scheduled"
              ? <StatusPageSelect base={base} {...publication} onChange={setPublication} />
              : <OneTimeStatusPageNotice />)}
            {errors.length > 0 && <ul role="alert" className="text-sm text-destructive">{errors.map(error => <li key={error}>{error}</li>)}</ul>}
            {create.error && <p role="alert" className="text-sm text-destructive">{create.error.message}</p>}
          </div>
          <button type="submit" hidden tabIndex={-1} />
          <TaskFormFooter
            step={step}
            onBack={() => { setErrors([]); setStep(step === 3 ? 2 : 1); }}
            onNext={nextStep}
            onCancel={onClose}
            onSubmit={submit}
            submitLabel={dispatchOnCreate ? "创建并下发" : "创建任务"}
            pending={create.isPending}
            quickCreate={!!source}
            disabled={quotaFull}
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DelegatedTaskCopyDialog({ tenantId, taskId, onClose }: {
  tenantId: number; taskId: number; onClose: () => void;
}) {
  const base = "/tenants/" + tenantId;
  const task = useQuery({ queryKey: queryKeys.tasks.detail(scopeForBase(base), taskId), queryFn: () => apiGet<TenantTask>(base + "/tasks/" + taskId) });
  const probes = useQuery({ queryKey: queryKeys.probes.scope(scopeForBase(base)), queryFn: () => apiGet<TenantProbe[]>(base + "/probes") });
  const options = useQuery({ queryKey: queryKeys.taskOptions.scope(scopeForBase(base)), queryFn: () => apiGet<TenantTaskOptions>(base + "/task-options") });
  if (task.data && probes.data && options.data) {
    return <CreateTaskDialog key={base + "/" + taskId} fixedMode={task.data.mode} base={base} probes={probes.data} options={options.data} source={task.data} onClose={onClose} />;
  }
  const error = task.error || probes.error || options.error;
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={undefined} showCloseButton={false}>
        <DialogHeader><DialogTitle>复制任务</DialogTitle></DialogHeader>
        {error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : <p role="status" className="text-sm text-muted-foreground">正在读取租户任务配置…</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={onClose}>取消</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
