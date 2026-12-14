import { getTaskParams } from "@/lib/data-utils";
import { TaskFormSteps, TaskFormSection, TaskFormFooter, type TaskFormStep } from "@/components/task/TaskFormSteps";
import { runBatch } from "@/lib/batch";
import { queryKeys } from "@/lib/queryKeys";
import { DelegatedTaskCopyDialog } from "@/pages/tenant/CreateTaskDialog";
import { ProbeChoices, type TenantProbe } from "@/components/task/ProbeChoices";
import { StatusPageSelect } from "@/components/task/StatusPageSelect";
import { TenantFilter } from "@/components/TenantFilter";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiGet, apiPost, apiPut, apiDelete, createIdempotentSubmit } from "@/lib/api";
import { bindTaskToTenantCatalog, syncTaskTenantCatalog } from "@/lib/tenantCatalog";
import { useWorkspace } from "@/lib/workspace";
import type { TenantTaskOptions } from "@/lib/tenantQuota";
import {
  Copy,
  Plus,
  Pencil,
  Trash2,
  Search,
  RotateCw,
  Play,
  Square,
  Loader2,
  Network,
  BookOpen,
  Zap,
  Activity,
  Globe,
  Database,
  FileText,
  Clock,
  CheckCircle2,
  HardDrive,
  Shield,
} from "lucide-react";
import dayjs from "dayjs";
import { toast } from "sonner";
import { ProbeSelectModal } from "@/components/task/ProbeSelectModal";
import { DimensionSelectModal } from "@/components/task/DimensionSelectModal";

import {
  defaultParams,
  initialTaskParams,
  TaskParamsForm,
  validateTaskParams,
  normalizeTaskParams,
} from "@/components/task/TaskParamsForm";
import {
  getTaskTypeLabel,
  normalizeTaskType,
  usesBoundProbes,
  taskTypeOptions,
} from "@/lib/taskType";
import { TablePagination } from "@/components/common/TablePagination";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { useWorkspaceTasks } from "@/hooks/use-workspace-tasks";



function getTaskAddress(task: any): string {
  const params = getTaskParams(task);
  const taskType = normalizeTaskType(task?.taskType);
  if (taskType === "dns") {
    return (
      params?.domainName ||
      params?.domain ||
      params?.domain_name ||
      params?.url ||
      "-"
    );
  }
  if (taskType === "sql") {
    const host = params?.host || "";
    const port = params?.port ? `:${params.port}` : "";
    const database = params?.database ? `/${params.database}` : "";
    return host ? `${host}${port}${database}` : params?.url || "-";
  }
  if (taskType === "mtr") {
    return params?.target || params?.url || "-";
  }
  if (taskType === "filedownload") {
    return params?.url || "-";
  }
  if (taskType === "webspeedtest") {
    return params?.url || "-";
  }
  if (taskType === "cert") {
    return params?.url || "-";
  }
  return (
    params?.target ||
    params?.url ||
    params?.host ||
    params?.address ||
    params?.endpoint ||
    params?.name ||
    task?.target ||
    "-"
  );
}

const selectClass = "h-9 w-full appearance-none rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";

const CRON_PRESETS = [
  { value: "* * * * * *", label: "每1秒", seconds: 1 },
  { value: "*/5 * * * * *", label: "每5秒", seconds: 5 },
  { value: "*/10 * * * * *", label: "每10秒", seconds: 10 },
  { value: "*/30 * * * * *", label: "每30秒", seconds: 30 },
  { value: "0 * * * * *", label: "每60秒 (1分钟)", seconds: 60 },
  { value: "0 */5 * * * *", label: "每300秒 (5分钟)", seconds: 300 },
  { value: "0 */10 * * * *", label: "每600秒 (10分钟)", seconds: 600 },
];

