import { useState, useMemo } from "react";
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
import { apiGet, apiPut } from "@/lib/api";
import { queryKeys } from "@/lib/queryKeys";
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
  const { isTenant } = useWorkspace();
  return taskId === null ? null : (
    <ProbeBindingEditor key={`${isTenant}:${taskId}`} taskId={taskId} isTenant={isTenant} onClose={onClose} />
  );
}

function ProbeBindingEditor({ taskId, isTenant, onClose }: {
  taskId: number;
  isTenant: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [draftIds, setDraftIds] = useState<number[] | null>(null);

  const scope = isTenant ? "tenant" : "admin";
  const { data: probes, isLoading: loadingProbes, error: probeError, refetch: retryProbes } = useQuery({
    queryKey: queryKeys.probes.scope(scope),
    queryFn: () => apiGet(isTenant ? "/tenant/probes" : "/prober"),
  });

  const { data: tasks, isLoading: loadingTasks, error: taskError, refetch: retryTasks } = useQuery({
    queryKey: queryKeys.tasks.scope(scope),
    queryFn: () => apiGet(isTenant ? "/tenant/tasks" : "/tasks"),
  });

  const { data: tenantOptions } = useQuery({
    queryKey: queryKeys.taskOptions.scope("tenant"),
    queryFn: () => apiGet<TenantTaskOptions>("/tenant/task-options"),
    enabled: isTenant,
  });

  const currentTask = useMemo(() => {
    if (!Array.isArray(tasks)) return null;
    return tasks.find((t: any) => Number(t.id) === taskId) || null;
  }, [taskId, tasks]);

  const isProbeSelectable = (probe: any) => {
    if (!isTenant) return true;
    return probe?.available !== false;
  };

  const selectedIds: number[] = draftIds ?? currentTask?.probeIds ?? [];
  const readError = probeError || taskError;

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
    (Array.isArray(tasks) ? tasks : []).forEach((task: any) => {
      (Array.isArray(task?.probeIds) ? task.probeIds : []).forEach((pid: number) => {
        counts[pid] = (counts[pid] || 0) + 1;
      });
    });
    return counts;
  }, [tasks]);

  const maxBoundProbes = isTenant ? tenantOptions?.limits?.maxBoundProbesPerTask : undefined;
  const overLimit =
    isTenant && maxBoundProbes !== undefined && selectedIds.length > maxBoundProbes;

  const saveMut = useMutation({
    mutationFn: async (newIds: number[]) => {
      const probeIds = Array.from(new Set(newIds)).sort((a, b) => a - b);
      await apiPut(isTenant ? `/tenant/tasks/${taskId}/probes` : `/task/scheduled/${taskId}/probes`, { probeIds });
    },
    onSuccess: () => {
      toast.success("Probe assignments updated");
      onClose();
    },
    onError: (err: any) => toast.error(`Update failed: ${err.message}`),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: queryKeys.tasks.all() });
      qc.invalidateQueries({ queryKey: queryKeys.probes.all() });
      if (isTenant) qc.invalidateQueries({ queryKey: queryKeys.taskOptions.all() });
    },
  });

  const handleToggle = (probe: any) => {
    const probeId = probe.id;
    const currentlySelected = selectedIds.includes(probeId);
    if (saveMut.isPending || !currentlySelected && !isProbeSelectable(probe)) return;
    setDraftIds(currentlySelected
      ? selectedIds.filter(id => id !== probeId)
      : [...selectedIds, probeId]);
  };

  const toggleableProbes = filteredProbes.filter((p: any) => isProbeSelectable(p));

  const handleToggleAll = (checked: boolean) => {
    const targetIds = toggleableProbes.map((p: any) => p.id);
    const set = new Set(selectedIds);
    if (checked) {
      targetIds.forEach(id => set.add(id));
    } else {
      targetIds.forEach(id => set.delete(id));
    }
    setDraftIds([...set]);
  };

  const selectedInToggleable = toggleableProbes.filter((p: any) =>
    selectedIds.includes(p.id),
  ).length;
  const isAllSelected =
    toggleableProbes.length > 0 && selectedInToggleable === toggleableProbes.length;
  const isIndeterminate = selectedInToggleable > 0 && !isAllSelected;

  return (
    <Dialog open onOpenChange={(open) => !open && !saveMut.isPending && onClose()}>
      <DialogContent className="sm:max-w-[1000px] flex flex-col max-h-[90vh] p-0 gap-0 overflow-hidden">
        <DialogHeader className="p-6 pb-2 border-b border-border bg-background">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-lg">Assign probes</DialogTitle>
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4" />
              <Input
                placeholder="Search probes by name"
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
                        disabled={saveMut.isPending || !currentTask || !!readError}
                        onCheckedChange={handleToggleAll}
                      />
                    </TableHead>
                    <TableHead>Probe name</TableHead>
                    <TableHead className="w-[80px] text-center">Status</TableHead>
                    {isTenant ? (
                      <>
                        <TableHead className="w-[140px] text-center">Region</TableHead>
                        <TableHead className="w-[110px] text-center">Tasks</TableHead>
                      </>
                    ) : (
                      <>
                        <TableHead className="w-[120px] text-center">
                          IP address
                        </TableHead>
                        <TableHead>Location</TableHead>
                        <TableHead className="w-[100px] text-center">
                          Tasks
                        </TableHead>
                        <TableHead className="w-[100px] text-center">
                          Version
                        </TableHead>
                        <TableHead className="w-[160px] ">Last updated</TableHead>
                      </>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingProbes || loadingTasks ? (
                    <TableRow>
                      <TableCell colSpan={isTenant ? 5 : 8} className="h-32 text-center">
                        <Loader2 className="mx-auto h-6 w-6 animate-spin" />
                      </TableCell>
                    </TableRow>
                  ) : readError || !currentTask ? (
                    <TableRow>
                      <TableCell colSpan={isTenant ? 5 : 8} className="h-32 text-center">
                        <span role="alert">{readError?.message || "Task not found"}</span>
                        <Button variant="link" onClick={() => { retryTasks(); retryProbes(); }}>Retry</Button>
                      </TableCell>
                    </TableRow>
                  ) : filteredProbes.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={isTenant ? 5 : 8} className="h-32 text-center">
                        No probes found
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
                              disabled={saveMut.isPending || !selectable && !selectedIds.includes(probe.id)}
                              onCheckedChange={() => handleToggle(probe)}
                            />
                          </TableCell>
                          <TableCell className="font-medium text-foreground">
                            <div className="flex items-center gap-2">
                              <span>{probe.name}</span>
                              {!selectable && (
                                <Badge variant="secondary" className="text-[10px]">
                                  Unavailable
                                </Badge>
                              )}
                              {isTenant && selectable && probe?.executable === false && (
                                <Badge variant="outline" className="text-[10px]">
                                  Probe update required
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
                                Online
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-destructive/30 bg-destructive/10 text-destructive font-medium text-xs px-1.5 py-0 rounded flex items-center justify-center gap-1"
                              >
                                Offline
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
                                {probe.addr || "None"}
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
              Selected: <span className="text-primary">{selectedIds.length}</span> /{" "}
              {filteredProbes.length} probes
            </span>
            {isTenant && maxBoundProbes !== undefined && (
              <span className={overLimit ? "text-destructive font-medium" : "text-muted-foreground"}>
                Limit per task: {maxBoundProbes}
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
              Cancel
            </Button>
            <Button
              onClick={() => saveMut.mutate(selectedIds)}
              disabled={saveMut.isPending || overLimit || !currentTask || !!readError || !probes || draftIds === null}
              className="px-8"
            >
              {saveMut.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Save
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
