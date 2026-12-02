import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  RotateCw,
  Loader2,
  Activity,
  Globe,
  Monitor,
  Bug,
  Zap,
  Network,
  Eye,
  Link,
  Edit,
  Trash2,
  BookOpen,
  Send,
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
import { ProbeChoices, type TenantProbe } from "@/components/task/ProbeChoices";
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
import { bindTaskToTenantCatalog } from "@/lib/tenantCatalog";
import { useWorkspace } from "@/lib/workspace";
import type { TenantTaskOptions } from "@/lib/tenantQuota";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
import {
  defaultParams,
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

function getTaskParams(task: any): Record<string, any> {
  const raw = task?.params;
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (typeof raw === "object") return raw;
  return {};
}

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

function defaultParamsForTaskType(taskType: string) {
  return { ...(defaultParams[taskType] || {}) };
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
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([]);
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<any | null>(null);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);

  // Modals state
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [editTaskId, setEditTaskId] = useState<number | null>(null);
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
  const [formDimensionIds, setFormDimensionIds] = useState<number[]>([]);
  const [dispatchProbeIds, setDispatchProbeIds] = useState<number[]>([]);
  const [submitIntent] = useState(createIdempotentSubmit);
  const [dispatchIntent] = useState(createIdempotentSubmit);

  // Probe Selection State
  const [selectedProbes, setSelectedProbes] = useState<number[]>([]);
  const [probeSearch, setProbeSearch] = useState("");

  // Dispatch live results state
  const [dispatchKey, setDispatchKey] = useState<string | null>(null);

  // Data Fetching
  const {
    data: rawTasks,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["tasks", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/tasks" : "/tasks"),
  });

  const { data: probes } = useQuery({
    queryKey: ["probes", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/probes" : "/prober"),
  });
  const { data: dimensions = [] } = useQuery({
    queryKey: ["dimensions", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/dimensions" : "/dimensions"),
  });
  const { data: adminTaskDimensions = [] } = useQuery({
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
  const { data: securityPolicies } = useQuery({
    queryKey: ["security-policies"],
    queryFn: () => apiGet("/security/policies"),
    enabled: !isTenant,
    staleTime: 60_000,
  });
  const { data: tenantOptions } = useQuery({
    queryKey: ["tenant", "task-options"],
    queryFn: () => apiGet<TenantTaskOptions>("/tenant/task-options"),
    enabled: isTenant,
  });
  const availableTaskTypes = useMemo(() => {
    const all = taskTypeOptions(isTenant ? undefined : securityPolicies);
    if (!isTenant || !tenantOptions?.taskTypes?.length) return all;
    const allowed = new Set(tenantOptions.taskTypes.map((x) => normalizeTaskType(x)));
    return all.filter((item) => allowed.has(normalizeTaskType(item.value)));
  }, [isTenant, securityPolicies, tenantOptions]);

  const { data: liveResults } = useQuery({
    queryKey: ["onetime-results", dispatchKey],
    queryFn: () => apiGet(`/tasks/onetime/results/${dispatchKey}`),
    enabled: !isTenant && !!dispatchKey,
    refetchInterval: (query) => {
      const data = query.state.data as any[];
      if (
        data &&
        Array.isArray(data) &&
        dispatchConfirmTaskId &&
        data.length >=
          (probes?.filter((p: any) =>
            p.taskIds?.includes(dispatchConfirmTaskId),
          )?.length || 0)
      ) {
        return false;
      }
      return 2000;
    },
  });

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
      if (!isTenant) return apiPost("/tasks", data);
      const { dimensionIds = [], ...payload } = data;
      const created = await submitIntent("/tenant/tasks", payload);
      const taskId = Number(created?.id);
      if (taskId > 0) {
        await bindTaskToTenantCatalog("dimensions", dimensions, dimensionIds, taskId);
      }
      return created;
    },
    onSuccess: () => {
      toast.success(isTenant ? "单次任务已创建" : "Task created");
      setIsNewModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["task-dimensions"] });
      queryClient.invalidateQueries({ queryKey: ["dimensions"] });
      if (isTenant) queryClient.invalidateQueries({ queryKey: ["tenant", "task-options"] });
    },
    onError: (err: any) => {
      if (isTenant) {
        queryClient.invalidateQueries({ queryKey: ["tasks"] });
        queryClient.invalidateQueries({ queryKey: ["tenant", "task-options"] });
      }
      toast.error(`Failed: ${err.message}`);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: any) => apiPut(`/tasks/${data.id}`, data),
    onSuccess: () => {
      toast.success("Task updated");
      setEditTaskId(null);
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["task-dimensions"] });
      queryClient.invalidateQueries({ queryKey: ["dimensions"] });
    },
    onError: (err: any) => toast.error(`Failed: ${err.message}`),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiDelete(`/tasks/${id}`),
    onSuccess: (_res, id) => {
      toast.success("Task deleted");
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["task-dimensions"] });
      queryClient.invalidateQueries({ queryKey: ["dimensions"] });
      setDeleteTaskTarget(null);
      setSelectedTaskIds((prev) => prev.filter((taskId) => taskId !== id));
    },
    onError: (err: any) => toast.error(`Failed: ${err.message}`),
  });

  const batchDeleteMutation = useMutation({
    mutationFn: (ids: number[]) =>
      Promise.all(ids.map((id) => apiDelete(`/tasks/${id}`))),
    onSuccess: (_res, ids) => {
      toast.success(`已删除 ${ids.length} 个任务`);
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["task-dimensions"] });
      queryClient.invalidateQueries({ queryKey: ["dimensions"] });
      setBatchDeleteOpen(false);
      setSelectedTaskIds((prev) => prev.filter((id) => !ids.includes(id)));
    },
    onError: (err: any) => toast.error(`批量删除失败: ${err.message}`),
  });

  const { data: probeTasks = [] } = useQuery({
    queryKey: ["probe-tasks"],
    queryFn: () => apiGet("/relation/prober-task"),
    enabled: !isTenant,
  });

  const dispatchMutation = useMutation({
    mutationFn: (data: any) =>
      isTenant
        ? dispatchIntent(`/tenant/tasks/${data.taskId}/dispatch`, {
            probeIds: [...(data.probeIds || [])].sort((a: number, b: number) => a - b),
          })
        : apiPost(`/tasks/onetime/dispatch`, data),
    onSuccess: (resp: any) => {
      toast.success(isTenant ? "已提交下发" : "任务已下发");
      if (isTenant) {
        queryClient.invalidateQueries({ queryKey: ["tasks"] });
      } else {
        setDispatchKey(resp?.dispatchKey || null);
      }
      setDispatchConfirmTaskId(null);
    },
    onError: (err: any) => toast.error(`下发失败: ${err.message}`),
  });

  // Handlers
  const handleOpenNew = () => {
    const tt = availableTaskTypes[0]?.value || "ping";
    setFormData({ name: "", desc: "", taskType: tt, enabled: true });
    setFormParams(defaultParamsForTaskType(tt));
    setFormDimensionIds([]);
    setStep(1);
    setValidationErrors([]);
    setIsNewModalOpen(true);
  };

  const handleOpenEdit = (taskId: number) => {
    const task = rawTasks?.find((t: any) => t.id === taskId);
    if (!task) return;
    const taskType = normalizeTaskType(task?.taskType);
    setFormData({
      name: task.name,
      desc: task.desc,
      taskType,
      enabled: task.enabled,
    });
    const existingParams =
      typeof task.params === "string"
        ? JSON.parse(task.params || "{}")
        : task.params || {};
    setFormParams({ ...defaultParamsForTaskType(taskType), ...existingParams });
    const dimIds = (Array.isArray(taskDimensions) ? taskDimensions : [])
      .filter((rel: any) => rel.taskId === taskId)
      .map((rel: any) => Number(rel.dimensionId))
      .filter((id: number) => Number.isFinite(id));
    setFormDimensionIds(dimIds);
    setStep(1);
    setValidationErrors([]);
    setIsNewModalOpen(true); // Wait, edit uses editTaskId !== null to open dialog but to be safe we'll use same state or just setEditTaskId
    setEditTaskId(taskId);
  };

  const tenantProbeList: TenantProbe[] = Array.isArray(probes) ? probes : [];

  const handleNextStep = () => {
    const errs: string[] = [];
    if (!formData.name) errs.push("请输入任务名称");
    if (
      isTenant &&
      tenantOptions &&
      tenantOptions.usedTasks >= tenantOptions.limits.maxTasks
    ) {
      errs.push("本租户任务名额已用完");
    }

    const paramErrs = validateTaskParams(formData.taskType, formParams);
    errs.push(...paramErrs);

    if (errs.length > 0) {
      setValidationErrors(errs);
      return;
    }
    setStep(2);
  };

  const handlePrevStep = () => setStep(1);

  const handleSubmitForm = () => {
    const errs = validateTaskParams(formData.taskType, formParams);
    if (errs.length > 0) {
      setValidationErrors(errs);
      return;
    }

    if (isTenant) {
      createMutation.mutate({
        name: String(formData.name || "").trim(),
        desc: String(formData.desc || "").trim(),
        taskType: formData.taskType,
        mode: "OneTime",
        cron: "",
        enabled: formData.enabled,
        params: normalizeTaskParams(formData.taskType, formParams),
        dimensionIds: formDimensionIds,
      });
      return;
    }

    const payload = {
      ...formData,
      mode: "OneTime",
      params: normalizeTaskParams(formData.taskType, formParams),
      dimensionIds: formDimensionIds,
    };
    if (editTaskId) {
      updateMutation.mutate({ id: editTaskId, ...payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  // bindMutation and handleOpenProbeSelect removed - now using ProbeSelectModal shared component

  const handleOpenDispatchConfirm = (taskId: number) => {
    const targetTask = rawTasks?.find((t: any) => t.id === taskId);
    setDispatchProbeIds(Array.isArray(targetTask?.probeIds) ? targetTask.probeIds : []);
    setDispatchConfirmTaskId(taskId);
    setDispatchKey(null);
  };

  const handleDispatchAction = () => {
    if (!dispatchConfirmTaskId) return;
    if (isTenant) {
      const targetTask = rawTasks?.find((t: any) => t.id === dispatchConfirmTaskId);
      const avail = tenantProbeList.filter(
        (p) =>
          normalizeTaskType(targetTask?.taskType) !== "websocket" ||
          p.capabilities?.includes("websocket"),
      );
      const ids = dispatchProbeIds.filter((id) =>
        avail.some((p) => p.id === id && p.available !== false),
      );
      if (!ids.length) {
        toast.error("请选择至少一个可用探针");
        return;
      }
      dispatchMutation.mutate({
        taskId: dispatchConfirmTaskId,
        probeIds: ids,
      });
      return;
    }
    // For dispatch, we need to send the targeted probes. Let's send all probes bound to this task.
    const targetProbes =
      probes
        ?.filter((p: any) => p.taskIds?.includes(dispatchConfirmTaskId))
        .map((p: any) => p.id) || [];
    if (targetProbes.length === 0) {
      toast.error("No probes bound to this task");
      return;
    }
    dispatchMutation.mutate({
      taskId: dispatchConfirmTaskId,
      probeIds: targetProbes,
    });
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
    if (isTenant) {
      navigate({ to: `${routePrefix}${targetPath}` as any });
      return;
    }
    const end = dayjs();
    const start = end.subtract(3, "hour");
    navigate({
      to: targetPath as string,
      search: {
        task_id: taskId.toString(),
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

        <div className="flex items-center space-x-3">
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
                    disabled={
                      isTenant &&
                      (!tenantOptions ||
                        tenantOptions.usedTasks >= tenantOptions.limits.maxTasks)
                    }
                    onClick={handleOpenNew}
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

          {!isTenant && (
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
                {!isTenant && (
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
                  {isTenant ? "创建时间" : "更新时间"}
                </TableHead>
                <TableHead className="w-[220px] pr-6 text-right ">
                  操作
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={isTenant ? 9 : 10} className="text-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                  </TableCell>
                </TableRow>
              ) : displayTasks.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={isTenant ? 9 : 10} className="text-center py-8">
                    暂无数据
                  </TableCell>
                </TableRow>
              ) : (
                pagedTasks.map((task: any) => (
                  <TableRow key={task.id}>
                    {!isTenant && (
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
                          {isTenant
                            ? Array.isArray(task.probeIds)
                              ? task.probeIds.length
                              : 0
                            : probes?.filter((p: any) =>
                                p.taskIds?.includes(task.id),
                              ).length || 0}
                        </Badge>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 gap-1 rounded-md bg-muted px-2 text-xs hover:bg-muted/80"
                          onClick={() => setProbeModalTaskId(task.id)}
                        >
                          <HardDrive className="h-3.5 w-3.5" />
                          {isTenant
                            ? Array.isArray(task.probeIds)
                              ? task.probeIds.length
                              : 0
                            : probes?.filter((p: any) =>
                                p.taskIds?.includes(task.id),
                              ).length || 0}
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
                            (!task.enabled ||
                              task.status === "quota_exceeded" ||
                              !tenantProbeList.length ||
                              !tenantOptions)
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
                          {isTenant && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 hover:bg-muted hover:text-foreground"
                                  onClick={() =>
                                    navigate({
                                      to: `${routePrefix}/task-detail` as any,
                                      search: { id: task.id } as any,
                                    })
                                  }
                                >
                                  <Eye className="w-4 h-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>运行详情</TooltipContent>
                            </Tooltip>
                          )}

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
                                {isTenant ? <FileText className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>{isTenant ? "执行日志" : "查看详情"}</TooltipContent>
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

                          {!isTenant && (
                            <>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 hover:bg-primary/10 hover:text-primary"
                                    onClick={() => handleOpenEdit(task.id)}
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>编辑任务</TooltipContent>
                              </Tooltip>

                              <div className="mx-1 h-4 w-px bg-border" />

                              <Switch
                                checked={task.enabled}
                                className="scale-75 data-[state=checked]:bg-primary"
                                onCheckedChange={(val) => {
                                  updateMutation.mutate({ ...task, enabled: val });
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

      {/* Editor Modal (New/Edit) */}
      <Dialog
        open={isNewModalOpen || editTaskId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setIsNewModalOpen(false);
            setEditTaskId(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>
              {editTaskId ? "编辑" : "创建"}单次任务 - 步骤 {step}/2
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* Step Indicator */}
            <div className="flex items-center justify-center space-x-4 mb-4">
              <div
                className={`flex items-center space-x-2 ${step >= 1 ? "text-primary" : "text-muted-foreground"}`}
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center border-2 ${step >= 1 ? "border-primary bg-primary/10" : "border-muted bg-muted"}`}
                >
                  1
                </div>
                <span className="text-sm font-medium">基础配置</span>
              </div>
              <div className="w-12 h-px bg-border" />
              <div
                className={`flex items-center space-x-2 ${step >= 2 ? "text-primary" : "text-muted-foreground"}`}
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center border-2 ${step >= 2 ? "border-primary bg-primary/10" : "border-muted bg-muted"}`}
                >
                  2
                </div>
                <span className="text-sm font-medium">SLA阈值配置</span>
              </div>
            </div>

            {step === 1 && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>任务名称</Label>
                    <Input
                      value={formData.name}
                      onChange={(e) =>
                        setFormData({ ...formData, name: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>任务类型</Label>
                    <Select
                      value={formData.taskType}
                      onValueChange={(v) => {
                        setFormData({ ...formData, taskType: v });
                        setFormParams(defaultParamsForTaskType(v));
                        setStep(1);
                      }}
                      disabled={!!editTaskId}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {availableTaskTypes.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2 flex items-center gap-2">
                  <Checkbox
                    id="enabled"
                    checked={formData.enabled}
                    onCheckedChange={(v) =>
                      setFormData({ ...formData, enabled: !!v })
                    }
                  />
                  <Label htmlFor="enabled" className="text-sm font-normal">
                    启用此任务
                  </Label>
                </div>

                <div className="space-y-2">
                  <Label>描述</Label>
                  <Textarea
                    value={formData.desc}
                    onChange={(e) =>
                      setFormData({ ...formData, desc: e.target.value })
                    }
                    rows={2}
                  />
                </div>

                <div className="space-y-2">
                  <Label>绑定维度（可不绑定）</Label>
                  <div className="rounded-md border p-2 space-y-1 max-h-40 overflow-y-auto">
                    {(Array.isArray(dimensions) ? dimensions : []).length ===
                    0 ? (
                      <div className="px-2 py-4 text-sm">暂无可绑定维度</div>
                    ) : (
                      (Array.isArray(dimensions) ? dimensions : []).map(
                        (dim: any) => (
                          <label
                            key={dim.id}
                            className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted/60"
                          >
                            <Checkbox
                              checked={formDimensionIds.includes(dim.id)}
                              onCheckedChange={(checked) => {
                                setFormDimensionIds((prev) =>
                                  checked
                                    ? Array.from(new Set([...prev, dim.id]))
                                    : prev.filter((id) => id !== dim.id),
                                );
                              }}
                            />
                            <span className="text-sm">{dim.name}</span>
                          </label>
                        ),
                      )
                    )}
                  </div>
                </div>

                <div className="border rounded-md p-4 bg-muted/20 mt-2">
                  <h4 className="text-sm mb-4 flex items-center text-foreground">
                    <span className="bg-primary/10 text-primary p-1 rounded-md mr-2">
                      ⚙️
                    </span>
                    拨测探针网络执行参数
                  </h4>
                  <TaskParamsForm
                    taskType={formData.taskType}
                    params={formParams}
                    setParams={setFormParams}
                    step={1}
                  />
                </div>
              </>
            )}

            {step === 2 && (
              <div className="border rounded-md p-4 bg-muted/20 mt-2">
                <h4 className="text-sm mb-4 flex items-center text-foreground">
                  <span className="bg-primary/10 text-primary p-1 rounded-md mr-2">
                    📊
                  </span>
                  告警等级 SLA 阈值参数
                </h4>
                <div className="text-xs mb-4">
                  单次任务也可以设置SLA作为基础判断依据。
                </div>
                <TaskParamsForm
                  taskType={formData.taskType}
                  params={formParams}
                  setParams={setFormParams}
                  step={2}
                />
              </div>
            )}
          </div>
          <DialogFooter className="mt-4 flex sm:justify-between w-full">
            <Button
              variant="outline"
              onClick={() => {
                setIsNewModalOpen(false);
                setEditTaskId(null);
                setStep(1);
              }}
            >
              取消
            </Button>
            <div className="flex gap-2">
              {step === 2 && (
                <Button variant="outline" onClick={handlePrevStep}>
                  上一步
                </Button>
              )}
              {step === 1 && <Button onClick={handleNextStep}>下一步</Button>}
              {step === 2 && (
                <Button
                  onClick={handleSubmitForm}
                  disabled={
                    createMutation.isPending || updateMutation.isPending
                  }
                >
                  {(createMutation.isPending || updateMutation.isPending) && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  保存
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Advanced Dispatch Modal with Live Results */}

      {/* Dispatch Confirm Modal */}
      <Dialog
        open={dispatchConfirmTaskId !== null}
        onOpenChange={(open) => !open && setDispatchConfirmTaskId(null)}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>立即下发拨测</DialogTitle>
          </DialogHeader>

          <div className="py-4">
            {isTenant && dispatchConfirmTaskId !== null ? (
              (() => {
                const targetTask = rawTasks?.find((t: any) => t.id === dispatchConfirmTaskId);
                const avail = tenantProbeList.filter(
                  (p) =>
                    normalizeTaskType(targetTask?.taskType) !== "websocket" ||
                    p.capabilities?.includes("websocket"),
                );
                const ids = dispatchProbeIds.filter((id) =>
                  avail.some((p) => p.id === id && p.available !== false),
                );
                const limit = tenantOptions?.limits.maxBoundProbesPerTask;
                return (
                  <div className="space-y-4">
                    <ProbeChoices
                      probes={avail}
                      selected={ids}
                      limit={limit}
                      onChange={setDispatchProbeIds}
                    />
                    {limit !== undefined && ids.length > limit && (
                      <p className="text-sm text-destructive">
                        请将本次下发的探针减少至 {limit} 个以内。
                      </p>
                    )}
                  </div>
                );
              })()
            ) : !dispatchKey ? (
              <div className="text-center py-8 space-y-4">
                <Zap className="h-12 w-12 mx-auto text-primary fill-current" />
                <p>确认要立即对已关联的探针下发拨测任务吗？</p>
                <div className="text-sm">
                  任务将下发至{" "}
                  {probes?.filter((p: any) =>
                    p.taskIds?.includes(dispatchConfirmTaskId),
                  )?.length || 0}{" "}
                  个在线探针。
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex justify-between items-center text-sm">
                  <span className="font-mono">Dispatch Key: {dispatchKey}</span>
                  {liveResults &&
                    Array.isArray(liveResults) &&
                    liveResults.length > 0 && (
                      <span>收到 {liveResults.length} 个结果</span>
                    )}
                </div>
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
                      {probes
                        ?.filter((p: any) =>
                          p.taskIds?.includes(dispatchConfirmTaskId),
                        )
                        .map((probe: any) => {
                          const result = Array.isArray(liveResults)
                            ? liveResults.find(
                                (r: any) => r.probeId === probe.id,
                              )
                            : null;
                          return (
                            <TableRow key={probe.id}>
                              <TableCell>{probe.name}</TableCell>
                              <TableCell>
                                {!result ? (
                                  <span className="flex items-center gap-2 text-xs">
                                    <Loader2 className="h-3 w-3 animate-spin" />{" "}
                                    执行中
                                  </span>
                                ) : result.resultCode === 2400 ? (
                                  <Badge className="bg-emerald-500/15 text-emerald-600">
                                    成功
                                  </Badge>
                                ) : (
                                  <Badge variant="destructive">失败</Badge>
                                )}
                              </TableCell>
                              <TableCell className="font-mono text-sm">
                                {result
                                  ? `${Number(result.responseTime || 0).toFixed(1)}ms`
                                  : "-"}
                              </TableCell>
                              <TableCell className="text-sm max-w-[200px] truncate">
                                {result?.errMsg || result?.responseMessage || result?.subprotocol || (result ? "OK" : "-")}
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
            <Button
              variant="outline"
              onClick={() => setDispatchConfirmTaskId(null)}
            >
              {dispatchKey ? "关闭" : "取消"}
            </Button>
            {!dispatchKey && (
              <Button
                onClick={handleDispatchAction}
                disabled={
                  dispatchMutation.isPending ||
                  (isTenant &&
                    (dispatchProbeIds.length === 0 ||
                      (tenantOptions !== undefined &&
                        dispatchProbeIds.length >
                          tenantOptions.limits.maxBoundProbesPerTask)))
                }
              >
                确认下发
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Validation AlertDialog */}
      <AlertDialog
        open={validationErrors.length > 0}
        onOpenChange={(open) => !open && setValidationErrors([])}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive flex items-center gap-2">
              ⚠️ 表单校验失败
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p className="text-sm">以下字段未通过验证，请修正后重试：</p>
                <ul className="list-disc pl-5 space-y-1">
                  {validationErrors.map((err, i) => (
                    <li
                      key={i}
                      className="text-sm text-destructive font-medium"
                    >
                      {err}
                    </li>
                  ))}
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setValidationErrors([])}>
              知道了
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
