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
import { apiGet, apiPost, apiPut, api } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { Search, Loader2, Tag } from "lucide-react";
import { toast } from "sonner";

interface DimensionSelectModalProps {
  taskId: number | null;
  onClose: () => void;
}

export function DimensionSelectModal({
  taskId,
  onClose,
}: DimensionSelectModalProps) {
  const qc = useQueryClient();
  const { isTenant } = useWorkspace();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Fetch all dimensions
  const { data: dimensions, isLoading: loadingDimensions } = useQuery({
    queryKey: ["dimensions", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/dimensions" : "/dimensions"),
    enabled: taskId !== null,
  });

  // Fetch all task-dimension bindings (admin only)
  const { data: taskDimensions, isLoading: loadingBindings } = useQuery({
    queryKey: ["task-dimensions"],
    queryFn: () => apiGet("/relation/task-dimension"),
    enabled: taskId !== null && !isTenant,
  });

  // Init selection
  useEffect(() => {
    if (taskId === null) {
      setSelectedIds([]);
      setSearchQuery("");
      return;
    }
    if (isTenant) {
      if (Array.isArray(dimensions)) {
        const boundDimIds = dimensions
          .filter((d: any) => Array.isArray(d.taskIds) && d.taskIds.includes(taskId))
          .map((d: any) => Number(d.id));
        setSelectedIds(boundDimIds);
      }
      return;
    }
    if (taskDimensions) {
      const boundDimIds = taskDimensions
        .filter((td: any) => td.taskId === taskId)
        .map((td: any) => td.dimensionId);
      setSelectedIds(boundDimIds);
    }
  }, [taskId, isTenant, dimensions, taskDimensions]);

  const filteredDimensions = useMemo(() => {
    if (!Array.isArray(dimensions)) return [];
    if (!searchQuery.trim()) return dimensions;
    const q = searchQuery.toLowerCase();
    return dimensions.filter(
      (d: any) =>
        d.name?.toLowerCase().includes(q) ||
        (d.description || d.desc)?.toLowerCase().includes(q),
    );
  }, [dimensions, searchQuery]);

  const saveMut = useMutation({
    mutationFn: async (newIds: number[]) => {
      if (!taskId) return;
      if (isTenant) {
        const dimList = Array.isArray(dimensions) ? dimensions : [];
        const oldIds = dimList
          .filter((d: any) => Array.isArray(d.taskIds) && d.taskIds.includes(taskId))
          .map((d: any) => Number(d.id));
        const changedIds = Array.from(
          new Set([
            ...newIds.filter((id) => !oldIds.includes(id)),
            ...oldIds.filter((id: number) => !newIds.includes(id)),
          ]),
        );
        await Promise.all(
          changedIds.map((did) => {
            const dim = dimList.find((d: any) => Number(d.id) === did);
            if (!dim) return Promise.resolve();
            const currentTaskIds: number[] = Array.isArray(dim.taskIds)
              ? dim.taskIds
              : [];
            const nextTaskIds = newIds.includes(did)
              ? Array.from(new Set([...currentTaskIds, taskId]))
              : currentTaskIds.filter((id) => id !== taskId);
            return apiPut(`/tenant/dimensions/${did}`, {
              name: dim.name,
              description: dim.description || "",
              taskIds: nextTaskIds,
            });
          }),
        );
        return;
      }
      const oldIds = taskDimensions
        .filter((td: any) => td.taskId === taskId)
        .map((td: any) => td.dimensionId);

      const toAdd = newIds.filter((id) => !oldIds.includes(id));
      const toDel = oldIds.filter((id: number) => !newIds.includes(id));

      const promises: Promise<any>[] = [];
      toAdd.forEach((did: number) => {
        promises.push(
          apiPost("/relation/task-dimension", { taskId, dimensionId: did }),
        );
      });
      toDel.forEach((did: number) => {
        promises.push(
          api("/relation/task-dimension", {
            method: "DELETE",
            body: JSON.stringify({ taskId, dimensionId: did }),
          }),
        );
      });

      await Promise.all(promises);
    },
    onSuccess: () => {
      toast.success("统计维度已更新");
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      onClose();
    },
    onError: (err: any) => toast.error(`更新失败: ${err.message}`),
  });

  const handleToggle = (dimId: number) => {
    setSelectedIds((prev) =>
      prev.includes(dimId)
        ? prev.filter((id) => id !== dimId)
        : [...prev, dimId],
    );
  };

  const handleToggleAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(filteredDimensions.map((d: any) => d.id));
    } else {
      setSelectedIds([]);
    }
  };

  const isAllSelected =
    filteredDimensions.length > 0 &&
    selectedIds.length === filteredDimensions.length;
  const isIndeterminate =
    selectedIds.length > 0 && selectedIds.length < filteredDimensions.length;

  return (
    <Dialog open={taskId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[500px] flex flex-col max-h-[80vh]">
        <DialogHeader>
          <DialogTitle>设置统计维度</DialogTitle>
          <DialogDescription>
            选择拨测任务所属的统计维度，用于聚合分析。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 flex-1 overflow-hidden min-h-[300px]">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="搜索维度名称..."
              className="pl-8"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="rounded-md border flex-1 flex flex-col overflow-hidden">
            <div className="flex items-center gap-2 p-3 border-b bg-muted/50">
              <Checkbox
                checked={isIndeterminate ? "indeterminate" : isAllSelected}
                onCheckedChange={handleToggleAll}
              />
              <span className="text-sm font-medium">
                {isAllSelected ? "全选" : "全选 (当前可见维度)"}
              </span>
              <span className="text-xs text-muted-foreground ml-auto">
                已选 {selectedIds.length} 项
              </span>
            </div>

            <ScrollArea className="flex-1">
              {loadingDimensions || loadingBindings ? (
                <div className="flex items-center justify-center p-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : filteredDimensions.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  未找到统计维度
                </div>
              ) : (
                <div className="p-2 space-y-1">
                  {filteredDimensions.map((dim: any) => (
                    <div
                      key={dim.id}
                      className="flex items-center gap-3 p-2 rounded hover:bg-muted/50 transition-colors cursor-pointer"
                      onClick={() => handleToggle(dim.id)}
                    >
                      <Checkbox
                        checked={selectedIds.includes(dim.id)}
                        onClick={(e) => e.stopPropagation()}
                        onCheckedChange={() => handleToggle(dim.id)}
                      />
                      <div className="flex flex-col">
                        <span className="text-sm font-medium flex items-center gap-2">
                          {dim.name}
                          <Tag className="h-3 w-3 text-muted-foreground" />
                        </span>
                        <span className="text-xs text-muted-foreground truncate max-w-[400px]">
                          {dim.description || dim.desc || "暂无描述"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={saveMut.isPending}
          >
            取消
          </Button>
          <Button
            onClick={() => saveMut.mutate(selectedIds)}
            disabled={saveMut.isPending}
          >
            {saveMut.isPending && (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            )}
            确认关联
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