export function TaskScheduledPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { isTenant, canWrite, routePrefix } = useWorkspace();
  const editable = !isTenant || canWrite;
  const [formMode, setFormMode] = useState<"new" | "edit" | "copy" | null>(null);
  const [step, setStep] = useState<TaskFormStep>(1);
  const [sourceTask, setSourceTask] = useState<any>(null);
  const copying = formMode === "copy";
  const [delegatedCopy, setDelegatedCopy] = useState<{ tenantId: number; taskId: number } | null>(null);
  const editingTask = formMode === "edit" ? sourceTask : null;
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [probeModalTaskId, setProbeModalTaskId] = useState<number | null>(null);
  const [dimensionModalTaskId, setDimensionModalTaskId] = useState<
    number | null
  >(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [dimensionFilter, setDimensionFilter] = useState("all");
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([]);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);
  const [dimensionDraft, setDimensionDraft] = useState<number[] | null>(null);
  const [copyProbeSelection, setCopyProbeSelection] = useState<number[]>([]);
  const submitIntent = useRef(createIdempotentSubmit());
  const [form, setForm] = useState({
    name: "",
    desc: "",
    taskType: "ping",
    mode: "Scheduled",
    cron: "0 * * * * *",
    enabled: true,
  });
  const [publication, setPublication] = useState({ enabled: false, ids: [] as number[], name: "" });
  const [params, setParams] = useState<any>(defaultParams["ping"]);

  const { data: tasks = [], isLoading } = useWorkspaceTasks(isTenant, tenantId);

  const tenantCopy = copying && isTenant;
  const tenantProbes = useQuery({
    queryKey: ["probes", "tenant"],
    queryFn: () => apiGet<TenantProbe[]>("/tenant/probes"),
    enabled: tenantCopy,
  });
  const copyProbeChoices = (tenantProbes.data ?? []).filter((probe) =>
    form.taskType !== "websocket" || probe.capabilities?.includes("websocket"));
  const copyProbeIds = copyProbeChoices
    .filter((probe) => probe.available !== false && probe.licenseRunnable !== false && copyProbeSelection.includes(probe.id))
    .map((probe) => probe.id);
  const { data: dimensions = [], isSuccess: dimensionsLoaded, error: dimensionsError, refetch: reloadDimensions } = useQuery({
    queryKey: ["dimensions", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/dimensions" : "/dimensions"),
  });
  const { data: adminTaskDimensions = [], isSuccess: bindingsLoaded, error: bindingsError, refetch: reloadBindings } = useQuery({
    queryKey: ["task-dimensions"],
    queryFn: () => apiGet("/relation/task-dimension"),
    enabled: !isTenant,
  });
  const taskDimensions = useMemo(() => {
    if (!isTenant) return adminTaskDimensions;
    return (Array.isArray(dimensions) ? dimensions : []).flatMap((dim: any) =>
      (Array.isArray(dim?.taskIds) ? dim.taskIds : []).map((taskId: any) => ({
        dimensionId: dim.id,
        taskId,
      })),
    );
  }, [adminTaskDimensions, dimensions, isTenant]);
  const selectedDimensionIds: number[] = dimensionDraft ?? (Array.isArray(taskDimensions) ? taskDimensions : [])
    .filter((rel: any) => Number(rel.taskId) === Number(sourceTask?.id))
    .map((rel: any) => Number(rel.dimensionId));
  const dimensionsReady = dimensionsLoaded && (isTenant || bindingsLoaded);
  const dimensionError = dimensionsError || (!isTenant && bindingsError);
  const { data: securityPolicies } = useQuery({
    queryKey: queryKeys.sys.securityPolicy(),
    queryFn: () => apiGet("/security/policies"),
    enabled: !isTenant,
    staleTime: 60_000,
  });
  const { data: tenantOptions } = useQuery({
    queryKey: queryKeys.taskOptions.scope("tenant"),
    queryFn: () => apiGet<TenantTaskOptions>("/tenant/task-options"),
    enabled: isTenant,
  });
  const minInterval = tenantOptions?.limits?.minTaskIntervalSeconds || 0;
  const cronOptions = useMemo(() => {
    const base =
      !isTenant || minInterval <= 0
        ? [...CRON_PRESETS]
        : CRON_PRESETS.filter((item) => item.seconds >= minInterval);
    if (
      isTenant &&
      minInterval > 0 &&
      !base.some((item) => item.seconds === minInterval)
    ) {
      base.push({
        value: `@every ${minInterval}s`,
        label: `每${minInterval}秒`,
        seconds: minInterval,
      });
      base.sort((a, b) => a.seconds - b.seconds);
    }
    const editingCron = String(sourceTask?.cron || "").trim();
    if (editingCron && !base.some((item) => item.value === editingCron)) {
      base.push({
        value: editingCron,
        label: editingCron,
        seconds: minInterval,
      });
    }
    return base;
  }, [isTenant, minInterval, sourceTask]);
  const availableTaskTypes = useMemo(() => {
    const all = taskTypeOptions(isTenant ? undefined : securityPolicies);
    if (!isTenant || !tenantOptions?.taskTypes?.length) return all;
    const allowed = new Set(tenantOptions.taskTypes.map((x) => normalizeTaskType(x)));
    return all.filter((item) => allowed.has(normalizeTaskType(item.value)));
  }, [isTenant, securityPolicies, tenantOptions]);

  const quotaUnavailable = isTenant && (!tenantOptions || tenantOptions.usedTasks >= tenantOptions.limits.maxTasks);

  const createMut = useMutation({
    mutationFn: async (data: any) => {
      if (!isTenant) {
        await apiPost("/tasks", data);
        return;
      }
      const { dimensionIds = [], ...payload } = data;
      const created = await submitIntent.current("/tenant/tasks", payload);
      const taskId = Number(created?.id);
      if (taskId > 0) {
        try {
          await bindTaskToTenantCatalog("dimensions", dimensionIds, taskId);
        } catch (error) {
          return { taskId, message: error instanceof Error ? error.message : "绑定维度失败" };
        }
      }
    },
    onSuccess: (bindingError) => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      qc.invalidateQueries({ queryKey: ["status-pages"] });
      if (isTenant) {
        qc.invalidateQueries({ queryKey: queryKeys.taskOptions.scope("tenant") });
      }
      setFormMode(null);
      if (bindingError) {
        toast.warning(`任务 #${bindingError.taskId} 已创建，请重新确认维度关联。${bindingError.message}`);
        setDimensionModalTaskId(bindingError.taskId);
      } else {
        toast.success(t("common.success"));
      }
    },
    onError: (err: any) => {
      if (isTenant) {
        qc.invalidateQueries({ queryKey: ["tasks"] });
        qc.invalidateQueries({ queryKey: queryKeys.taskOptions.scope("tenant") });
      }
      toast.error(err?.message || t("common.error"));
    },
  });
  const updateMut = useMutation({
    mutationFn: async ({ id, ...data }: any) => {
      if (!isTenant) {
        return apiPut(`/tasks/${id}`, data);
      }
      const { dimensionIds, taskType: _taskType, mode: _mode, ...payload } = data;
      const updated = await apiPut(`/tenant/tasks/${id}`, payload);
      if (Array.isArray(dimensionIds)) {
        await syncTaskTenantCatalog("dimensions", dimensions, dimensionIds, id);
      }
      return updated;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      qc.invalidateQueries({ queryKey: ["status-pages"] });
      if (isTenant) {
        qc.invalidateQueries({ queryKey: queryKeys.taskOptions.scope("tenant") });
      }
      setFormMode(null);
      toast.success(t("common.success"));
    },
    onError: (err: any) => toast.error(err?.message || t("common.error")),
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) =>
      apiDelete(isTenant ? `/tenant/tasks/${id}` : `/tasks/${id}`),
    onSuccess: (_res, id) => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      if (isTenant) {
        qc.invalidateQueries({ queryKey: ["status-pages"] });
        qc.invalidateQueries({ queryKey: queryKeys.taskOptions.scope("tenant") });
      }
      setSelectedTaskIds((prev) => prev.filter((taskId) => taskId !== id));
      toast.success(t("common.success"));
    },
    onError: (err: any) => toast.error(err?.message || t("common.error")),
  });
  const batchDeleteMut = useMutation({
    mutationFn: (ids: number[]) => runBatch(ids, id => apiDelete(isTenant ? `/tenant/tasks/${id}` : `/tasks/${id}`)),
    onSuccess: ({ succeeded, failed }) => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      if (isTenant) {
        qc.invalidateQueries({ queryKey: ["status-pages"] });
        qc.invalidateQueries({ queryKey: queryKeys.taskOptions.scope("tenant") });
      }
      setSelectedTaskIds(failed);
      setBatchDeleteOpen(failed.length > 0);
      if (failed.length) toast.error(`已删除 ${succeeded.length} 个任务，失败 ${failed.length} 个（ID ${failed.join("、")}）`);
      else toast.success(`已删除 ${succeeded.length} 个任务`);
    },
    onError: (err: any) => toast.error(err?.message || t("common.error")),
  });

  const openForm = (mode: "new" | "edit" | "copy", task?: any) => {
    if (mode === "copy" && !isTenant && task.tenantId > 0) {
      setDelegatedCopy({ tenantId: task.tenantId, taskId: task.id });
      return;
    }
    const taskType = task ? normalizeTaskType(task.taskType) : availableTaskTypes[0]?.value || "ping";
    const defaultCron = cronOptions.find((item) => item.value === "0 * * * * *")?.value
      || cronOptions[0]?.value || "0 * * * * *";
    const ids = Array.isArray(task?.statusPageIds) ? [...task.statusPageIds] : [];
    setPublication({ enabled: ids.length > 0, ids, name: task?.statusPageName || "" });
    setForm({
      name: mode === "copy" ? task.name + "（副本）" : task?.name || "",
      desc: task?.desc || "",
      taskType,
      mode: "Scheduled",
      cron: task?.cron || defaultCron,
      enabled: task?.enabled ?? true,
    });
    setParams(initialTaskParams(taskType, task ? getTaskParams(task) : undefined));
    setSourceTask(task || null);
    setDimensionDraft(task ? null : []);
    setCopyProbeSelection(Array.isArray(task?.probeIds) ? task.probeIds : []);
    submitIntent.current = createIdempotentSubmit();
    setValidationErrors([]);
    setStep(1);
    setFormMode(mode);
  };
  const handleTypeChange = (tt: string) => {
    setForm({ ...form, taskType: tt });
    setParams(initialTaskParams(tt));
    setStep(1);
  };

  const validateBasics = () => {
    const errors = validateTaskParams(form.taskType, params);
    if (!form.name.trim()) errors.push("请输入任务名称");
    if (!form.cron.trim()) errors.push("请选择执行频率");
    if (!editingTask && quotaUnavailable) errors.push("本租户任务名额已用完或额度尚未加载");
    if (tenantCopy && tenantOptions && copyProbeIds.length > tenantOptions.limits.maxBoundProbesPerTask) {
      errors.push("所选探针数量超过单任务上限");
    }
    if (!editingTask && !availableTaskTypes.some((item) => item.value === form.taskType)) {
      errors.push("请选择当前可用的任务类型");
    }
    if (sourceTask && !dimensionsReady) {
      errors.push(dimensionError ? "读取绑定维度失败，请刷新后重试" : "正在读取绑定维度，请稍候");
    }
    if (errors.length) {
      setStep(1);
      setValidationErrors(errors);
      return false;
    }
    return true;
  };

  const handleNextStep = () => {
    if (step === 1 && !validateBasics()) return;
    setValidationErrors([]);
    setStep(step === 1 ? 2 : 3);
  };

  const handleSubmit = () => {
    if (createMut.isPending || updateMut.isPending || !validateBasics()) return;
    if (publication.enabled && (!publication.ids.length || !publication.name.trim())) {
      setStep(3);
      setValidationErrors(["请选择状态页面并填写公开展示名称"]);
      return;
    }
    const data = {
      ...form,
      name: form.name.trim(),
      desc: form.desc.trim(),
      cron: form.cron.trim(),
      params: normalizeTaskParams(form.taskType, params),
      dimensionIds: selectedDimensionIds,
      statusPageIds: publication.enabled ? publication.ids : [],
      statusPageName: publication.name.trim(),
      ...(tenantCopy && { probeIds: copyProbeIds }),
      ...(copying && !isTenant && { schedulePolicy: sourceTask.schedulePolicy }),
    };
    if (editingTask) {
      updateMut.mutate({ id: editingTask.id, ...data });
    } else {
      createMut.mutate(data);
    }
  };
  const saving = createMut.isPending || updateMut.isPending;

  const scheduledTasks = useMemo(
    () =>
      (Array.isArray(tasks) ? tasks : []).filter(
        (t: any) => t.mode === "Scheduled",
      ),
    [tasks],
  );
  const dimensionTaskIDs = useMemo(
    () =>
      new Set(
        (Array.isArray(taskDimensions) ? taskDimensions : [])
          .filter((rel: any) =>
            dimensionFilter === "all"
              ? true
              : Number(rel.dimensionId) === Number(dimensionFilter),
          )
          .map((rel: any) => Number(rel.taskId)),
      ),
    [dimensionFilter, taskDimensions],
  );
  const filteredTasks = useMemo(
    () =>
      scheduledTasks.filter((t: any) => {
        const matchesSearch =
          t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          t.taskType.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesStatus =
          statusFilter === "all" ||
          (statusFilter === "enabled" ? t.enabled : !t.enabled);
        const matchesType =
          typeFilter === "all" ||
          normalizeTaskType(t.taskType) === normalizeTaskType(typeFilter);
        const matchesDimension =
          dimensionFilter === "all" || dimensionTaskIDs.has(Number(t.id));
        return matchesSearch && matchesStatus && matchesType && matchesDimension;
      }),
    [
      dimensionFilter,
      dimensionTaskIDs,
      scheduledTasks,
      searchQuery,
      statusFilter,
      typeFilter,
    ],
  );
  const {
    page,
    pageSize,
    total,
    totalPages,
    pagedItems: pagedTasks,
    setPage,
    setPageSize,
  } = useTablePagination(filteredTasks);
  const selectedTaskIdSet = useMemo(
    () => new Set(selectedTaskIds),
    [selectedTaskIds],
  );
  const visibleTaskIds = useMemo(
    () => pagedTasks.map((task: any) => Number(task.id)),
    [pagedTasks],
  );
  const selectedTasks = useMemo(
    () =>
      scheduledTasks.filter((task: any) =>
        selectedTaskIdSet.has(Number(task.id)),
      ),
    [scheduledTasks, selectedTaskIdSet],
  );
  const visibleSelectedCount = useMemo(
    () => visibleTaskIds.filter((id) => selectedTaskIdSet.has(id)).length,
    [selectedTaskIdSet, visibleTaskIds],
  );
  const allVisibleSelected =
    visibleTaskIds.length > 0 && visibleSelectedCount === visibleTaskIds.length;
  const someVisibleSelected =
    visibleSelectedCount > 0 && visibleSelectedCount < visibleTaskIds.length;

  useEffect(() => {
    if (selectedTaskIds.length === 0) return;
    const existingIds = new Set(
      scheduledTasks.map((task: any) => Number(task.id)),
    );
    const next = selectedTaskIds.filter((id) => existingIds.has(id));
    if (next.length !== selectedTaskIds.length) {
      setSelectedTaskIds(next);
    }
  }, [scheduledTasks, selectedTaskIds]);

  const toggleTaskSelected = (taskId: number, checked: boolean) => {
    setSelectedTaskIds((prev) => {
      if (checked) return Array.from(new Set([...prev, taskId]));
      return prev.filter((id) => id !== taskId);
    });
  };

  const toggleVisibleSelected = (checked: boolean) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      visibleTaskIds.forEach((id) => {
        if (checked) {
          next.add(id);
        } else {
          next.delete(id);
        }
      });
      return Array.from(next);
    });
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div className="flex items-center gap-3">
          <h2 className="page-title">{t("task.title")}</h2>
          {isTenant && tenantOptions && (
            <Badge variant="outline" className="font-normal">
              已用任务 {tenantOptions.usedTasks} / {tenantOptions.limits.maxTasks}
            </Badge>
          )}
        </div>
        <div className="page-toolbar">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="h-9 w-9"
                onClick={() => qc.invalidateQueries({ queryKey: ["tasks"] })}
              >
                <RotateCw className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>刷新</TooltipContent>
          </Tooltip>

          <TenantFilter
            value={tenantId}
            onChange={(id) => {
              setTenantId(id);
              setPage(1);
              setSelectedTaskIds([]);
            }}
          />
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-32">
              <SelectValue placeholder="全部状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              <SelectItem value="enabled">启用</SelectItem>
              <SelectItem value="disabled">禁用</SelectItem>
            </SelectContent>
          </Select>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-32">
              <SelectValue placeholder="全部类型" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部类型</SelectItem>
              {availableTaskTypes.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={dimensionFilter} onValueChange={setDimensionFilter}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="全部维度" />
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

          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4" />
            <Input
              type="search"
              placeholder="任务名称搜索"
              className="w-64 pl-8"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          {editable && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  className="h-9 w-9"
                  disabled={quotaUnavailable}
                  onClick={() => openForm("new")}
                  title={t("task.newTask")}
                  aria-label={t("task.newTask")}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("task.newTask")}</TooltipContent>
            </Tooltip>
          )}
          {editable && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="destructive"
                  size="icon"
                  className="h-9 w-9"
                  disabled={selectedTasks.length === 0 || batchDeleteMut.isPending}
                  onClick={() => setBatchDeleteOpen(true)}
                  title="批量删除"
                  aria-label="批量删除"
                >
                  {batchDeleteMut.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>批量删除</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      <div className="flex-1">
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                {editable && (
                  <TableHead className="w-[48px]">
                    <Checkbox
                      checked={
                        allVisibleSelected
                          ? true
                          : someVisibleSelected
                            ? "indeterminate"
                            : false
                      }
                      disabled={visibleTaskIds.length === 0}
                      onCheckedChange={(checked) =>
                        toggleVisibleSelected(checked === true)
                      }
                    />
                  </TableHead>
                )}
                <TableHead className="w-[80px] ">ID</TableHead>
                <TableHead>任务名称</TableHead>
                <TableHead className="w-[100px] ">类型</TableHead>
                <TableHead className="w-[100px] text-center ">状态</TableHead>
                <TableHead>拨测地址</TableHead>
                <TableHead className="w-[120px] text-center ">
                  关联探针数
                </TableHead>
                <TableHead className="w-[120px] text-center ">
                  关联维度数
                </TableHead>
                <TableHead className="w-[120px] text-center ">
                  拨测频率
                </TableHead>
                <TableHead className="w-[140px] ">更新时间</TableHead>
                <TableHead className="w-[180px] text-right ">
                  {t("common.actions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={editable ? 11 : 10} className="h-32 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </TableCell>
                </TableRow>
              ) : !filteredTasks?.length ? (
                <TableRow>
                  <TableCell colSpan={editable ? 11 : 10} className="h-32 text-center">
                    {t("common.noData")}
                  </TableCell>
                </TableRow>
              ) : (
                pagedTasks.map((task: any) => {
                  const boundProbes = Array.isArray(task.probeIds) ? task.probeIds.length : 0;
                  const boundDimensions = (
                    Array.isArray(taskDimensions) ? taskDimensions : []
                  ).filter((td: any) => td.taskId === task.id).length;
                  const taskAddress = getTaskAddress(task);
                  const getFrequency = (cron: string) => {
                    const freqs: Record<string, string> = {
                      "* * * * * *": "每1秒",
                      "*/5 * * * * *": "每5秒",
                      "*/10 * * * * *": "每10秒",
                      "*/30 * * * * *": "每30秒",
                      "0 * * * * *": "每1分钟",
                      "0 */5 * * * *": "每5分钟",
                      "0 */10 * * * *": "每10分钟",
                    };
                    const everyMatch = /^@every\s+(\d+)s$/i.exec(
                      String(cron || "").trim(),
                    );
                    const label =
                      freqs[cron] ||
                      (everyMatch ? `每${everyMatch[1]}秒` : cron);
                    return (
                      <div className="flex items-center justify-center">
                        <Badge
                          variant="outline"
                          className="flex shrink-0 items-center gap-1 rounded border-border bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground"
                        >
                          <Clock className="h-3 w-3" />
                          {label}
                        </Badge>
                      </div>
                    );
                  };

                  const getTypeBadge = (type: string) => {
                    const normalizedType = normalizeTaskType(type);
                    const styles: Record<
                      string,
                      {
                        bg: string;
                        text: string;
                        border: string;
                        icon: any;
                        label: string;
                      }
                    > = {
                      ping: {
                        bg: "bg-violet-500/15",
                        text: "text-violet-700 dark:text-violet-300",
                        border: "border-violet-500/20",
                        icon: Activity,
                        label: "Ping",
                      },
                      http: {
                        bg: "bg-blue-500/15",
                        text: "text-blue-700 dark:text-blue-300",
                        border: "border-blue-500/20",
                        icon: Globe,
                        label: "HTTP",
                      },
                      websocket: {
                        bg: "bg-teal-500/15",
                        text: "text-teal-700 dark:text-teal-300",
                        border: "border-teal-500/20",
                        icon: Globe,
                        label: "WebSocket",
                      },
                      dns: {
                        bg: "bg-emerald-500/15",
                        text: "text-emerald-700 dark:text-emerald-300",
                        border: "border-emerald-500/20",
                        icon: Activity,
                        label: "DNS",
                      },
                      filedownload: {
                        bg: "bg-sky-500/15",
                        text: "text-sky-700 dark:text-sky-300",
                        border: "border-sky-500/20",
                        icon: BookOpen,
                        label: "filedownload",
                      },
                      webspeedtest: {
                        bg: "bg-indigo-500/15",
                        text: "text-indigo-700 dark:text-indigo-300",
                        border: "border-indigo-500/20",
                        icon: BookOpen,
                        label: "webspeedtest",
                      },
                      cert: {
                        bg: "bg-rose-500/15",
                        text: "text-rose-700 dark:text-rose-300",
                        border: "border-rose-500/20",
                        icon: Shield,
                        label: "cert",
                      },
                      mtr: {
                        bg: "bg-cyan-500/15",
                        text: "text-cyan-700 dark:text-cyan-300",
                        border: "border-cyan-500/20",
                        icon: Network,
                        label: "MTR",
                      },
                      sql: {
                        bg: "bg-amber-500/15",
                        text: "text-amber-700 dark:text-amber-300",
                        border: "border-amber-500/20",
                        icon: Zap,
                        label: "SQL",
                      },
                    };
                    const style = styles[normalizedType] || {
                      bg: "bg-muted",
                      text: "text-muted-foreground",
                      border: "border-border",
                      icon: Activity,
                      label: getTaskTypeLabel(type),
                    };
                    const Icon = style.icon;
                    return (
                      <Badge
                        variant="outline"
                        className={`${style.bg} ${style.text} ${style.border} flex w-fit items-center gap-1 rounded px-2 py-0.5 text-xs font-medium`}
                      >
                        <Icon className="h-3 w-3" />
                        {style.label}
                      </Badge>
                    );
                  };

                  return (
                    <TableRow key={task.id}>
                      {editable && (
                        <TableCell>
                          <Checkbox
                            checked={selectedTaskIdSet.has(Number(task.id))}
                            onCheckedChange={(checked) =>
                              toggleTaskSelected(Number(task.id), checked === true)
                            }
                          />
                        </TableCell>
                      )}
                      <TableCell className="font-mono text-[10px]">
                        <span className="rounded bg-muted px-1.5 py-0.5">
                          {task.id}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm font-medium text-foreground">
                        <div className="flex items-center gap-2">
                          <span>{task.name}</span>
                          {task.licenseInvalid && (
                            <Badge
                              variant="destructive"
                              className="h-5 px-1.5 text-[10px]"
                              title={
                                task.licenseInvalidReason || "该任务当前已失效"
                              }
                            >
                              已失效
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{getTypeBadge(task.taskType)}</TableCell>
                      <TableCell>
                        <div className="flex justify-center">
                          {task.enabled ? (
                            <Badge
                              variant="outline"
                              className="flex items-center gap-1 rounded border-emerald-500/20 bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-300"
                            >
                              <CheckCircle2 className="h-3 w-3" /> 启用
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="flex items-center gap-1 rounded border-border bg-muted px-2 py-0.5 text-xs font-medium"
                            >
                              <Square className="h-3 w-3" /> 禁用
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell
                        className="text-sm font-mono truncate max-w-[200px]"
                        title={taskAddress}
                      >
                        {taskAddress}
                      </TableCell>
                      <TableCell className="text-center">
                        {!editable || !usesBoundProbes(task) ? (
                          <Badge
                            variant="outline"
                            className="h-6 border-border bg-muted px-2 text-[11px] font-medium"
                          >
                            <HardDrive className="mr-1 h-3 w-3" />
                            {boundProbes}
                          </Badge>
                        ) : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-6 border-border bg-muted px-2 text-[11px] font-medium hover:bg-muted/80"
                                onClick={() => setProbeModalTaskId(task.id)}
                              >
                                <HardDrive className="mr-1 h-3 w-3" />
                                {boundProbes}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>关联探针</TooltipContent>
                          </Tooltip>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        {!editable ? (
                          <Badge
                            variant="outline"
                            className="h-6 border-border bg-muted px-2 text-[11px] font-medium"
                          >
                            <Network className="mr-1 h-3 w-3" />
                            {boundDimensions}
                          </Badge>
                        ) : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-6 border-border bg-muted px-2 text-[11px] font-medium hover:bg-muted/80"
                                onClick={() => setDimensionModalTaskId(task.id)}
                              >
                                <Network className="mr-1 h-3 w-3" />
                                {boundDimensions}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>关联维度</TooltipContent>
                          </Tooltip>
                        )}
                      </TableCell>
                      <TableCell>{getFrequency(task.cron)}</TableCell>
                      <TableCell className="text-xs font-medium">
                        {task.updatedAt || task.createdAt
                          ? dayjs(task.updatedAt || task.createdAt).format("MM-DD HH:mm")
                          : "-"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end items-center gap-2">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 hover:bg-muted hover:text-foreground"
                                onClick={() => {
                                  const tt = normalizeTaskType(task.taskType);
                                  if (tt) {
                                    const end = dayjs();
                                    const start = end.subtract(3, "hour");
                                    navigate({
                                      to: `${routePrefix}/logs/${tt}` as any,
                                      search: {
                                        task_id: String(task.id),
                                        ...(tenantId ? { tenantId } : {}),
                                        startTime: start.format("YYYY-MM-DD HH:mm:ss"),
                                        endTime: end.format("YYYY-MM-DD HH:mm:ss"),
                                      } as any,
                                    });
                                  }
                                }}
                              >
                                <FileText className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>日志</TooltipContent>
                          </Tooltip>

                          {editable && (
                            <>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 hover:bg-primary/10 hover:text-primary"
                                    onClick={() => openForm("edit", task)}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>编辑</TooltipContent>
                              </Tooltip>

                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 hover:bg-primary/10 hover:text-primary"
                                    aria-label="复制任务"
                                    disabled={quotaUnavailable}
                                    onClick={() => openForm("copy", task)}
                                  >
                                    <Copy className="h-4 w-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>复制任务</TooltipContent>
                              </Tooltip>

                              <div className="flex items-center px-1">
                                <Switch
                                  checked={task.enabled}
                                  onCheckedChange={(checked) =>
                                    updateMut.mutate({
                                      id: task.id,
                                      enabled: checked,
                                    })
                                  }
                                  className="scale-90 data-[state=checked]:bg-primary"
                                />
                              </div>

                              <AlertDialog>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <AlertDialogTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 hover:bg-destructive/10 hover:text-destructive"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </Button>
                                    </AlertDialogTrigger>
                                  </TooltipTrigger>
                                  <TooltipContent>删除</TooltipContent>
                                </Tooltip>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>确认删除？</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      确认删除定时任务「
                                      <span className="text-foreground">
                                        {task.name}
                                      </span>
                                      」？ 所有的执行记录和报警可能会受到影响。
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>取消</AlertDialogCancel>
                                    <AlertDialogAction
                                      onClick={() => deleteMut.mutate(task.id)}
                                      className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                                    >
                                      确认删除
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </Card>
      </div>
      <TablePagination
        className="px-4"
        page={page}
        pageSize={pageSize}
        total={total}
        totalPages={totalPages}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      {delegatedCopy && (
        <DelegatedTaskCopyDialog
          tenantId={delegatedCopy.tenantId}
          taskId={delegatedCopy.taskId}
          onClose={() => setDelegatedCopy(null)}
        />
      )}
      <Dialog open={formMode !== null} onOpenChange={(open) => { if (!open && !saving) setFormMode(null); }}>
        <DialogContent aria-describedby={undefined} showCloseButton={false} className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
          <DialogHeader className="shrink-0 gap-4 border-b p-5 sm:px-6">
            <DialogTitle>{copying ? "复制任务" : editingTask ? t("task.editTask") : t("task.newTask")}</DialogTitle>
            <TaskFormSteps step={step} />
          </DialogHeader>
          <div key={step} className="min-h-0 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
            {step === 1 && (
              <>
                <TaskFormSection title="任务信息">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <Label htmlFor="scheduled-name">{t("task.taskName")}</Label>
                      <Input id="scheduled-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="scheduled-desc">描述（可选）</Label>
                      <Input id="scheduled-desc" value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} />
                    </div>
                    <div className="grid content-start gap-2">
                      <Label htmlFor="scheduled-type">{t("task.taskType")}</Label>
                      <select
                        id="scheduled-type"
                        className={selectClass}
                        value={form.taskType}
                        onChange={(e) => handleTypeChange(e.target.value)}
                        disabled={!!editingTask}
                      >
                        {!availableTaskTypes.some((item) => item.value === form.taskType) && (
                          <option value={form.taskType} disabled>{getTaskTypeLabel(form.taskType)}</option>
                        )}
                        {availableTaskTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                      </select>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="scheduled-frequency">{t("task.cron")}</Label>
                      <select
                        id="scheduled-frequency"
                        className={selectClass}
                        value={form.cron}
                        onChange={(e) => setForm({ ...form, cron: e.target.value })}
                      >
                        {cronOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                      </select>
                      {isTenant && minInterval > 0 && (
                        <p className="text-xs text-muted-foreground">最短任务间隔为 {minInterval} 秒</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 sm:col-span-2">
                      <Label htmlFor="scheduled-enabled">启用任务</Label>
                      <Switch id="scheduled-enabled" checked={form.enabled} onCheckedChange={(enabled) => setForm({ ...form, enabled })} />
                    </div>
                  </div>
                </TaskFormSection>
                <TaskFormSection title="拨测参数">
                  <TaskParamsForm taskType={form.taskType} params={params} setParams={setParams} step={1} />
                </TaskFormSection>
                {tenantCopy && (
                  tenantProbes.isError ? (
                    <div className="flex items-center gap-2">
                      <p role="alert" className="text-sm text-destructive">读取执行探针失败</p>
                      <Button type="button" variant="outline" size="sm" onClick={() => void tenantProbes.refetch()}>重试</Button>
                    </div>
                  ) : !tenantProbes.isSuccess ? (
                    <p role="status" className="text-sm text-muted-foreground">正在读取执行探针…</p>
                  ) : (
                    <div className="space-y-2">
                      <ProbeChoices
                        probes={copyProbeChoices}
                        selected={copyProbeIds}
                        onChange={setCopyProbeSelection}
                        limit={tenantOptions?.limits.maxBoundProbesPerTask}
                      />
                      {copyProbeIds.length < copyProbeSelection.length && (
                        <p className="text-sm text-muted-foreground">已略过当前不可用的探针。</p>
                      )}
                    </div>
                  )
                )}
                <TaskFormSection title="绑定维度（可选）">
                  {dimensionError ? (
                    <div className="flex items-center gap-2">
                      <p role="alert" className="text-sm text-destructive">读取绑定维度失败</p>
                      <Button type="button" variant="outline" size="sm" onClick={() => {
                        void reloadDimensions();
                        if (!isTenant) void reloadBindings();
                      }}>重试</Button>
                    </div>
                  ) : !dimensionsReady ? (
                    <p className="text-sm text-muted-foreground">正在读取绑定维度…</p>
                  ) : dimensions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">暂无可绑定维度</p>
                  ) : (
                    <div className="grid max-h-40 gap-2 overflow-y-auto sm:grid-cols-2">
                      {dimensions.map((dim: any) => (
                        <label key={dim.id} className="flex min-w-0 items-center gap-2 rounded-md border px-3 py-2 text-sm">
                          <input
                            type="checkbox"
                            className="size-4 shrink-0 accent-primary"
                            checked={selectedDimensionIds.includes(dim.id)}
                            onChange={(e) => setDimensionDraft(e.target.checked
                              ? [...selectedDimensionIds, dim.id]
                              : selectedDimensionIds.filter((id) => id !== dim.id))}
                          />
                          <span className="break-words">{dim.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </TaskFormSection>
              </>
            )}
            {step === 2 && <TaskParamsForm taskType={form.taskType} params={params} setParams={setParams} step={2} />}
            {step === 3 && <StatusPageSelect {...publication} onChange={setPublication} />}
            {validationErrors.length > 0 && (
              <ul role="alert" className="space-y-1 text-sm text-destructive">
                {validationErrors.map((error) => <li key={error}>{error}</li>)}
              </ul>
            )}
          </div>
          <TaskFormFooter
            step={step}
            onCancel={() => setFormMode(null)}
            onBack={() => { setValidationErrors([]); setStep(step === 3 ? 2 : 1); }}
            onNext={handleNextStep}
            onSubmit={handleSubmit}
            submitLabel={editingTask ? t("common.save") : "创建任务"}
            pending={saving}
            quickCreate={copying}
            disabled={(!!sourceTask && !dimensionsReady) || (tenantCopy && !tenantProbes.isSuccess)}
          />
        </DialogContent>
      </Dialog>

      <AlertDialog open={batchDeleteOpen} onOpenChange={setBatchDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>批量删除定时任务</AlertDialogTitle>
            <AlertDialogDescription>
              将删除已选择的 {selectedTasks.length} 个定时任务，相关执行记录和报警可能会受到影响。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={selectedTasks.length === 0 || batchDeleteMut.isPending}
              onClick={() =>
                batchDeleteMut.mutate(
                  selectedTasks.map((task: any) => Number(task.id)),
                )
              }
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Target Probes Modal */}
      <ProbeSelectModal
        taskId={probeModalTaskId}
        onClose={() => setProbeModalTaskId(null)}
      />

      <DimensionSelectModal
        taskId={dimensionModalTaskId}
        onClose={() => setDimensionModalTaskId(null)}
      />
    </div>
  );
}
