import React, { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { apiGet, apiPost, api } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import type { TenantTaskOptions } from "@/lib/tenantQuota";
import { Search, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import dayjs from "dayjs";

interface ProbeSelectModalProps {
  taskId: number | null;
  onClose: () => void;
}

export function ProbeSelectModal({ taskId, onClose }: ProbeSelectModalProps) {
  const qc = useQueryClient();
  const { isTenant } = useWorkspace();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Admin queries
  const { data: adminProbes, isLoading: loadingAdminProbes } = useQuery({
    queryKey: ["probes"],
    queryFn: () => apiGet("/prober"),
    enabled: taskId !== null && !isTenant,
  });

  const { data: probeTasks, isLoading: loadingBindings } = useQuery({
    queryKey: ["probe-tasks"],
    queryFn: () => apiGet("/relation/prober-task"),
    enabled: taskId !== null && !isTenant,
  });

  // Tenant queries
  const { data: tenantProbes, isLoading: loadingTenantProbes } = useQuery({
    queryKey: ["probes", "tenant"],
    queryFn: () => apiGet("/tenant/probes"),
    enabled: taskId !== null && isTenant,
  });

  const { data: tenantTasks, isLoading: loadingTenantTasks } = useQuery({
    queryKey: ["tasks", "tenant"],
    queryFn: () => apiGet("/tenant/tasks"),
    enabled: taskId !== null && isTenant,
  });

  const { data: tenantOptions } = useQuery({
    queryKey: ["tenant", "task-options"],
    queryFn: () => apiGet<TenantTaskOptions>("/tenant/task-options"),
    enabled: taskId !== null && isTenant,
  });

  const probes = isTenant ? tenantProbes : adminProbes;
  const loadingProbes = isTenant ? loadingTenantProbes : loadingAdminProbes;
  const loadingRelation = isTenant ? loadingTenantTasks : loadingBindings;

  const currentTenantTask = useMemo(() => {
    if (!isTenant || taskId === null || !Array.isArray(tenantTasks)) return null;
    return tenantTasks.find((t: any) => Number(t.id) === taskId) || null;
  }, [isTenant, taskId, tenantTasks]);

  const isProbeSelectable = (probe: any) => {
    if (!isTenant) return true;
    return probe?.available !== false;
  };

  // Init selection
  useEffect(() => {
    if (taskId === null) {
      setSelectedIds([]);
      setSearchQuery("");
      return;
    }
    if (isTenant) {
      if (currentTenantTask) {
        setSelectedIds(
          Array.isArray(currentTenantTask.probeIds)
            ? currentTenantTask.probeIds.map(Number)
            : [],
        );
      }
      return;
    }
    if (probeTasks) {
      const boundProbeIds = probeTasks
        .filter((pt: any) => pt.taskId === taskId)
        .map((pt: any) => pt.probeId);
      setSelectedIds(boundProbeIds);
    }
  }, [taskId, isTenant, currentTenantTask, probeTasks]);

  const filteredProbes = useMemo(() => {
    if (!Array.isArray(probes)) return [];
    if (!searchQuery.trim()) return probes;
    const q = searchQuery.toLowerCase();
    return probes.filter(
      (p: any) =>
        p.name?.toLowerCase().includes(q) ||
        p.ip?.toLowerCase().includes(q) ||
        p.region?.toLowerCase().includes(q),
    );
  }, [probes, searchQuery]);

  const probeTaskCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    if (isTenant) {
      if (Array.isArray(tenantTasks)) {
        tenantTasks.forEach((task: any) => {
          (Array.isArray(task?.probeIds) ? task.probeIds : []).forEach((pid: number) => {
            counts[pid] = (counts[pid] || 0) + 1;
          });
        });
      }
      return counts;
    }
    if (Array.isArray(probeTasks)) {
      probeTasks.forEach((pt: any) => {
        counts[pt.probeId] = (counts[pt.probeId] || 0) + 1;
      });
    }
    return counts;
  }, [isTenant, tenantTasks, probeTasks]);

  const maxBoundProbes = isTenant ? tenantOptions?.limits?.maxBoundProbesPerTask : undefined;
  const overLimit =
    isTenant && maxBoundProbes !== undefined && selectedIds.length > maxBoundProbes;

  const saveMut = useMutation({
    mutationFn: async (newIds: number[]) => {
      if (!taskId) return;
      if (isTenant) {
        await apiPost(`/tenant/tasks/${taskId}/probes`, { probeIds: newIds });
        return;
      }
      const oldIds = probeTasks
        .filter((pt: any) => pt.taskId === taskId)
        .map((pt: any) => pt.probeId);

      const toAdd = newIds.filter((id) => !oldIds.includes(id));
      const toDel = oldIds.filter((id: number) => !newIds.includes(id));

      const promises: Promise<any>[] = [];
      toAdd.forEach((pid) => {
        promises.push(
          apiPost("/relation/prober-task", { taskId, probeId: pid }),
        );
      });
      toDel.forEach((pid: number) => {
        promises.push(
          api("/relation/prober-task", {
            method: "DELETE",
            body: JSON.stringify({ taskId, probeId: pid }),
          }),
        );
      });

      await Promise.all(promises);
    },
    onSuccess: () => {
      toast.success("探针关联已更新");
      if (isTenant) {
        qc.invalidateQueries({ queryKey: ["tasks"] });
        qc.invalidateQueries({ queryKey: ["probes", "tenant"] });
      } else {
        qc.invalidateQueries({ queryKey: ["probe-tasks"] });
      }
      onClose();
    },
    onError: (err: any) => toast.error(`更新失败: ${err.message}`),
  });

  const handleToggle = (probe: any) => {
    const probeId = probe.id;
    const currentlySelected = selectedIds.includes(probeId);
    if (!currentlySelected && !isProbeSelectable(probe)) return;
    setSelectedIds((prev) =>
      prev.includes(probeId)
        ? prev.filter((id) => id !== probeId)
        : [...prev, probeId],
    );
  };

  const toggleableProbes = filteredProbes.filter((p: any) => isProbeSelectable(p));

  const handleToggleAll = (checked: boolean) => {
    const targetIds = toggleableProbes.map((p: any) => p.id);
    setSelectedIds((prev) => {
      const set = new Set(prev);
      if (checked) {
        targetIds.forEach((id) => set.add(id));
      } else {
        targetIds.forEach((id) => set.delete(id));
      }
      return Array.from(set);
    });
  };

  const selectedInToggleable = toggleableProbes.filter((p: any) =>
    selectedIds.includes(p.id),
  ).length;
  const isAllSelected =
    toggleableProbes.length > 0 && selectedInToggleable === toggleableProbes.length;
  const isIndeterminate = selectedInToggleable > 0 && !isAllSelected;

  return (
    <Dialog open={taskId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[1000px] flex flex-col max-h-[90vh] p-0 gap-0 overflow-hidden">
        <DialogHeader className="p-6 pb-2 border-b border-border bg-background">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-lg">关联探针</DialogTitle>
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4" />
              <Input
                placeholder="搜索探针名称"
                className="pl-8 h-9"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-hidden">
          <div className="h-full flex flex-col">
            <ScrollArea className="flex-1">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[50px]">
                      <Checkbox
                        checked={
                          isIndeterminate ? "indeterminate" : isAllSelected
                        }
                        onCheckedChange={handleToggleAll}
                      />
                    </TableHead>
                    <TableHead>探针名称</TableHead>
                    <TableHead className="w-[80px] text-center">状态</TableHead>
                    {isTenant ? (
                      <>
                        <TableHead className="w-[140px] text-center">区域</TableHead>
                        <TableHead className="w-[110px] text-center">下属任务数</TableHead>
                      </>
                    ) : (
                      <>
                        <TableHead className="w-[120px] text-center">
                          IP地址
                        </TableHead>
                        <TableHead>地址/位置</TableHead>
                        <TableHead className="w-[100px] text-center">
                          下属任务数
                        </TableHead>
                        <TableHead className="w-[100px] text-center">
                          软件版本
                        </TableHead>
                        <TableHead className="w-[160px] ">最后更新时间</TableHead>
                      </>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingProbes || loadingRelation ? (
                    <TableRow>
                      <TableCell colSpan={isTenant ? 5 : 8} className="h-32 text-center">
                        <Loader2 className="mx-auto h-6 w-6 animate-spin" />
                      </TableCell>
                    </TableRow>
                  ) : filteredProbes.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={isTenant ? 5 : 8} className="h-32 text-center">
                        未找到探针
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredProbes.map((probe: any) => {
                      const isOnline = isTenant
                        ? Boolean(probe.online)
                        : probe.status === "online";
                      const selectable = isProbeSelectable(probe);
                      return (
                        <TableRow
                          key={probe.id}
                          className={selectable ? "cursor-pointer" : "opacity-60"}
                          onClick={() => handleToggle(probe)}
                        >
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              checked={selectedIds.includes(probe.id)}
                              disabled={!selectable && !selectedIds.includes(probe.id)}
                              onCheckedChange={() => handleToggle(probe)}
                            />
                          </TableCell>
                          <TableCell className="font-medium text-foreground">
                            <div className="flex items-center gap-2">
                              <span>{probe.name}</span>
                              {!selectable && (
                                <Badge variant="secondary" className="text-[10px]">
                                  不可用
                                </Badge>
                              )}
                              {isTenant && selectable && probe?.executable === false && (
                                <Badge variant="outline" className="text-[10px]">
                                  需升级探针执行
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            {isOnline ? (
                              <Badge
                                variant="outline"
                                className="border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium text-xs px-1.5 py-0 rounded flex items-center justify-center gap-1"
                              >
                                在线
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-destructive/30 bg-destructive/10 text-destructive font-medium text-xs px-1.5 py-0 rounded flex items-center justify-center gap-1"
                              >
                                离线
                              </Badge>
                            )}
                          </TableCell>
                          {isTenant ? (
                            <>
                              <TableCell className="text-sm text-center">
                                {probe.region || "-"}
                              </TableCell>
                              <TableCell className="text-center text-foreground font-medium">
                                {probeTaskCounts[probe.id] || 0}
                              </TableCell>
                            </>
                          ) : (
                            <>
                              <TableCell className="text-sm font-mono text-center">
                                {probe.ip || "-"}
                              </TableCell>
                              <TableCell className="text-sm">
                                {probe.addr || "暂无"}
                              </TableCell>
                              <TableCell className="text-center text-foreground font-medium">
                                {probeTaskCounts[probe.id] || 0}
                              </TableCell>
                              <TableCell className="text-center text-sm font-mono">
                                {probe.version || "-"}
                              </TableCell>
                              <TableCell className="text-xs">
                                {probe.updatedAt
                                  ? dayjs(probe.updatedAt).format(
                                      "YYYY-MM-DD HH:mm:ss",
                                    )
                                  : "-"}
                              </TableCell>
                            </>
                          )}
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </ScrollArea>
          </div>
        </div>

        <DialogFooter className="p-4 border-t flex items-center sm:justify-between">
          <div className="text-xs pl-2 flex items-center gap-3">
            <span>
              已选择 <span className="text-primary">{selectedIds.length}</span> /{" "}
              {filteredProbes.length} 个探针
            </span>
            {isTenant && maxBoundProbes !== undefined && (
              <span className={overLimit ? "text-destructive font-medium" : "text-muted-foreground"}>
                单任务上限 {maxBoundProbes} 个
              </span>
            )}
          </div>
          <div className="flex gap-3">
            <Button
              variant="outline"
              className="px-8"
              onClick={onClose}
              disabled={saveMut.isPending}
            >
              取消
            </Button>
            <Button
              onClick={() => saveMut.mutate(selectedIds)}
              disabled={saveMut.isPending || overLimit}
              className="px-8"
            >
              {saveMut.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              确定
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
