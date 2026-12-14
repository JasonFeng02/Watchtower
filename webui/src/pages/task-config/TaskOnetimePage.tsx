import { getTaskParams } from "@/lib/data-utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { runBatch } from "@/lib/batch";
import { queryKeys } from "@/lib/queryKeys";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  RotateCw,
  Loader2,
  Activity,
  Globe,
  Monitor,
  Copy,
  Zap,
  Network,
  Trash2,
  BookOpen,
  History,
  HardDrive,
  FileText,
  Pencil,
  Shield,
  Plus,
} from "lucide-react";
import { ProbeSelectModal } from "@/components/task/ProbeSelectModal";
import { DimensionSelectModal } from "@/components/task/DimensionSelectModal";
import { DispatchHistoryModal } from "@/components/task/DispatchHistoryModal";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Switch } from "@/components/ui/switch";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  DialogFooter,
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
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import dayjs from "dayjs";
import { apiGet, apiPost, apiPut, apiDelete, createIdempotentSubmit } from "@/lib/api";
import { bindTaskToTenantCatalog, syncTaskTenantCatalog } from "@/lib/tenantCatalog";
import { useWorkspace } from "@/lib/workspace";
import type { TenantTaskOptions } from "@/lib/tenantQuota";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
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
  taskTypeOptions,
} from "@/lib/taskType";
import { TablePagination } from "@/components/common/TablePagination";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { useDispatchResults, type DispatchRun } from "@/hooks/use-dispatch-results";
import { useWorkspaceTasks } from "@/hooks/use-workspace-tasks";
import { TenantFilter } from "@/components/TenantFilter";
import { DelegatedTaskCopyDialog } from "@/pages/tenant/CreateTaskDialog";
import {
  OneTimeStatusPageNotice,
  TaskFormFooter,
  TaskFormSection,
  TaskFormSteps,
  type TaskFormStep,
} from "@/components/task/TaskFormSteps";

const LOG_ROUTE_BY_TASK_TYPE: Record<string, string> = {
  ping: "/logs/ping",
  http: "/logs/http",
  websocket: "/logs/websocket",
  dns: "/logs/dns",
  filedownload: "/logs/filedownload",
  webspeedtest: "/logs/webspeedtest",
  cert: "/logs/cert",
  sql: "/logs/sql",
  mtr: "/logs/mtr",
};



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

