import { StatusPageSelect } from "@/components/task/StatusPageSelect";
import { useEffect, useMemo, useState } from "react";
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
import { bindTaskToTenantCatalog } from "@/lib/tenantCatalog";
import { useWorkspace } from "@/lib/workspace";
import type { TenantTaskOptions } from "@/lib/tenantQuota";
import { ProbeChoices, type TenantProbe } from "@/components/task/ProbeChoices";
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  RotateCw,
  Play,
  Square,
  Loader2,
  Network,
  Eye,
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
  Send,
} from "lucide-react";
import dayjs from "dayjs";
import { toast } from "sonner";
import { ProbeSelectModal } from "@/components/task/ProbeSelectModal";
import { DimensionSelectModal } from "@/components/task/DimensionSelectModal";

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
  const [dialogOpen, setDialogOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [editingTask, setEditingTask] = useState<any>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [probeModalTaskId, setProbeModalTaskId] = useState<number | null>(null);
  const [dimensionModalTaskId, setDimensionModalTaskId] = useState<
    number | null
  >(null);
  const [dispatchTarget, setDispatchTarget] = useState<any | null>(null);
  const [dispatchProbeIds, setDispatchProbeIds] = useState<number[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [dimensionFilter, setDimensionFilter] = useState("all");
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([]);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);
  const [selectedDimensionIds, setSelectedDimensionIds] = useState<number[]>(
    [],
  );
  const [submitIntent] = useState(createIdempotentSubmit);
  const [dispatchIntent] = useState(createIdempotentSubmit);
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

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ["tasks", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/tasks" : "/tasks"),
  });

  const { data: probeTasks = [] } = useQuery({
    queryKey: ["probe-tasks"],
    queryFn: () => apiGet("/relation/prober-task"),
    enabled: !isTenant,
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
  const { data: tenantProbes = [] } = useQuery({
    queryKey: ["probes", "tenant"],
    queryFn: () => apiGet<TenantProbe[]>("/tenant/probes"),
    enabled: isTenant,
  });
  const { data: tenantOptions } = useQuery({
    queryKey: ["tenant", "task-options"],
    queryFn: () => apiGet<TenantTaskOptions>("/tenant/task-options"),
    enabled: isTenant,
  });
  const { data: tenantStatusPages = [] } = useQuery({
    queryKey: ["status-pages", "tenant"],
    queryFn: () => apiGet<any[]>("/tenant/status-pages"),
    enabled: isTenant,
  });
  const minInterval = tenantOptions?.limits?.minTaskIntervalSeconds || 0;
  const cronOptions = useMemo(() => {
    if (!isTenant || minInterval <= 0) return CRON_PRESETS;
    const filtered = CRON_PRESETS.filter((item) => item.seconds >= minInterval);
    if (!filtered.some((item) => item.seconds === minInterval)) {
      filtered.push({
        value: `@every ${minInterval}s`,
        label: `每${minInterval}秒`,
        seconds: minInterval,
      });
      filtered.sort((a, b) => a.seconds - b.seconds);
    }
    return filtered;
  }, [isTenant, minInterval]);
  const availableTaskTypes = useMemo(() => {
    const all = taskTypeOptions(isTenant ? undefined : securityPolicies);
    if (!isTenant || !tenantOptions?.taskTypes?.length) return all;
    const allowed = new Set(tenantOptions.taskTypes.map((x) => normalizeTaskType(x)));
    return all.filter((item) => allowed.has(normalizeTaskType(item.value)));
  }, [isTenant, securityPolicies, tenantOptions]);

  const createMut = useMutation({
    mutationFn: async (data: any) => {
      if (!isTenant) return apiPost("/tasks", data);
      const { dimensionIds = [], statusPageIds = [], ...payload } = data;
      const created = await submitIntent("/tenant/tasks", payload);
      const taskId = Number(created?.id);
      if (taskId > 0) {
        await bindTaskToTenantCatalog("dimensions", dimensions, dimensionIds, taskId);
        await bindTaskToTenantCatalog("status-pages", tenantStatusPages, statusPageIds, taskId);
      }
      return created;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      if (isTenant) {
        qc.invalidateQueries({ queryKey: ["status-pages"] });
        qc.invalidateQueries({ queryKey: ["tenant", "task-options"] });
      }
      setDialogOpen(false);
      toast.success(t("common.success"));
    },
    onError: (err: any) => {
      if (isTenant) {
        qc.invalidateQueries({ queryKey: ["tasks"] });
        qc.invalidateQueries({ queryKey: ["tenant", "task-options"] });
      }
      toast.error(err?.message || t("common.error"));
    },
  });
  const tenantDispatchMut = useMutation({
    mutationFn: ({ taskId, probeIds }: { taskId: number; probeIds: number[] }) =>
      dispatchIntent(`/tenant/tasks/${taskId}/dispatch`, {
        probeIds: [...probeIds].sort((a, b) => a - b),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      toast.success("已提交下发");
      setDispatchTarget(null);
    },
    onError: (err: any) => toast.error(err?.message || "下发失败"),
  });
  const updateMut = useMutation({
    mutationFn: ({ id, ...data }: any) => apiPut(`/tasks/${id}`, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      setDialogOpen(false);
      toast.success(t("common.success"));
    },
    onError: (err: any) => toast.error(err?.message || t("common.error")),
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => apiDelete(`/tasks/${id}`),
    onSuccess: (_res, id) => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      setSelectedTaskIds((prev) => prev.filter((taskId) => taskId !== id));
      toast.success(t("common.success"));
    },
  });
  const batchDeleteMut = useMutation({
    mutationFn: (ids: number[]) =>
      Promise.all(ids.map((id) => apiDelete(`/tasks/${id}`))),
    onSuccess: (_res, ids) => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      setBatchDeleteOpen(false);
      setSelectedTaskIds((prev) => prev.filter((id) => !ids.includes(id)));
      toast.success(`已删除 ${ids.length} 个任务`);
    },
    onError: (err: any) => toast.error(err?.message || t("common.error")),
  });

  const openNew = () => {
    setEditingTask(null);
    setPublication({ enabled: false, ids: [], name: "" });
    setStep(1);
    setValidationErrors([]);
    const tt = availableTaskTypes[0]?.value || "ping";
    const defaultCron =
      cronOptions.find((item) => item.value === "0 * * * * *")?.value ||
      cronOptions[0]?.value ||
      "0 * * * * *";
    setForm({
      name: "",
      desc: "",
      taskType: tt,
      mode: "Scheduled",
      cron: defaultCron,
      enabled: true,
    });
    setParams(defaultParamsForTaskType(tt));
    setSelectedDimensionIds([]);
    setDialogOpen(true);
  };
  const openEdit = (task: any) => {
    const taskType = normalizeTaskType(task?.taskType);
    setEditingTask(task);
    setPublication({ enabled: !!task.statusPageIds?.length, ids: task.statusPageIds || [], name: task.statusPageName || "" });
    setStep(1);
    setValidationErrors([]);
    setForm({
      name: task.name,
      desc: task.desc || "",
      taskType,
      mode: task.mode,
      cron: task.cron,
      enabled: task.enabled,
    });
    const existing =
      typeof task.params === "string"
        ? JSON.parse(task.params || "{}")
        : task.params || {};
    setParams({ ...defaultParamsForTaskType(taskType), ...existing });
    const dimIds = (Array.isArray(taskDimensions) ? taskDimensions : [])
      .filter((rel: any) => rel.taskId === task.id)
      .map((rel: any) => Number(rel.dimensionId))
      .filter((id: number) => Number.isFinite(id));
    setSelectedDimensionIds(dimIds);
    setDialogOpen(true);
  };
  const handleTypeChange = (tt: string) => {
    setForm({ ...form, taskType: tt });
    setParams(defaultParamsForTaskType(tt));
    setStep(1);
  };

  const handleNextStep = () => {
    const errs: string[] = [];
    if (
      publication.enabled &&
      (!publication.ids.length || (!isTenant && !publication.name.trim()))
    ) {
      errs.push(isTenant ? "请选择状态页面" : "请选择状态页面并填写公开展示名称");
    }
    if (!form.name) errs.push("请输入任务名称");
    if (!form.cron) errs.push("请输入执行频率(Cron)");
    if (
      isTenant &&
      tenantOptions &&
      tenantOptions.usedTasks >= tenantOptions.limits.maxTasks
    ) {
      errs.push("本租户任务名额已用完");
    }

    const paramErrs = validateTaskParams(form.taskType, params);
    errs.push(...paramErrs);

    if (errs.length > 0) {
      setValidationErrors(errs);
      return;
    }

    setStep(2);
  };

  const handlePrevStep = () => {
    setStep(1);
  };

  const handleSubmit = () => {
    const errs = validateTaskParams(form.taskType, params);
    if (errs.length > 0) {
      setValidationErrors(errs);
      return;
    }

    if (
      publication.enabled &&
      (!publication.ids.length || (!isTenant && !publication.name.trim()))
    ) {
      setValidationErrors([
        isTenant ? "请选择状态页面" : "请选择状态页面并填写公开展示名称",
      ]);
      return;
    }

    if (isTenant) {
      createMut.mutate({
        name: form.name.trim(),
        desc: String(form.desc || "").trim(),
        taskType: form.taskType,
        mode: "Scheduled",
        cron: form.cron.trim(),
        enabled: form.enabled,
        params: normalizeTaskParams(form.taskType, params),
        dimensionIds: selectedDimensionIds,
        statusPageIds: publication.enabled ? publication.ids : [],
      });
      return;
    }

    const data = { ...form, params: normalizeTaskParams(form.taskType, params), dimensionIds: selectedDimensionIds, statusPageIds: publication.enabled ? publication.ids : [], statusPageName: publication.name };
    editingTask
      ? updateMut.mutate({ id: editingTask.id, ...data })
      : createMut.mutate(data);
  };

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
        <div className="flex items-center space-x-3">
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
                  disabled={
                    isTenant &&
                    (!tenantOptions ||
                      tenantOptions.usedTasks >= tenantOptions.limits.maxTasks)
                  }
                  onClick={openNew}
                  title={t("task.newTask")}
                  aria-label={t("task.newTask")}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("task.newTask")}</TooltipContent>
            </Tooltip>
          )}
          {!isTenant && (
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
                <TableHead className="w-[140px] ">{isTenant ? "创建时间" : "更新时间"}</TableHead>
                <TableHead className="w-[180px] text-right ">
                  {t("common.actions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={isTenant ? 10 : 11} className="h-32 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </TableCell>
                </TableRow>
              ) : !filteredTasks?.length ? (
                <TableRow>
                  <TableCell colSpan={isTenant ? 10 : 11} className="h-32 text-center">
                    {t("common.noData")}
                  </TableCell>
                </TableRow>
              ) : (
                pagedTasks.map((task: any) => {
                  const boundProbes = isTenant
                    ? (Array.isArray(task.probeIds) ? task.probeIds.length : 0)
                    : probeTasks.filter((pt: any) => pt.taskId === task.id).length;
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
                        {!editable ? (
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
                                onClick={() =>
                                  navigate({
                                    to: `${routePrefix}/task-detail` as any,
                                    search: { id: task.id } as any,
                                  })
                                }
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>预览</TooltipContent>
                          </Tooltip>

                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 hover:bg-muted hover:text-foreground"
                                onClick={() => {
                                  const tt = normalizeTaskType(task.taskType);
                                  if (tt) {
                                    navigate({
                                      to: `${routePrefix}/logs/${tt}` as any,
                                    });
                                  }
                                }}
                              >
                                <FileText className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>日志</TooltipContent>
                          </Tooltip>

                          {isTenant ? (
                            canWrite && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 hover:bg-primary/10 hover:text-primary"
                                    disabled={
                                      !task.enabled ||
                                      task.status === "quota_exceeded" ||
                                      !tenantProbes.length ||
                                      !tenantOptions
                                    }
                                    onClick={() => {
                                      setDispatchTarget(task);
                                      setDispatchProbeIds(task.probeIds || []);
                                    }}
                                  >
                                    <Send className="h-4 w-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>手动下发</TooltipContent>
                              </Tooltip>
                            )
                          ) : (
                            <>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 hover:bg-primary/10 hover:text-primary"
                                    onClick={() => openEdit(task)}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>编辑</TooltipContent>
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

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>
              {editingTask ? t("task.editTask") : t("task.newTask")} - 步骤{" "}
              {step}/2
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
                  <div className="col-span-2 space-y-1">
                    <Label>{t("task.taskName")}</Label>
                    <Input
                      value={form.name}
                      onChange={(e) =>
                        setForm({ ...form, name: e.target.value })
                      }
                      placeholder="My Task"
                    />
                  </div>
                  <div className="col-span-2 space-y-1">
                    <Label>描述</Label>
                    <Input
                      value={form.desc}
                      onChange={(e) =>
                        setForm({ ...form, desc: e.target.value })
                      }
                      placeholder="任务描述 (可选)"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{t("task.taskType")}</Label>
                    <Select
                      value={form.taskType}
                      onValueChange={handleTypeChange}
                      disabled={!!editingTask}
                    >
                      <SelectTrigger className="h-9 w-full">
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
                  <div className="space-y-1">
                    <StatusPageSelect enabled={publication.enabled} ids={publication.ids} name={publication.name} onChange={setPublication} />
                    <Label>{t("task.cron")}</Label>
                    <Select
                      value={form.cron}
                      onValueChange={(value) =>
                        setForm({ ...form, cron: value })
                      }
                    >
                      <SelectTrigger className="h-9 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {cronOptions.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {isTenant && minInterval > 0 && (
                      <p className="text-xs text-muted-foreground">
                        最短任务间隔为 {minInterval} 秒
                      </p>
                    )}
                  </div>
                  <div className="col-span-2 flex items-center space-x-2 py-1 border rounded-md px-3 h-10 mt-1">
                    <Checkbox
                      id="enabledTask"
                      checked={form.enabled}
                      onCheckedChange={(v) =>
                        setForm({ ...form, enabled: !!v })
                      }
                    />
                    <Label
                      htmlFor="enabledTask"
                      className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                    >
                      启用任务
                    </Label>
                  </div>
                  <div className="col-span-2 space-y-2">
                    <Label>绑定维度（可不绑定）</Label>
                    <div className="rounded-md border">
                      <div className="max-h-40 overflow-y-auto p-2 space-y-1">
                        {(Array.isArray(dimensions) ? dimensions : [])
                          .length === 0 ? (
                          <div className="px-2 py-4 text-sm">
                            暂无可绑定维度
                          </div>
                        ) : (
                          (Array.isArray(dimensions) ? dimensions : []).map(
                            (dim: any) => (
                              <label
                                key={dim.id}
                                className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted/60"
                              >
                                <Checkbox
                                  checked={selectedDimensionIds.includes(
                                    dim.id,
                                  )}
                                  onCheckedChange={(checked) => {
                                    setSelectedDimensionIds((prev) =>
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
                  </div>
                </div>

                <div className="rounded-lg border bg-muted/20 p-4 mt-2">
                  <h4 className="mb-4 text-sm text-foreground flex items-center">
                    <span className="bg-primary/10 text-primary p-1 rounded-md mr-2">
                      ⚙️
                    </span>
                    拨测探针网络执行参数
                  </h4>
                  <TaskParamsForm
                    taskType={form.taskType}
                    params={params}
                    setParams={setParams}
                    step={1}
                  />
                </div>
              </>
            )}

            {step === 2 && (
              <div className="rounded-lg border bg-muted/20 p-4 mt-2">
                <h4 className="mb-4 text-sm text-foreground flex items-center">
                  <span className="bg-primary/10 text-primary p-1 rounded-md mr-2">
                    📊
                  </span>
                  告警等级 SLA 阈值参数
                </h4>
                <div className="text-xs mb-4">
                  设置监控数据指标达到何种程度应视作异常并触发不同等级的报警，若不开启可设置为0或留空。
                </div>
                <TaskParamsForm
                  taskType={form.taskType}
                  params={params}
                  setParams={setParams}
                  step={2}
                />
              </div>
            )}
          </div>
          <DialogFooter className="mt-4 flex sm:justify-between w-full">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              {t("common.cancel")}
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
                  onClick={handleSubmit}
                  disabled={createMut.isPending || updateMut.isPending}
                >
                  {(createMut.isPending || updateMut.isPending) && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  {t("common.save")}
                </Button>
              )}
            </div>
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

      {isTenant && dispatchTarget && tenantOptions && (
        <Dialog open onOpenChange={(open) => { if (!open && !tenantDispatchMut.isPending) setDispatchTarget(null); }}>
          <DialogContent aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>手动下发 · {dispatchTarget.name}</DialogTitle>
            </DialogHeader>
            {(() => {
              const avail = tenantProbes.filter(
                (p) =>
                  normalizeTaskType(dispatchTarget.taskType) !== "websocket" ||
                  p.capabilities?.includes("websocket"),
              );
              const ids = dispatchProbeIds.filter((id) =>
                avail.some((p) => p.id === id && p.available !== false),
              );
              const limit = tenantOptions.limits.maxBoundProbesPerTask;
              return (
                <>
                  <ProbeChoices
                    probes={avail}
                    selected={ids}
                    limit={limit}
                    onChange={setDispatchProbeIds}
                  />
                  {ids.length > limit && (
                    <p className="text-sm text-destructive">
                      请将本次下发的探针减少至 {limit} 个以内。
                    </p>
                  )}
                  <DialogFooter>
                    <Button
                      variant="outline"
                      disabled={tenantDispatchMut.isPending}
                      onClick={() => setDispatchTarget(null)}
                    >
                      取消
                    </Button>
                    <Button
                      disabled={!ids.length || ids.length > limit || tenantDispatchMut.isPending}
                      onClick={() =>
                        tenantDispatchMut.mutate({
                          taskId: dispatchTarget.id,
                          probeIds: ids,
                        })
                      }
                    >
                      {tenantDispatchMut.isPending && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      )}
                      确认下发
                    </Button>
                  </DialogFooter>
                </>
              );
            })()}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
