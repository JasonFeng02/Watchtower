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
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([]);
  const [initialTaskIds, setInitialTaskIds] = useState<number[]>([]);

  // Deployment Script State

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
  const { data: probeTasks = [] } = useQuery({
    queryKey: ["probe-tasks"],
    queryFn: () => apiGet("/relation/prober-task"),
  });
  const { data: sites = [] } = useQuery({
    queryKey: ["sites"],
    queryFn: () => apiGet("/sites"),
  });
  const { data: tasks = [] } = useQuery({
    queryKey: ["tasks"],
    queryFn: () => apiGet("/tasks"),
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

  const getTaskCount = (probeId: number) => {
    return (Array.isArray(probeTasks) ? probeTasks : []).filter(
      (x: any) => x.probeId === probeId,
    ).length;
  };

  const getBoundTaskIdsForProbe = (probeId: number) => {
    return (Array.isArray(probeTasks) ? probeTasks : [])
      .filter((pt: any) => pt.probeId === probeId)
      .map((pt: any) => pt.taskId);
  };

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
    mutationFn: async ({
      probeId,
      nextTaskIds,
      prevTaskIds,
    }: {
      probeId: number;
      nextTaskIds: number[];
      prevTaskIds: number[];
    }) => {
      const nextSet = new Set(nextTaskIds);
      const prevSet = new Set(prevTaskIds);
      const toAdd = nextTaskIds.filter((id) => !prevSet.has(id));
      const toDel = prevTaskIds.filter((id) => !nextSet.has(id));

      await Promise.all([
        ...toAdd.map((taskId) =>
          apiPost("/relation/prober-task", { probeId, taskId }),
        ),
        ...toDel.map((taskId) =>
          apiDelete("/relation/prober-task", { probeId, taskId }),
        ),
      ]);
    },
    onSuccess: () => {
      toast.success("任务关联已更新");
      qc.invalidateQueries({ queryKey: ["probe-tasks"] });
      setTaskDialogOpen(false);
      setActiveProbeForTasks(null);
      setTaskSearchQuery("");
      setSelectedTaskIds([]);
      setInitialTaskIds([]);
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
    const boundTaskIds = getBoundTaskIdsForProbe(probe.id);
    setActiveProbeForTasks(probe);
    setTaskSearchQuery("");
    setSelectedTaskIds(boundTaskIds);
    setInitialTaskIds(boundTaskIds);
    setTaskDialogOpen(true);
  };

  const handleCloseTaskDialog = () => {
    setTaskDialogOpen(false);
    setActiveProbeForTasks(null);
    setTaskSearchQuery("");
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
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text);
        toast.success("已复制到剪贴板");
        return;
      } catch (err) {
        console.error("Clipboard API failed:", err);
      }
    }

    // Fallback to execCommand for non-HTTPS or failed clipboard API
    try {
      const textArea = document.createElement("textarea");
      textArea.value = text;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      toast.success("已复制到剪贴板");
    } catch (err) {
      console.error("Fallback copy failed:", err);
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
    if (!Array.isArray(tasks)) return [];
    if (!taskSearchQuery.trim()) return tasks;
    const q = taskSearchQuery.toLowerCase();
    return tasks.filter(
      (t: any) =>
        t.name.toLowerCase().includes(q) || t.desc?.toLowerCase().includes(q),
    );
  }, [tasks, taskSearchQuery]);

  const filteredTaskIds = useMemo(
    () => filteredTasks.map((task: any) => task.id),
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

  const getDeployScript = (token: string) => {
    const baseUrl = `${window.location.protocol}//${window.location.host}/api/v1/prober/install.sh`;
    return `curl -fsSL -H "X-Probe-Token: ${token}" "${baseUrl}" | sudo bash`;
  };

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
                        onClick={() => handleOpenTasks(probe)}
                      >
                        <Monitor className="h-3 w-3 opacity-60" />{" "}
                        {getTaskCount(probe.id)}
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
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 hover:text-foreground"
                            >
                              <Wrench className="h-3.5 w-3.5" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent
                            className="w-[500px] p-4 bg-zinc-950 text-zinc-100 border-zinc-800"
                            align="end"
                          >
                            <div className="space-y-4">
                              <div className="flex items-center justify-between">
                                <h4 className="text-sm">部署脚本</h4>
                              </div>

                              <div className="relative group/code">
                                <div className="bg-zinc-900 border border-zinc-800 p-3 rounded font-mono text-xs break-all pr-12 text-zinc-300">
                                  {getDeployScript(probe.token)}
                                </div>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="absolute right-1.5 top-1.5 h-8 w-8 text-zinc-400 hover:text-white hover:bg-zinc-800"
                                  onClick={() =>
                                    handleCopy(getDeployScript(probe.token))
                                  }
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </Button>
                              </div>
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
          if (!open) {
            handleCloseTaskDialog();
          } else {
            setTaskDialogOpen(true);
          }
        }}
      >
        <DialogContent className="sm:max-w-[700px] h-[600px] flex flex-col p-0 overflow-hidden">
          <div className="p-6 border-b">
            <DialogHeader>
              <DialogTitle className="text-xl">关联任务</DialogTitle>
              <DialogDescription className="mt-1">选择任务</DialogDescription>
            </DialogHeader>
            <div className="relative mt-4">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4" />
              <Input
                placeholder="任务名称搜索"
                className="pl-8 h-9"
                value={taskSearchQuery}
                onChange={(e) => setTaskSearchQuery(e.target.value)}
              />
            </div>
          </div>
          <ScrollArea className="flex-1">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[50px]">
                    <Checkbox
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
                  <TableHead>描述</TableHead>
                  <TableHead className="w-[80px] text-center">
                    关联探针
                  </TableHead>
                  <TableHead className="w-[160px]">最后更新时间</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredTasks.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-32 text-center">
                      暂无可用任务
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredTasks.map((task: any) => {
                    const isChecked = selectedTaskIds.includes(task.id);
                    const boundProbeCount = (
                      Array.isArray(probeTasks) ? probeTasks : []
                    ).filter((pt: any) => pt.taskId === task.id).length;

                    return (
                      <TableRow
                        key={task.id}
                        className="cursor-pointer"
                        onClick={() => toggleTaskSelection(task.id, !isChecked)}
                      >
                        <TableCell>
                          <Checkbox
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
          </ScrollArea>
          <DialogFooter className="border-t p-4 flex items-center sm:justify-between">
            <div className="text-xs">
              已选择{" "}
              <span className="text-primary">{selectedTaskIds.length}</span> /{" "}
              {Array.isArray(tasks) ? tasks.length : 0} 个任务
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
                {allFilteredTasksSelected ? "取消全选" : "全选"}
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
                    prevTaskIds: initialTaskIds,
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