export function TaskOnetimePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isTenant, canWrite, routePrefix } = useWorkspace();
  const editable = !isTenant || canWrite;

  // Filters
  const [filterEnabled, setFilterEnabled] = useState<string>("all");
  const [filterType, setFilterType] = useState<string>("all");
  const [filterDimension, setFilterDimension] = useState<string>("all");
  const [searchName, setSearchName] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([]);
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<any | null>(null);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);

  // Modals state
  const [formMode, setFormMode] = useState<"new" | "edit" | "copy" | null>(null);
  const [step, setStep] = useState<TaskFormStep>(1);
  const [sourceTaskId, setSourceTaskId] = useState<number | null>(null);
  const [delegatedCopy, setDelegatedCopy] = useState<{ tenantId: number; taskId: number } | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [probeModalTaskId, setProbeModalTaskId] = useState<number | null>(null);
  const [dimensionModalTaskId, setDimensionModalTaskId] = useState<
    number | null
  >(null);
  const [dispatchConfirmTaskId, setDispatchConfirmTaskId] = useState<
    number | null
  >(null);
  const [historyModalTaskId, setHistoryModalTaskId] = useState<number | null>(
    null,
  );

  // Form State
  const [formData, setFormData] = useState<any>({
    name: "",
    desc: "",
    taskType: "ping",
    enabled: true,
  });
  const [formParams, setFormParams] = useState<any>(defaultParams.ping);
  const [dimensionSelection, setDimensionSelection] = useState<number[] | null>(null);
  const [submitIntent, setSubmitIntent] = useState(createIdempotentSubmit);
  const dispatchIntent = useRef(createIdempotentSubmit());

  // Dispatch live results state
  const [run, setRun] = useState<DispatchRun | null>(null);

  // Data Fetching
  const {
    data: rawTasks,
    isLoading,
    refetch,
  } = useWorkspaceTasks(isTenant, tenantId);

  const dimensionsQuery = useQuery({
    queryKey: ["dimensions", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/dimensions" : "/dimensions"),
  });
  const adminTaskDimensionsQuery = useQuery({
    queryKey: ["task-dimensions"],
    queryFn: () => apiGet("/relation/task-dimension"),
    enabled: !isTenant,
  });
  const dimensions = dimensionsQuery.data;
  const adminTaskDimensions = adminTaskDimensionsQuery.data;
  const taskDimensions = useMemo(() => {
    if (!isTenant) return adminTaskDimensions;
    return (Array.isArray(dimensions) ? dimensions : []).flatMap((dim: any) =>
      (Array.isArray(dim?.taskIds) ? dim.taskIds : []).map((taskId: any) => ({
        dimensionId: dim.id,
        taskId,
      })),
    );
  }, [adminTaskDimensions, dimensions, isTenant]);
  const relationsQuery = isTenant ? dimensionsQuery : adminTaskDimensionsQuery;
  const formDimensionIds: number[] = dimensionSelection ?? (taskDimensions || [])
    .filter((relation: any) => relation.taskId === sourceTaskId)
    .map((relation: any) => relation.dimensionId);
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
  const availableTaskTypes = useMemo(() => {
    const all = taskTypeOptions(isTenant ? undefined : securityPolicies);
    if (!isTenant || !tenantOptions?.taskTypes?.length) return all;
    const allowed = new Set(tenantOptions.taskTypes.map((x) => normalizeTaskType(x)));
    return all.filter((item) => allowed.has(normalizeTaskType(item.value)));
  }, [isTenant, securityPolicies, tenantOptions]);

  const quotaFull = isTenant && !!tenantOptions && tenantOptions.usedTasks >= tenantOptions.limits.maxTasks;
  const creationDisabled = isTenant && (!tenantOptions || quotaFull);

  const dispatchTask = rawTasks?.find(task => task.id === dispatchConfirmTaskId);
  const dispatchProbeIds: number[] = dispatchTask?.probeIds ?? [];
  const results = useDispatchResults(dispatchConfirmTaskId === null ? null : run);
  const rowsByProbe = new Map(results.data?.map(row => [row.probeId, row]));

  // Filter Tasks
  const displayTasks = useMemo(() => {
    if (!rawTasks) return [];
    const dimensionTaskIds = new Set(
      (Array.isArray(taskDimensions) ? taskDimensions : [])
        .filter((rel: any) =>
          filterDimension === "all"
            ? true
            : Number(rel.dimensionId) === Number(filterDimension),
        )
        .map((rel: any) => Number(rel.taskId)),
    );
    return rawTasks
      .filter((t: any) => t.mode === "OneTime")
      .filter((t: any) => {
        if (filterEnabled !== "all") {
          const reqEnabled = filterEnabled === "true";
          if (t.enabled !== reqEnabled) return false;
        }
        if (
          filterType !== "all" &&
          normalizeTaskType(t.taskType) !== normalizeTaskType(filterType)
        ) {
          return false;
        }
        if (
          searchName &&
          !t.name.toLowerCase().includes(searchName.toLowerCase())
        )
          return false;
        if (filterDimension !== "all" && !dimensionTaskIds.has(Number(t.id))) {
          return false;
        }
        return true;
      });
  }, [
    rawTasks,
    filterEnabled,
    filterType,
    searchName,
    filterDimension,
    taskDimensions,
  ]);
  const {
    page,
    pageSize,
    total,
    totalPages,
    pagedItems: pagedTasks,
    setPage,
    setPageSize,
  } = useTablePagination(displayTasks);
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
      displayTasks.filter((task: any) => selectedTaskIdSet.has(Number(task.id))),
    [displayTasks, selectedTaskIdSet],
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
    const existingIds = new Set(displayTasks.map((task: any) => Number(task.id)));
    const next = selectedTaskIds.filter((id) => existingIds.has(id));
    if (next.length !== selectedTaskIds.length) {
      setSelectedTaskIds(next);
    }
  }, [displayTasks, selectedTaskIds]);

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

  // Mutations
  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      if (!isTenant) {
        await apiPost("/tasks", data);
        return;
      }
      const { dimensionIds = [], ...payload } = data;
      const created = await submitIntent("/tenant/tasks", payload);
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
      setFormMode(null);
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["task-dimensions"] });
      queryClient.invalidateQueries({ queryKey: ["dimensions"] });
      if (isTenant) queryClient.invalidateQueries({ queryKey: queryKeys.taskOptions.scope("tenant") });
      if (bindingError) {
        toast.warning(`任务 #${bindingError.taskId} 已创建，请重新确认维度关联。${bindingError.message}`);
        setDimensionModalTaskId(bindingError.taskId);
      } else {
        toast.success("单次任务已创建");
      }
    },
    onError: (err: any) => {
      if (isTenant) {
        queryClient.invalidateQueries({ queryKey: ["tasks"] });
        queryClient.invalidateQueries({ queryKey: queryKeys.taskOptions.scope("tenant") });
      }
      toast.error(`Failed: ${err.message}`);
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, dimensionIds, ...data }: any) => {
      if (!isTenant) {
        return apiPut(`/tasks/${id}`, {
          ...data,
          ...(dimensionIds !== undefined ? { dimensionIds } : {}),
        });
      }
      const payload: Record<string, unknown> = {};
      if (data.name !== undefined) payload.name = String(data.name).trim();
      if (data.desc !== undefined) payload.desc = String(data.desc || "").trim();
      if (data.enabled !== undefined) payload.enabled = !!data.enabled;
      if (data.params !== undefined) payload.params = data.params;
      const updated = await apiPut(`/tenant/tasks/${id}`, payload);
      if (Array.isArray(dimensionIds)) {
        await syncTaskTenantCatalog("dimensions", dimensions, dimensionIds, id);
      }
      return updated;
    },
    onSuccess: (_updated, changes) => {
      toast.success("Task updated");
      if (Array.isArray(changes.dimensionIds)) setFormMode(null);
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["task-dimensions"] });
      queryClient.invalidateQueries({ queryKey: ["dimensions"] });
      if (isTenant) {
        queryClient.invalidateQueries({ queryKey: queryKeys.taskOptions.scope("tenant") });
      }
    },
    onError: (err: any) => toast.error(`Failed: ${err.message}`),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiDelete(isTenant ? `/tenant/tasks/${id}` : `/tasks/${id}`),
    onSuccess: (_res, id) => {
      toast.success("Task deleted");
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["task-dimensions"] });
      queryClient.invalidateQueries({ queryKey: ["dimensions"] });
      if (isTenant) {
        queryClient.invalidateQueries({ queryKey: ["status-pages"] });
        queryClient.invalidateQueries({ queryKey: queryKeys.taskOptions.scope("tenant") });
      }
      setDeleteTaskTarget(null);
      setSelectedTaskIds((prev) => prev.filter((taskId) => taskId !== id));
    },
    onError: (err: any) => toast.error(`Failed: ${err.message}`),
  });

  const batchDeleteMutation = useMutation({
    mutationFn: (ids: number[]) => runBatch(ids, id => apiDelete(isTenant ? `/tenant/tasks/${id}` : `/tasks/${id}`)),
    onSuccess: ({ succeeded, failed }) => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["task-dimensions"] });
      queryClient.invalidateQueries({ queryKey: ["dimensions"] });
      if (isTenant) {
        queryClient.invalidateQueries({ queryKey: ["status-pages"] });
        queryClient.invalidateQueries({ queryKey: queryKeys.taskOptions.scope("tenant") });
      }
      setSelectedTaskIds(failed);
      setBatchDeleteOpen(failed.length > 0);
      if (failed.length) toast.error(`已删除 ${succeeded.length} 个任务，失败 ${failed.length} 个（ID ${failed.join("、")}）`);
      else toast.success(`已删除 ${succeeded.length} 个任务`);
    },
    onError: (err: any) => toast.error(`批量删除失败: ${err.message}`),
  });

  const dispatchMutation = useMutation({
    mutationFn: (data: any) =>
      isTenant
        ? dispatchIntent.current(`/tenant/tasks/${data.taskId}/dispatch`, {
            probeIds: [...(data.probeIds || [])].sort((a: number, b: number) => a - b),
          })
        : apiPost(`/tasks/onetime/dispatch`, data),
    onSuccess: (resp, request) => {
      queryClient.invalidateQueries({ queryKey: ["onetime-dispatches"] });
      if (isTenant) {
        toast.success("已提交下发");
        queryClient.invalidateQueries({ queryKey: ["tasks"] });
        setDispatchConfirmTaskId(null);
      } else {
        toast.success("已提交下发");
        setRun({ key: resp.dispatchKey, probeIds: request.probeIds });
      }
    },
    onError: (err: any) => toast.error(`下发失败: ${err.message}`),
  });

  // Handlers
  const openForm = (mode: "new" | "edit" | "copy", task?: any) => {
    if (mode === "copy" && !isTenant && Number(task.tenantId) > 0) {
      setDelegatedCopy({ tenantId: task.tenantId, taskId: task.id });
      return;
    }
    const taskType = task ? normalizeTaskType(task.taskType) : availableTaskTypes[0]?.value || "ping";
    setFormData({
      name: mode === "copy" ? `${task.name}（副本）` : task?.name || "",
      desc: task?.desc || "",
      taskType,
      enabled: task?.enabled ?? true,
    });
    setFormParams(initialTaskParams(taskType, task ? getTaskParams(task) : undefined));
    setSourceTaskId(task?.id ?? null);
    setDimensionSelection(null);
    setSubmitIntent(() => createIdempotentSubmit());
    setValidationErrors([]);
    setStep(1);
    setFormMode(mode);
  };

  const validateBasics = () => {
    const issues = validateTaskParams(formData.taskType, formParams);
    if (!formData.name.trim()) issues.push("请输入任务名称");
    if (formMode !== "edit") {
      if (quotaFull) issues.push("本租户任务名额已用完");
      if (!availableTaskTypes.some(type => type.value === formData.taskType)) {
        issues.push("请选择可用的任务类型");
      }
    }
    setValidationErrors(issues);
    if (issues.length) setStep(1);
    return issues.length === 0;
  };

  const handleNextStep = () => {
    if (step === 1 && validateBasics()) setStep(2);
    if (step === 2) setStep(3);
  };

  const handleSubmitForm = () => {
    if (!validateBasics()) return;
    const payload = {
      name: formData.name.trim(),
      desc: formData.desc.trim(),
      enabled: formData.enabled,
      params: normalizeTaskParams(formData.taskType, formParams),
      dimensionIds: formDimensionIds,
    };
    if (formMode === "edit") {
      updateMutation.mutate({ id: sourceTaskId, ...payload });
    } else {
      createMutation.mutate({ ...payload, taskType: formData.taskType, mode: "OneTime", cron: "" });
    }
  };

  const savingForm = createMutation.isPending || updateMutation.isPending;
  const closeForm = () => {
    if (!savingForm) setFormMode(null);
  };

  const handleOpenDispatchConfirm = (taskId: number) => {
    dispatchIntent.current = createIdempotentSubmit();
    setDispatchConfirmTaskId(taskId);
    setRun(null);
  };

  const handleDispatchAction = () => {
    if (!dispatchConfirmTaskId) return;
    if (!dispatchProbeIds.length) {
      toast.error("请先为该任务关联探针");
      return;
    }
    dispatchMutation.mutate({ taskId: dispatchConfirmTaskId, probeIds: dispatchProbeIds });
  };

  const handleNavigateToLogs = (taskType: string, taskId: number) => {
    const targetPath = LOG_ROUTE_BY_TASK_TYPE[normalizeTaskType(taskType)];
    if (!targetPath) {
      if (normalizeTaskType(taskType).startsWith("plugin:")) {
        toast.info("插件任务暂未开放专用日志页，可在诊断工作台或 SLO 报表查看聚合结果");
      } else {
        toast.error("Logs not supported for this task type");
      }
      return;
    }
    const end = dayjs();
    const start = end.subtract(3, "hour");
    navigate({
      to: `${routePrefix}${targetPath}` as string,
      search: {
        task_id: taskId.toString(),
        ...(tenantId ? { tenantId } : {}),
        startTime: start.format("YYYY-MM-DD HH:mm:ss"),
        endTime: end.format("YYYY-MM-DD HH:mm:ss"),
      } as Record<string, string>,
    });
  };

  // Rendering Helpers
  const getTypeBadge = (taskType: string) => {
    switch (normalizeTaskType(taskType)) {
      case "ping":
        return (
          <Badge className="flex w-fit items-center gap-1.5 border-violet-500/20 bg-violet-500/15 font-normal text-violet-700 hover:bg-violet-500/25 dark:text-violet-300">
            <Monitor className="w-3.5 h-3.5" />
            Ping
          </Badge>
        );
      case "http":
        return (
          <Badge className="flex w-fit items-center gap-1.5 border-blue-500/20 bg-blue-500/15 font-normal text-blue-700 hover:bg-blue-500/25 dark:text-blue-300">
            <Globe className="w-3.5 h-3.5" />
            HTTP
          </Badge>
        );
      case "websocket":
        return <Badge className="flex w-fit items-center gap-1.5 border-teal-500/20 bg-teal-500/15 font-normal text-teal-700 dark:text-teal-300"><Globe className="w-3.5 h-3.5" />WebSocket</Badge>;
      case "mtr":
        return (
          <Badge className="flex w-fit items-center gap-1.5 border-cyan-500/20 bg-cyan-500/15 font-normal text-cyan-700 hover:bg-cyan-500/25 dark:text-cyan-300">
            <Network className="w-3.5 h-3.5" />
            MTR
          </Badge>
        );
      case "sql":
        return (
          <Badge className="flex w-fit items-center gap-1.5 border-amber-500/20 bg-amber-500/15 font-normal text-amber-700 hover:bg-amber-500/25 dark:text-amber-300">
            <Zap className="w-3.5 h-3.5" />
            SQL
          </Badge>
        );
      case "dns":
        return (
          <Badge className="flex w-fit items-center gap-1.5 border-emerald-500/20 bg-emerald-500/15 font-normal text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300">
            <Activity className="w-3.5 h-3.5" />
            DNS
          </Badge>
        );
      case "webspeedtest":
        return (
          <Badge className="flex w-fit items-center gap-1.5 border-indigo-500/20 bg-indigo-500/15 font-normal text-indigo-700 hover:bg-indigo-500/25 dark:text-indigo-300">
            <BookOpen className="w-3.5 h-3.5" />
            webspeedtest
          </Badge>
        );
      case "filedownload":
        return (
          <Badge className="flex w-fit items-center gap-1.5 border-sky-500/20 bg-sky-500/15 font-normal text-sky-700 hover:bg-sky-500/25 dark:text-sky-300">
            <BookOpen className="w-3.5 h-3.5" />
            filedownload
          </Badge>
        );
      case "cert":
        return (
          <Badge className="flex w-fit items-center gap-1.5 border-rose-500/20 bg-rose-500/15 font-normal text-rose-700 hover:bg-rose-500/25 dark:text-rose-300">
            <Shield className="w-3.5 h-3.5" />
            cert
          </Badge>
        );
      default:
        return (
          <Badge
            variant="outline"
            className="flex w-fit items-center gap-1.5 font-normal"
          >
            {getTaskTypeLabel(taskType)}
          </Badge>
        );
    }
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div className="flex items-center gap-3">
          <h2 className="page-title">{t("task.onetimeTitle")}</h2>
          {isTenant && tenantOptions && (
            <Badge variant="outline" className="font-normal">
              已用任务 {tenantOptions.usedTasks} / {tenantOptions.limits.maxTasks}
            </Badge>
          )}
        </div>

        <div className="page-toolbar">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => refetch()}
                >
                  <RotateCw
                    className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`}
                  />
                </Button>
              </TooltipTrigger>
              <TooltipContent>刷新</TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <TenantFilter
            value={tenantId}
            onChange={(id) => {
              setTenantId(id);
              setPage(1);
              setSelectedTaskIds([]);
            }}
          />
          <Select value={filterEnabled} onValueChange={setFilterEnabled}>
            <SelectTrigger className="h-9 w-32">
              <SelectValue placeholder="全部状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              <SelectItem value="true">启用</SelectItem>
              <SelectItem value="false">禁用</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="h-9 w-32">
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

          <Select value={filterDimension} onValueChange={setFilterDimension}>
            <SelectTrigger className="h-9 w-36">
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
              value={searchName}
              onChange={(e) => setSearchName(e.target.value)}
            />
          </div>

          {editable && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="icon"
                    className="h-9 w-9"
                    disabled={creationDisabled}
                    onClick={() => openForm("new")}
                    title={t("task.newTask")}
                    aria-label={t("task.newTask")}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("task.newTask")}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}

          {editable && (
            <Button
              variant="destructive"
              size="icon"
              className="h-9 w-9"
              disabled={
                selectedTasks.length === 0 || batchDeleteMutation.isPending
              }
              onClick={() => setBatchDeleteOpen(true)}
              title="批量删除"
              aria-label="批量删除"
            >
              {batchDeleteMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Data Table */}
      <Card className="flex flex-1 flex-col overflow-hidden rounded-lg">
        <ScrollArea className="flex-1">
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
                <TableHead className="w-[80px] text-center ">ID</TableHead>
                <TableHead>任务名称</TableHead>
                <TableHead className="w-[120px] ">类型</TableHead>
                <TableHead className="w-[120px] text-center ">
                  关联探针
                </TableHead>
                <TableHead className="w-[120px] text-center ">
                  关联维度
                </TableHead>
                <TableHead className="w-[100px] text-center ">
                  立即下发
                </TableHead>
                <TableHead>拨测地址</TableHead>
                <TableHead className="w-[120px] text-center ">
                  更新时间
                </TableHead>
                <TableHead className="w-[220px] pr-6 text-right ">
                  操作
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={editable ? 10 : 9} className="text-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                  </TableCell>
                </TableRow>
              ) : displayTasks.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={editable ? 10 : 9} className="text-center py-8">
                    暂无数据
                  </TableCell>
                </TableRow>
              ) : (
                pagedTasks.map((task: any) => (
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
                    <TableCell className="text-center">
                      <Badge
                        variant="secondary"
                        className="border-none bg-muted px-1.5 py-0 font-mono text-[10px] font-normal"
                      >
                        {task.id}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium text-foreground">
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
                    <TableCell className="text-center">
                      {!editable ? (
                        <Badge
                          variant="outline"
                          className="h-7 gap-1 rounded-md bg-muted px-2 text-xs font-normal"
                        >
                          <HardDrive className="h-3.5 w-3.5" />
                          {task.probeIds?.length ?? 0}
                        </Badge>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 gap-1 rounded-md bg-muted px-2 text-xs hover:bg-muted/80"
                          onClick={() => setProbeModalTaskId(task.id)}
                        >
                          <HardDrive className="h-3.5 w-3.5" />
                          {task.probeIds?.length ?? 0}
                        </Button>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      {!editable ? (
                        <Badge
                          variant="outline"
                          className="h-7 gap-1 rounded-md bg-muted px-2 text-xs font-normal"
                        >
                          <Network className="h-3.5 w-3.5" />
                          {
                            (Array.isArray(taskDimensions)
                              ? taskDimensions
                              : []
                            ).filter((td: any) => td.taskId === task.id).length
                          }
                        </Badge>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 gap-1 rounded-md bg-muted px-2 text-xs hover:bg-muted/80"
                          onClick={() => setDimensionModalTaskId(task.id)}
                        >
                          <Network className="h-3.5 w-3.5" />
                          {
                            (Array.isArray(taskDimensions)
                              ? taskDimensions
                              : []
                            ).filter((td: any) => td.taskId === task.id).length
                          }
                        </Button>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      {editable ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          disabled={
                            isTenant &&
                            (!task.enabled || task.status === "quota_exceeded")
                          }
                          onClick={() => handleOpenDispatchConfirm(task.id)}
                        >
                          <Zap className="h-4 w-4 fill-current" />
                        </Button>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    <TableCell
                      className="max-w-[180px] truncate text-sm"
                      title={getTaskAddress(task)}
                    >
                      {getTaskAddress(task)}
                    </TableCell>
                    <TableCell className="text-center text-xs">
                      {task.updatedAt || task.createdAt
                        ? dayjs(task.updatedAt || task.createdAt).format("MM-DD HH:mm")
                        : "-"}
                    </TableCell>
                    <TableCell className="text-right pr-6">
                      <div className="flex justify-end items-center gap-1.5">
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 hover:bg-muted hover:text-foreground"
                                onClick={() =>
                                  handleNavigateToLogs(task.taskType, task.id)
                                }
                              >
                                <FileText className="w-4 h-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>日志</TooltipContent>
                          </Tooltip>

                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 hover:bg-muted hover:text-foreground"
                                onClick={() => setHistoryModalTaskId(task.id)}
                              >
                                <History className="w-4 h-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>下发记录</TooltipContent>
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
                                    <Pencil className="w-4 h-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>编辑任务</TooltipContent>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 hover:bg-primary/10 hover:text-primary"
                                    aria-label="复制任务"
                                    disabled={creationDisabled}
                                    onClick={() => openForm("copy", task)}
                                  >
                                    <Copy className="h-4 w-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>复制任务</TooltipContent>
                              </Tooltip>

                              <div className="mx-1 h-4 w-px bg-border" />

                              <Switch
                                checked={task.enabled}
                                className="scale-75 data-[state=checked]:bg-primary"
                                onCheckedChange={(val) => {
                                  updateMutation.mutate(
                                    isTenant
                                      ? { id: task.id, enabled: val }
                                      : { ...task, enabled: val },
                                  );
                                }}
                              />

                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 hover:bg-destructive/10 hover:text-destructive"
                                    onClick={() => setDeleteTaskTarget(task)}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>删除</TooltipContent>
                              </Tooltip>
                            </>
                          )}
                        </TooltipProvider>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </Card>
      <TablePagination
        className="px-4"
        page={page}
        pageSize={pageSize}
        total={total}
        totalPages={totalPages}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      {delegatedCopy && <DelegatedTaskCopyDialog {...delegatedCopy} onClose={() => setDelegatedCopy(null)} />}

      <Dialog open={formMode !== null} onOpenChange={(open) => { if (!open) closeForm(); }}>
        <DialogContent
          showCloseButton={false}
          aria-describedby={undefined}
          className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        >
          <DialogHeader className="shrink-0 gap-4 border-b p-5 sm:px-6">
            <DialogTitle>
              {formMode === "edit" ? "编辑单次任务" : formMode === "copy" ? "复制单次任务" : "创建单次任务"}
            </DialogTitle>
            <TaskFormSteps step={step} />
          </DialogHeader>
          <div key={step} className="min-h-0 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
            {step === 1 && (
              <>
                <TaskFormSection title="任务信息">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <Label htmlFor="onetime-task-name">任务名称</Label>
                      <Input
                        id="onetime-task-name"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="onetime-task-type">任务类型</Label>
                      <select
                        id="onetime-task-type"
                        className="h-9 w-full appearance-none rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
                        value={formData.taskType}
                        disabled={formMode === "edit"}
                        onChange={(e) => {
                          setFormData({ ...formData, taskType: e.target.value });
                          setFormParams(initialTaskParams(e.target.value));
                          setValidationErrors([]);
                        }}
                      >
                        {!availableTaskTypes.some(type => type.value === formData.taskType) && (
                          <option disabled value={formData.taskType}>{getTaskTypeLabel(formData.taskType)}</option>
                        )}
                        {availableTaskTypes.map((item) => (
                          <option key={item.value} value={item.value}>{item.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="grid gap-2 sm:col-span-2">
                      <Label htmlFor="onetime-task-desc">描述（可选）</Label>
                      <Textarea
                        id="onetime-task-desc"
                        value={formData.desc}
                        onChange={(e) => setFormData({ ...formData, desc: e.target.value })}
                        rows={2}
                      />
                    </div>
                    <div className="flex items-center gap-3 sm:col-span-2">
                      <Label htmlFor="onetime-task-enabled">启用任务</Label>
                      <Switch
                        id="onetime-task-enabled"
                        checked={formData.enabled}
                        onCheckedChange={(enabled) => setFormData({ ...formData, enabled })}
                      />
                    </div>
                  </div>
                </TaskFormSection>

                <TaskFormSection title="拨测参数">
                  <TaskParamsForm taskType={formData.taskType} params={formParams} setParams={setFormParams} step={1} />
                </TaskFormSection>
                <TaskFormSection title="绑定维度（可选）">
                  {dimensionsQuery.isLoading || (sourceTaskId && relationsQuery.isLoading) ? (
                    <p className="text-sm text-muted-foreground">正在加载维度…</p>
                  ) : dimensionsQuery.isError || (sourceTaskId && relationsQuery.isError) ? (
                    <div className="flex items-center gap-2">
                      <p role="alert" className="text-sm text-destructive">读取绑定维度失败</p>
                      <Button type="button" variant="link" size="sm" onClick={() => {
                        if (dimensionsQuery.isError) void dimensionsQuery.refetch();
                        if (!isTenant && relationsQuery.isError) void relationsQuery.refetch();
                      }}>重试</Button>
                    </div>
                  ) : dimensions?.length ? (
                    <div className="grid max-h-40 gap-2 overflow-y-auto sm:grid-cols-2">
                      {dimensions.map((dim: any) => (
                        <label key={dim.id} className="flex min-w-0 items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted/60">
                          <input
                            type="checkbox"
                            checked={formDimensionIds.includes(dim.id)}
                            className="size-4 shrink-0 accent-primary"
                            onChange={(e) => setDimensionSelection(e.target.checked
                              ? [...formDimensionIds, dim.id]
                              : formDimensionIds.filter((id) => id !== dim.id))}
                          />
                          <span className="break-words">{dim.name}</span>
                        </label>
                      ))}
                    </div>
                  ) : <p className="text-sm text-muted-foreground">暂无可绑定维度</p>}
                </TaskFormSection>
              </>
            )}
            {step === 2 && <TaskParamsForm taskType={formData.taskType} params={formParams} setParams={setFormParams} step={2} />}
            {step === 3 && <OneTimeStatusPageNotice />}
            {validationErrors.length > 0 && (
              <ul role="alert" className="space-y-1 text-sm text-destructive">
                {validationErrors.map((error) => <li key={error}>{error}</li>)}
              </ul>
            )}
          </div>
          <TaskFormFooter
            step={step}
            onBack={() => setStep(step === 3 ? 2 : 1)}
            onNext={handleNextStep}
            onCancel={closeForm}
            onSubmit={handleSubmitForm}
            submitLabel={formMode === "edit" ? "保存" : "创建任务"}
            pending={savingForm}
            quickCreate={formMode === "copy"}
            disabled={!!sourceTaskId && !relationsQuery.isSuccess}
          />
        </DialogContent>
      </Dialog>

      {/* Advanced Dispatch Modal with Live Results */}

      {/* Dispatch Confirm Modal */}
      <Dialog
        open={dispatchConfirmTaskId !== null}
        onOpenChange={(open) => !open && !dispatchMutation.isPending && setDispatchConfirmTaskId(null)}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>立即下发拨测</DialogTitle>
          </DialogHeader>

          <div className="py-4">
            {!run ? (
              <div className="text-center py-8 space-y-4">
                <Zap className="h-12 w-12 mx-auto text-primary fill-current" />
                <p>确认要立即对已关联的探针下发拨测任务吗？</p>
                <div className="text-sm">
                  任务将下发至{" "}
                  {dispatchProbeIds.length}{" "}
                  个探针。
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex justify-between items-center text-sm">
                  <span className="font-mono">下发标识 {run.key}</span>
                  <span>已结束 {results.data?.filter(row => row.status === "finished" || row.status === "failed").length ?? 0} / {run.probeIds.length}</span>
                </div>
                {results.isError && <p role="alert">读取结果失败。{results.error.message}</p>}
                {results.timedOut && <p role="status">已等待 5 分钟，可手动刷新查看迟到的结果。</p>}
                <ScrollArea className="h-[300px] border rounded-md">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>探针</TableHead>
                        <TableHead>状态</TableHead>
                        <TableHead>耗时</TableHead>
                        <TableHead>信息</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {run.probeIds.map(probeId => {
                        const row = rowsByProbe.get(probeId);
                        const raw = row?.raw;
                        const finished = row?.status === "finished";
                        const failed = row?.status === "failed";
                        const latency = raw?.durationMs ?? raw?.responseTime ?? raw?.icmpTime ?? raw?.queryTime ?? raw?.dnsTime;
                        return (
                          <TableRow key={probeId}>
                            <TableCell>{row?.probeName || `探针 #${probeId}`}</TableCell>
                            <TableCell>
                              {failed || finished && !row.success ? (
                                <Badge variant="destructive">{failed ? "下发失败" : "失败"}</Badge>
                              ) : finished ? (
                                <Badge className="bg-emerald-500/15 text-emerald-600">成功</Badge>
                              ) : (
                                <span>{results.timedOut ? "尚未回传" : "等待结果"}</span>
                              )}
                            </TableCell>
                            <TableCell className="font-mono text-sm">
                              {typeof latency === "number" ? `${latency.toFixed(1)} ms` : "-"}
                            </TableCell>
                            <TableCell className="text-sm max-w-[200px] truncate">
                              {raw?.errMsg || raw?.responseMessage || raw?.subprotocol || raw?.resultCode || "-"}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </ScrollArea>
              </div>
            )}
          </div>

          <DialogFooter>
            {(results.timedOut || results.isError) && (
              <Button variant="outline" disabled={results.isFetching} onClick={() => results.refetch()}>刷新结果</Button>
            )}
            <Button
              variant="outline"
              disabled={dispatchMutation.isPending}
              onClick={() => setDispatchConfirmTaskId(null)}
            >
              {run ? "关闭" : "取消"}
            </Button>
            {!run && (
              <Button
                onClick={handleDispatchAction}
                disabled={dispatchMutation.isPending}
              >
                确认下发
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteTaskTarget)}
        onOpenChange={(open) => !open && setDeleteTaskTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除单次任务</AlertDialogTitle>
            <AlertDialogDescription>
              确认删除单次任务「
              <span className="text-foreground">
                {deleteTaskTarget?.name}
              </span>
              」？相关执行记录和报警可能会受到影响。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() =>
                deleteTaskTarget &&
                deleteMutation.mutate(Number(deleteTaskTarget.id))
              }
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={batchDeleteOpen} onOpenChange={setBatchDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>批量删除单次任务</AlertDialogTitle>
            <AlertDialogDescription>
              将删除已选择的 {selectedTasks.length} 个单次任务，相关执行记录和报警可能会受到影响。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={
                selectedTasks.length === 0 || batchDeleteMutation.isPending
              }
              onClick={() =>
                batchDeleteMutation.mutate(
                  selectedTasks.map((task: any) => Number(task.id)),
                )
              }
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Probe Select Modal */}
      <ProbeSelectModal
        taskId={probeModalTaskId}
        onClose={() => setProbeModalTaskId(null)}
      />

      <DimensionSelectModal
        taskId={dimensionModalTaskId}
        onClose={() => setDimensionModalTaskId(null)}
      />

      <DispatchHistoryModal
        taskId={historyModalTaskId}
        onClose={() => setHistoryModalTaskId(null)}
      />
    </div>
  );
}
