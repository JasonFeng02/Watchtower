import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/ui/card";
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
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { apiGet, apiPost, apiPut, apiDelete } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { probeInstallCommand } from "@/lib/probeInstall";
import { queryKeys } from "@/lib/queryKeys";
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  Loader2,
  Copy,
  Terminal,
  RefreshCw,
  Wrench,
  Monitor,
  Activity,
} from "lucide-react";
import dayjs from "dayjs";
import { toast } from "sonner";
import { TablePagination } from "@/components/common/TablePagination";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { getTaskTypeLabel, normalizeTaskType, usesBoundProbes } from "@/lib/taskType";

type TaskChoice = {
  id: number;
  tenantId?: number;
  probeIds?: number[];
  schedulePolicy?: { mode?: string };
  name: string;
  taskType: string;
  desc?: string;
  updatedAt?: string;
};

function taskTypeKey(task: TaskChoice) {
  return normalizeTaskType(task.taskType) || task.taskType;
}

export function ProbePage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();

  // UI State
  const [searchQuery, setSearchQuery] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProbe, setEditingProbe] = useState<any>(null);
  const [originalSiteId, setOriginalSiteId] = useState<number | null>(null);

  const [probeForm, setProbeForm] = useState({
    name: "",
    desc: "",
    customIp: "",
  });
  const [selectedSiteId, setSelectedSiteId] = useState<string>("none");
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);

  // Task Association State
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [activeProbeForTasks, setActiveProbeForTasks] = useState<any>(null);
  const [taskSearchQuery, setTaskSearchQuery] = useState("");
  const [taskTenantFilter, setTaskTenantFilter] = useState("all");
  const [taskTypeFilter, setTaskTypeFilter] = useState("all");
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([]);
  const [initialTaskIds, setInitialTaskIds] = useState<number[]>([]);

  const [deployID, setDeployID] = useState<number | null>(null);
  const [deployMode, setDeployMode] = useState<"shared" | "isolated">("shared");
  const deployOverHttps = window.location.protocol === "https:";
  const installCA = useQuery({
    queryKey: ["prober-install-ca"],
    queryFn: () => apiGet<{ ca: string }>("/prober/install-ca"),
    enabled: deployOverHttps && deployID !== null,
    retry: false,
  });

  // Data
  const {
    data: probes = [],
    isLoading: loadingProbes,
    refetch,
  } = useQuery({ queryKey: ["probes"], queryFn: () => apiGet("/prober") });
  const { data: siteProbes = [], isLoading: loadingSiteProbes } = useQuery({
    queryKey: ["site-probes"],
    queryFn: () => apiGet("/relation/prober-site"),
  });
  const { data: sites = [] } = useQuery({
    queryKey: ["sites"],
    queryFn: () => apiGet("/sites"),
  });
  // Bindings live on tasks (task.probeIds); the same list backs counts and the dialog.
  const taskQuery = useQuery({
    queryKey: queryKeys.tasks.scope("admin"),
    queryFn: () => apiGet<TaskChoice[]>("/tasks"),
  });
  const allTasks = taskQuery.data ?? [];
  const tasks = useMemo(
    () => allTasks.filter(usesBoundProbes),
    [allTasks],
  );
  const tenantQuery = useQuery({
    queryKey: ["tenants"],
    queryFn: () => apiGet<Array<{ id: number; name: string }>>("/tenants"),
    enabled: taskDialogOpen,
  });

  const getSiteName = (probeId: number) => {
    const sp = (Array.isArray(siteProbes) ? siteProbes : []).find(
      (x: any) => x.probeId === probeId,
    );
    if (!sp) return "暂无";
    const site = (Array.isArray(sites) ? sites : []).find(
      (s: any) => s.id === sp.siteId,
    );
    return site ? site.name : "未知";
  };

  const taskIdsByProbe = useMemo(() => {
    const byProbe = new Map<number, number[]>();
    for (const task of tasks) {
      for (const id of task.probeIds ?? []) {
        const taskIds = byProbe.get(id);
        if (taskIds) taskIds.push(task.id);
        else byProbe.set(id, [task.id]);
      }
    }
    return byProbe;
  }, [tasks]);

  // Mutations
  const createMut = useMutation({
    mutationFn: (data: any) => apiPost("/prober", data),
    onSuccess: async (createdProbe) => {
      // Handle site relation
      if (selectedSiteId !== "none" && createdProbe?.id) {
        await apiPost("/relation/prober-site", {
          probeId: createdProbe.id,
          siteId: parseInt(selectedSiteId),
        }).catch((e) => console.error(e));
      }
      toast.success("探针创建成功");
      qc.invalidateQueries({ queryKey: ["probes"] });
      qc.invalidateQueries({ queryKey: ["site-probes"] });
      setDialogOpen(false);
    },
    onError: (err: any) => toast.error(`创建失败: ${err.message}`),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, ...data }: any) => apiPut(`/prober/${id}`, data),
    onSuccess: async () => {
      // Handle site relation changes
      if (editingProbe?.id) {
        if (originalSiteId && String(originalSiteId) !== selectedSiteId) {
          await apiDelete("/relation/prober-site", {
            probeId: editingProbe.id,
            siteId: originalSiteId,
          }).catch((e) => console.error(e));
        }
        if (
          selectedSiteId !== "none" &&
          String(originalSiteId) !== selectedSiteId
        ) {
          await apiPost("/relation/prober-site", {
            probeId: editingProbe.id,
            siteId: parseInt(selectedSiteId),
          }).catch((e) => console.error(e));
        }
      }
      toast.success("探针更新成功");
      qc.invalidateQueries({ queryKey: ["probes"] });
      qc.invalidateQueries({ queryKey: ["site-probes"] });
      setDialogOpen(false);
    },
    onError: (err: any) => toast.error(`更新失败: ${err.message}`),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => apiDelete(`/prober/${id}`),
    onSuccess: () => {
      toast.success("探针已删除");
      qc.invalidateQueries({ queryKey: queryKeys.tasks.all() });
      qc.invalidateQueries({ queryKey: ["probes"] });
      qc.invalidateQueries({ queryKey: ["site-probes"] });
      setDeleteConfirmId(null);
    },
    onError: (err: any) => toast.error(`删除失败: ${err.message}`),
  });

  const notifySyncMut = useMutation({
    mutationFn: (probeId: number) =>
      apiPost(`/prober/${probeId}/notify`, { type: "notifySyncTasks" }),
    onSuccess: () => toast.success("同步通知已发送"),
    onError: (err: any) => toast.error(`通知失败: ${err.message}`),
  });

  const saveTaskAssociationsMut = useMutation({
    mutationFn: ({ probeId, nextTaskIds }: { probeId: number; nextTaskIds: number[] }) =>
      apiPut(`/probe/${probeId}/tasks`, {
        taskIds: Array.from(new Set(nextTaskIds)).sort((left, right) => left - right),
      }),
    onSuccess: () => {
      toast.success("任务关联已更新");
      handleCloseTaskDialog();
    },
    onSettled: (_data, _error, { probeId }) => {
      qc.invalidateQueries({ queryKey: queryKeys.tasks.all() });
      qc.invalidateQueries({ queryKey: ["probe-diagnostics", probeId] });
    },
    onError: (err: any) => toast.error(`更新关联失败: ${err.message}`),
  });

  // Handlers
  const handleOpenNew = () => {
    setEditingProbe(null);
    setProbeForm({ name: "", desc: "", customIp: "" });
    setSelectedSiteId("none");
    setOriginalSiteId(null);
    setDialogOpen(true);
  };

  const handleOpenEdit = (probe: any) => {
    setEditingProbe(probe);
    setProbeForm({
      name: probe.name,
      desc: probe.desc || "",
      customIp: probe.customIp || "",
    });

    const sp = (Array.isArray(siteProbes) ? siteProbes : []).find(
      (x: any) => x.probeId === probe.id,
    );
    if (sp) {
      setSelectedSiteId(String(sp.siteId));
      setOriginalSiteId(sp.siteId);
    } else {
      setSelectedSiteId("none");
      setOriginalSiteId(null);
    }
    setDialogOpen(true);
  };

  const handleOpenTasks = (probe: any) => {
    if (!taskQuery.isSuccess) return;
    const boundTaskIds = taskIdsByProbe.get(probe.id) ?? [];
    setActiveProbeForTasks(probe);
    setTaskSearchQuery("");
    setTaskTenantFilter("all");
    setTaskTypeFilter("all");
    setSelectedTaskIds(boundTaskIds);
    setInitialTaskIds(boundTaskIds);
    setTaskDialogOpen(true);
  };

  const handleCloseTaskDialog = () => {
    setTaskDialogOpen(false);
    setActiveProbeForTasks(null);
    setTaskSearchQuery("");
    setTaskTenantFilter("all");
    setTaskTypeFilter("all");
    setSelectedTaskIds([]);
    setInitialTaskIds([]);
  };

  const handleSubmit = () => {
    if (!probeForm.name) return toast.error("请输入探针名称");
    if (!probeForm.customIp) return toast.error("请输入绑定的IP地址");

    editingProbe
      ? updateMut.mutate({ id: editingProbe.id, ...probeForm })
      : createMut.mutate(probeForm);
  };

  const handleCopy = async (text: string) => {
    try {
      await copyText(text);
      toast.success("已复制到剪贴板");
    } catch {
      toast.error("复制失败");
    }
  };

  const toggleTaskSelection = (taskId: number, checked: boolean) => {
    setSelectedTaskIds((prev) => {
      const set = new Set(prev);
      if (checked) {
        set.add(taskId);
      } else {
        set.delete(taskId);
      }
      return Array.from(set);
    });
  };

  // Filter
  const filteredProbes = useMemo(() => {
    if (!Array.isArray(probes)) return [];
    if (!searchQuery.trim()) return probes;
    const q = searchQuery.toLowerCase();
    return probes.filter(
      (p: any) =>
        p.name.toLowerCase().includes(q) || p.ip?.toLowerCase().includes(q),
    );
  }, [probes, searchQuery]);

  const filteredTasks = useMemo(() => {
    const q = taskSearchQuery.trim().toLowerCase();
    return tasks.filter(
      (task) =>
        (taskTenantFilter === "all" || String(task.tenantId ?? 0) === taskTenantFilter) &&
        (taskTypeFilter === "all" || taskTypeKey(task) === taskTypeFilter) &&
        (!q || task.name.toLowerCase().includes(q) || task.desc?.toLowerCase().includes(q)),
    );
  }, [tasks, taskSearchQuery, taskTenantFilter, taskTypeFilter]);

  const taskTypeOptions = useMemo(() => {
    const types = new Set(tasks.map(taskTypeKey).filter(Boolean));
    return Array.from(types).sort((left, right) => getTaskTypeLabel(left).localeCompare(getTaskTypeLabel(right)));
  }, [tasks]);

  const tenantNames = useMemo(() => {
    const names = new Map<number, string>([[0, "平台任务"]]);
    tenantQuery.data?.forEach(({ id, name }) => names.set(id, name));
    tasks.forEach(({ tenantId }) => {
      if (tenantId && !names.has(tenantId)) names.set(tenantId, `租户 #${tenantId}`);
    });
    return names;
  }, [tasks, tenantQuery.data]);

  const filteredTaskIds = useMemo(
    () => filteredTasks.map((task) => task.id),
    [filteredTasks],
  );

  const selectedInFilteredCount = useMemo(
    () => filteredTaskIds.filter((id) => selectedTaskIds.includes(id)).length,
    [filteredTaskIds, selectedTaskIds],
  );

  const allFilteredTasksSelected =
    filteredTaskIds.length > 0 &&
    selectedInFilteredCount === filteredTaskIds.length;
  const filteredTaskSelectionIndeterminate =
    selectedInFilteredCount > 0 && !allFilteredTasksSelected;

  const toggleAllFilteredTasks = (checked: boolean) => {
    setSelectedTaskIds((prev) => {
      const set = new Set(prev);
      if (checked) {
        filteredTaskIds.forEach((taskId) => set.add(taskId));
      } else {
        filteredTaskIds.forEach((taskId) => set.delete(taskId));
      }
      return Array.from(set);
    });
  };

  const hasTaskSelectionChanged = useMemo(() => {
    if (selectedTaskIds.length !== initialTaskIds.length) {
      return true;
    }
    const selectedSet = new Set(selectedTaskIds);
    return initialTaskIds.some((id) => !selectedSet.has(id));
  }, [initialTaskIds, selectedTaskIds]);
  const {
    page,
    pageSize,
    total,
    totalPages,
    pagedItems: pagedProbes,
    setPage,
    setPageSize,
  } = useTablePagination(filteredProbes);

  const deployScript = useMemo(() => {
    const probe = pagedProbes.find((item: any) => item.id === deployID);
    if (!deployOverHttps || !probe?.token || !installCA.data || installCA.isError) return "";
    try {
      return probeInstallCommand(window.location.origin, probe.token, installCA.data.ca, deployMode);
    } catch {
      return "";
    }
  }, [deployID, deployMode, deployOverHttps, installCA.data, installCA.isError, pagedProbes]);

  return (
    <div className="page-shell overflow-hidden">
      <div className="page-header">
        <h2 className="page-title">探针</h2>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4" />
            <Input
              type="search"
              placeholder="探针名称搜索"
              className="pl-8 w-[220px] bg-background border-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <Button onClick={handleOpenNew} className="px-6">
            创建
          </Button>
        </div>
      </div>

      {/* Probe Table */}
      <Card className="flex-1 overflow-hidden flex flex-col">
        <ScrollArea className="flex-1">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-4">探针名称</TableHead>
                <TableHead className="w-[100px]">状态</TableHead>
                <TableHead className="w-[130px]">IP地址</TableHead>
                <TableHead className="w-[120px]">地址/位置</TableHead>
                <TableHead className="w-[100px]">关联任务数</TableHead>
                <TableHead className="w-[120px]">软件版本</TableHead>
                <TableHead className="w-[160px]">最后更新时间</TableHead>
                <TableHead className="w-[200px]">密钥与部署</TableHead>
                <TableHead className="text-center w-[120px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadingProbes || loadingSiteProbes ? (
                <TableRow>
                  <TableCell colSpan={9} className="h-32 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </TableCell>
                </TableRow>
              ) : filteredProbes.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="h-32 text-center">
                    暂无数据
                  </TableCell>
                </TableRow>
              ) : (
                pagedProbes.map((probe: any) => (
                  <TableRow key={probe.id}>
                    <TableCell className="px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{probe.name}</span>
                        {probe.licenseInvalid && (
                          <Badge
                            variant="destructive"
                            className="h-5 px-1.5 text-[10px]"
                            title={
                              probe.licenseInvalidReason || "该探针当前已失效"
                            }
                          >
                            已失效
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {probe.status === "online" ? (
                        <Badge className="bg-emerald-500/15 text-emerald-600 border border-emerald-500/20 font-normal">
                          在线
                        </Badge>
                      ) : (
                        <Badge className="bg-destructive/15 text-destructive border border-destructive/20 font-normal">
                          离线
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-sm">
                      {probe.ip || "-"}
                    </TableCell>
                    <TableCell className="text-sm">
                      <span
                        className="truncate max-w-[120px] overflow-hidden whitespace-nowrap inline-block align-bottom"
                        title={getSiteName(probe.id)}
                      >
                        {getSiteName(probe.id)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs gap-1 hover:bg-muted font-normal"
                        disabled={taskQuery.isPending || taskQuery.isFetching && taskQuery.isError}
                        aria-label={taskQuery.isError ? "重试加载任务关联" : `管理 ${probe.name} 的关联任务`}
                        onClick={() => taskQuery.isError ? taskQuery.refetch() : handleOpenTasks(probe)}
                      >
                        <Monitor className="h-3 w-3 opacity-60" />{" "}
                        {taskQuery.isError ? "重试" : taskQuery.isPending ? "加载中" : (taskIdsByProbe.get(probe.id)?.length ?? 0)}
                      </Button>
                    </TableCell>
                    <TableCell className="text-sm">
                      {probe.version || "-"}
                    </TableCell>
                    <TableCell className="text-sm text-foreground/80">
                      {probe.updatedAt
                        ? dayjs(probe.updatedAt).format("YYYY-MM-DD HH:mm:ss")
                        : "-"}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <div className="px-2 py-1 text-xs font-mono bg-muted/30 rounded border min-w-[80px] text-center">
                          {probe.token?.slice(0, 6)}**
                        </div>
                        <Popover open={deployID === probe.id} onOpenChange={(open) => {
                          setDeployID(open ? probe.id : null);
                          if (open) setDeployMode("shared");
                        }}>
                          <PopoverTrigger asChild>
                            <Button
                              aria-label="部署脚本"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 hover:text-foreground"
                            >
                              <Wrench className="h-3.5 w-3.5" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent
                            className="w-[min(500px,calc(100vw-32px))] p-4 bg-zinc-950 text-zinc-100 border-zinc-800"
                            align="end"
                          >
                            <div className="space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h4 className="text-sm">部署脚本</h4>
                                <Select value={deployMode} onValueChange={(v) => setDeployMode(v === "isolated" ? "isolated" : "shared")}>
                                  <SelectTrigger aria-label="新增探针网络模式" className="h-8 w-40 max-w-full"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="shared">共享宿主网络</SelectItem>
                                    <SelectItem value="isolated">独立网卡</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>

                              {!deployOverHttps ? (
                                <div role="alert" className="rounded border border-red-500/50 bg-red-500/10 p-3 text-xs text-red-300">
                                  请通过 HTTPS 访问控制台，获取探针安装命令。
                                </div>
                              ) : null}
                              {deployOverHttps && installCA.isFetching ? (
                                <Loader2 aria-label="正在获取安装信任配置" className="h-4 w-4 animate-spin" />
                              ) : deployOverHttps && !deployScript ? (
                                <div role="alert" className="flex items-center justify-between text-xs text-red-300">
                                  安装信任配置或探针凭据不可用
                                  <Button variant="ghost" size="icon" aria-label="重试" onClick={() => installCA.refetch()}><RefreshCw className="h-4 w-4" /></Button>
                                </div>
                              ) : deployOverHttps ? (
                              <div className="relative group/code">
                                <div className="max-h-40 overflow-y-auto bg-zinc-900 border border-zinc-800 p-3 rounded font-mono text-xs break-all pr-12 text-zinc-300">
                                  {deployScript}
                                </div>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="absolute right-1.5 top-1.5 h-8 w-8 text-zinc-400 hover:text-white hover:bg-zinc-800"
                                  aria-label="复制部署命令"
                                  onClick={() => handleCopy(deployScript)}
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                              ) : null}
                              <p className="text-[11px] text-zinc-400">
                                {installCA.data?.ca ? "已包含本实例的安装 CA，无需导入系统信任库。" : "HTTPS 使用系统信任库。"}命令含探针凭据，请勿分享。重装保留原网络。
                              </p>
                            </div>
                          </PopoverContent>
                        </Popover>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 hover:text-foreground"
                              onClick={() => handleOpenEdit(probe)}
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
                              className="h-8 w-8 hover:text-foreground"
                              onClick={() => notifySyncMut.mutate(probe.id)}
                            >
                              <RefreshCw className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>通知同步任务</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 hover:text-foreground"
                              onClick={() =>
                                navigate({
                                  to: "/prober-diagnostics",
                                  search: { probeId: probe.id } as any,
                                })
                              }
                            >
                              <Activity className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>诊断</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 hover:text-destructive"
                              onClick={() => setDeleteConfirmId(probe.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>删除</TooltipContent>
                        </Tooltip>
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

      {/* Task Association Dialog */}
      <Dialog
        open={taskDialogOpen}
        onOpenChange={(open) => {
          if (saveTaskAssociationsMut.isPending) return;
          if (!open) {
            handleCloseTaskDialog();
          } else {
            setTaskDialogOpen(true);
          }
        }}
      >
        <DialogContent className="sm:max-w-4xl h-[min(660px,90dvh)] flex flex-col gap-0 p-0 overflow-hidden">
          <div className="p-6 border-b">
            <DialogHeader>
              <DialogTitle className="text-xl">关联任务</DialogTitle>
              <DialogDescription className="mt-1">{activeProbeForTasks?.name}</DialogDescription>
            </DialogHeader>
            <div className="relative mt-4">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4" />
              <Input
                aria-label="搜索任务名称或描述"
                placeholder="搜索任务名称或描述"
                className="pl-8 h-9"
                value={taskSearchQuery}
                onChange={(e) => setTaskSearchQuery(e.target.value)}
              />
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Select value={taskTenantFilter} onValueChange={setTaskTenantFilter}>
                <SelectTrigger aria-label="筛选租户">
                  <SelectValue placeholder="筛选租户" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部租户</SelectItem>
                  {Array.from(tenantNames, ([id, name]) => (
                    <SelectItem key={id} value={String(id)}>{name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={taskTypeFilter} onValueChange={setTaskTypeFilter}>
                <SelectTrigger aria-label="筛选任务类型">
                  <SelectValue placeholder="筛选任务类型" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部任务类型</SelectItem>
                  {taskTypeOptions.map((type) => (
                    <SelectItem key={type} value={type}>{getTaskTypeLabel(type)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {tenantQuery.isError && (
              <p role="alert" className="mt-2 text-xs text-muted-foreground">
                租户名称加载失败，当前按 ID 显示。
                <button className="ml-1 underline" onClick={() => tenantQuery.refetch()}>重试</button>
              </p>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[50px]">
                    <Checkbox
                      aria-label="全选筛选结果"
                      disabled={!filteredTaskIds.length || saveTaskAssociationsMut.isPending}
                      checked={
                        filteredTaskSelectionIndeterminate
                          ? "indeterminate"
                          : allFilteredTasksSelected
                      }
                      onCheckedChange={(checked) =>
                        toggleAllFilteredTasks(checked === true)
                      }
                    />
                  </TableHead>
                  <TableHead>任务名称</TableHead>
                  <TableHead className="w-[120px]">租户</TableHead>
                  <TableHead className="w-[110px]">类型</TableHead>
                  <TableHead>描述</TableHead>
                  <TableHead className="w-[80px] text-center">
                    关联探针
                  </TableHead>
                  <TableHead className="w-[160px]">最后更新时间</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {taskQuery.isPending || taskQuery.isError || filteredTasks.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-32 text-center">
                      {taskQuery.isError ? (
                        <span role="alert">
                          任务列表加载失败
                          <Button variant="link" onClick={() => taskQuery.refetch()}>重试</Button>
                        </span>
                      ) : taskQuery.isPending ? "正在加载任务…" : "没有符合条件的任务"}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredTasks.map((task) => {
                    const isChecked = selectedTaskIds.includes(task.id);
                    const boundProbeCount = task.probeIds?.length ?? 0;

                    return (
                      <TableRow
                        key={task.id}
                        className="cursor-pointer"
                        onClick={() => !saveTaskAssociationsMut.isPending && toggleTaskSelection(task.id, !isChecked)}
                      >
                        <TableCell>
                          <Checkbox
                            aria-label={`关联 ${task.name}`}
                            disabled={saveTaskAssociationsMut.isPending}
                            checked={isChecked}
                            onCheckedChange={(checked) => {
                              toggleTaskSelection(task.id, checked === true);
                            }}
                            onClick={(e) => e.stopPropagation()}
                          />
                        </TableCell>
                        <TableCell className="font-medium">
                          {task.name}
                        </TableCell>
                        <TableCell className="text-sm">
                          {tenantNames.get(task.tenantId ?? 0)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{getTaskTypeLabel(task.taskType)}</Badge>
                        </TableCell>
                        <TableCell
                          className="text-sm max-w-[150px] truncate"
                          title={task.desc}
                        >
                          {task.desc || "-"}
                        </TableCell>
                        <TableCell className="text-center font-mono text-xs">
                          {boundProbeCount}
                        </TableCell>
                        <TableCell className="text-sm">
                          {task.updatedAt
                            ? dayjs(task.updatedAt).format(
                                "YYYY-MM-DD HH:mm:ss",
                              )
                            : "-"}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
          <DialogFooter className="border-t p-4 flex items-center sm:justify-between">
            <div className="text-xs">
              已选择{" "}
              <span className="text-primary">{selectedTaskIds.length}</span> 个任务 · 筛选结果 {filteredTasks.length} 个
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  toggleAllFilteredTasks(!allFilteredTasksSelected)
                }
                disabled={
                  filteredTaskIds.length === 0 ||
                  saveTaskAssociationsMut.isPending
                }
              >
                {allFilteredTasksSelected ? "取消全选筛选结果" : "全选筛选结果"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleCloseTaskDialog}
                disabled={saveTaskAssociationsMut.isPending}
              >
                取消
              </Button>
              <Button
                type="button"
                onClick={() => {
                  if (!activeProbeForTasks?.id) return;
                  saveTaskAssociationsMut.mutate({
                    probeId: activeProbeForTasks.id,
                    nextTaskIds: selectedTaskIds,
                  });
                }}
                disabled={
                  !activeProbeForTasks?.id ||
                  !hasTaskSelectionChanged ||
                  saveTaskAssociationsMut.isPending
                }
              >
                {saveTaskAssociationsMut.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                确认
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create/Edit Probe Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="text-xl mb-2">
              {editingProbe ? "编辑探针" : "新建探针"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="probeName" className="text-foreground flex">
                <span className="text-destructive mr-1">*</span> 探针名称
              </Label>
              <Input
                id="probeName"
                value={probeForm.name}
                onChange={(e) =>
                  setProbeForm({ ...probeForm, name: e.target.value })
                }
                placeholder="请输入探针名称"
                className="bg-transparent"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="probeDesc" className="text-foreground">
                描述
              </Label>
              <Textarea
                id="probeDesc"
                value={probeForm.desc}
                onChange={(e) =>
                  setProbeForm({ ...probeForm, desc: e.target.value })
                }
                placeholder="请输入描述信息"
                className="min-h-[100px] resize-none bg-transparent"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="probeCustomIp" className="text-foreground flex">
                <span className="text-destructive mr-1">*</span> IP地址
              </Label>
              <Input
                id="probeCustomIp"
                value={probeForm.customIp}
                onChange={(e) =>
                  setProbeForm({ ...probeForm, customIp: e.target.value })
                }
                placeholder="请输入IP地址"
                className="bg-transparent"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="probeSite" className="text-foreground">
                地址/位置
              </Label>
              <Select value={selectedSiteId} onValueChange={setSelectedSiteId}>
                <SelectTrigger className="w-full bg-transparent">
                  <SelectValue placeholder="请输入地址或位置描述（可选）" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">无关联站点</SelectItem>
                  {(Array.isArray(sites) ? sites : []).map((s: any) => (
                    <SelectItem key={s.id} value={String(s.id)}>
                      {s.name} ({s.slug})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="mt-4 pt-4">
            <Button
              className="min-w-[80px]"
              onClick={handleSubmit}
              disabled={
                !probeForm.name ||
                !probeForm.customIp ||
                createMut.isPending ||
                updateMut.isPending
              }
            >
              {(createMut.isPending || updateMut.isPending) && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              确定
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        open={deleteConfirmId !== null}
        onOpenChange={(open) => !open && setDeleteConfirmId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除</AlertDialogTitle>
            <AlertDialogDescription>
              确定要删除该探针吗？此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() =>
                deleteConfirmId && deleteMut.mutate(deleteConfirmId)
              }
            >
              确认删除
            </AlertDialogAction>
            <AlertDialogAction onClick={() => setDeleteConfirmId(null)}>
              取消
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
