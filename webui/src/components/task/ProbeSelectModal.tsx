import React, { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { apiGet, apiPost, api } from "@/lib/api";
import { Search, Loader2, CheckCircle2, XCircle } from "lucide-react";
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
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Fetch all probes
  const { data: probes, isLoading: loadingProbes } = useQuery({
    queryKey: ["probes"],
    queryFn: () => apiGet("/prober"),
    enabled: taskId !== null,
  });

  // Fetch all probe-task bindings
  const { data: probeTasks, isLoading: loadingBindings } = useQuery({
    queryKey: ["probe-tasks"],
    queryFn: () => apiGet("/relation/prober-task"),
    enabled: taskId !== null,
  });

  // Init selection
  useEffect(() => {
    if (taskId !== null && probeTasks) {
      const boundProbeIds = probeTasks
        .filter((pt: any) => pt.taskId === taskId)
        .map((pt: any) => pt.probeId);
      setSelectedIds(boundProbeIds);
    } else if (taskId === null) {
      setSelectedIds([]);
      setSearchQuery("");
    }
  }, [taskId, probeTasks]);

  const filteredProbes = useMemo(() => {
    if (!Array.isArray(probes)) return [];
    if (!searchQuery.trim()) return probes;
    const q = searchQuery.toLowerCase();
    return probes.filter(
      (p: any) =>
        p.name.toLowerCase().includes(q) || p.ip?.toLowerCase().includes(q),
    );
  }, [probes, searchQuery]);

  const probeTaskCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    if (Array.isArray(probeTasks)) {
      probeTasks.forEach((pt: any) => {
        counts[pt.probeId] = (counts[pt.probeId] || 0) + 1;
      });
    }
    return counts;
  }, [probeTasks]);

  const saveMut = useMutation({
    mutationFn: async (newIds: number[]) => {
      if (!taskId) return;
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
      qc.invalidateQueries({ queryKey: ["probe-tasks"] });
      // Notify probes if needed? Old project called notifySyncTasks here.
      // We'll trust backend or skip for now if not strictly required, since WatchTower usually polls or we can add it later.
      onClose();
    },
    onError: (err: any) => toast.error(`更新失败: ${err.message}`),
  });

  const handleToggle = (probeId: number) => {
    setSelectedIds((prev) =>
      prev.includes(probeId)
        ? prev.filter((id) => id !== probeId)
        : [...prev, probeId],
    );
  };

  const handleToggleAll = (checked: boolean) => {
    const filteredIds = filteredProbes.map((p: any) => p.id);
    setSelectedIds((prev) => {
      const set = new Set(prev);
      if (checked) {
        filteredIds.forEach((id) => set.add(id));
      } else {
        filteredIds.forEach((id) => set.delete(id));
      }
      return Array.from(set);
    });
  };

  const selectedInFiltered = filteredProbes.filter((p: any) =>
    selectedIds.includes(p.id),
  ).length;
  const isAllSelected =
    filteredProbes.length > 0 && selectedInFiltered === filteredProbes.length;
  const isIndeterminate = selectedInFiltered > 0 && !isAllSelected;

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
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingProbes || loadingBindings ? (
                    <TableRow>
                      <TableCell colSpan={8} className="h-32 text-center">
                        <Loader2 className="mx-auto h-6 w-6 animate-spin" />
                      </TableCell>
                    </TableRow>
                  ) : filteredProbes.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="h-32 text-center">
                        未找到探针
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredProbes.map((probe: any) => {
                      const isOnline = probe.status === "online";
                      return (
                        <TableRow
                          key={probe.id}
                          className="cursor-pointer"
                          onClick={() => handleToggle(probe.id)}
                        >
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              checked={selectedIds.includes(probe.id)}
                              onCheckedChange={() => handleToggle(probe.id)}
                            />
                          </TableCell>
                          <TableCell className="font-medium text-foreground">
                            {probe.name}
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
          <div className="text-xs pl-2">
            已选择 <span className="text-primary">{selectedIds.length}</span> /{" "}
            {filteredProbes.length} 个探针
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
              disabled={saveMut.isPending}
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
