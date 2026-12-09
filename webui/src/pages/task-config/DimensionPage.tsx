import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Pencil,
  Trash2,
  Loader2,
  RotateCw,
  Search,
  Network,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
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
import { apiGet, apiPost, apiPut, apiDelete } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { toast } from "sonner";
import { TablePagination } from "@/components/common/TablePagination";
import { TenantFilter } from "@/components/TenantFilter";
import { useTablePagination } from "@/hooks/use-table-pagination";

export function DimensionPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { isTenant, canWrite } = useWorkspace();
  const [selectedTenant, setSelectedTenant] = useState("");
  const viewingTenant = !isTenant && selectedTenant !== "";
  const editable = canWrite && !viewingTenant;
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingDim, setEditingDim] = useState<any>(null);
  const [formData, setFormData] = useState({
    name: "",
    desc: "",
    taskIds: [] as number[],
  });
  const [searchQuery, setSearchQuery] = useState("");

  const dimensionBase = isTenant ? "/tenant" : viewingTenant ? `/tenants/${selectedTenant}` : "";
  const { data: dimensions, isLoading, error } = useQuery({
    queryKey: ["dimensions", isTenant ? "tenant" : viewingTenant ? selectedTenant : "admin"],
    queryFn: () => apiGet(`${dimensionBase}/dimensions`),
  });
  const { data: tasks = [] } = useQuery({
    queryKey: ["tasks", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/tasks" : "/tasks"),
    enabled: editable,
  });
  const { data: taskDimensions = [] } = useQuery({
    queryKey: ["task-dimensions"],
    queryFn: () => apiGet("/relation/task-dimension"),
    enabled: !isTenant && editable,
  });

  const createMut = useMutation({
    mutationFn: (data: any) =>
      isTenant
        ? apiPost("/tenant/dimensions", {
            name: String(data.name || "").trim(),
            description: String(data.desc || "").trim(),
            taskIds: data.taskIds || [],
          })
        : apiPost("/dimensions", data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      setIsDialogOpen(false);
      resetForm();
      toast.success("维度创建成功");
    },
    onError: (err: any) => toast.error(err?.message || "创建失败"),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) =>
      isTenant
        ? apiPut(`/tenant/dimensions/${id}`, {
            name: String(data.name || "").trim(),
            description: String(data.desc || "").trim(),
            taskIds: data.taskIds || [],
          })
        : apiPut(`/dimensions/${id}`, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      setIsDialogOpen(false);
      resetForm();
      toast.success("维度更新成功");
    },
    onError: (err: any) => toast.error(err?.message || "更新失败"),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) =>
      apiDelete(isTenant ? `/tenant/dimensions/${id}` : `/dimensions/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dimensions"] });
      qc.invalidateQueries({ queryKey: ["task-dimensions"] });
      toast.success("已删除");
    },
    onError: (err: any) => toast.error(err?.message || "删除失败"),
  });

  const resetForm = () => {
    setEditingDim(null);
    setFormData({ name: "", desc: "", taskIds: [] });
  };

  const handleEdit = (dim: any) => {
    const linkedTaskIds = isTenant
      ? (Array.isArray(dim.taskIds) ? dim.taskIds : []).map((id: any) => Number(id))
      : (Array.isArray(taskDimensions) ? taskDimensions : [])
          .filter((rel: any) => rel.dimensionId === dim.id)
          .map((rel: any) => Number(rel.taskId))
          .filter((id: number) => Number.isFinite(id));
    setEditingDim(dim);
    setFormData({
      name: dim.name,
      desc: dim.description || dim.desc || "",
      taskIds: linkedTaskIds,
    });
    setIsDialogOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingDim) {
      updateMut.mutate({ id: editingDim.id, data: formData });
    } else {
      createMut.mutate(formData);
    }
  };

  const filteredDimensions = dimensions?.filter((dim: any) =>
    dim.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );
  const {
    page,
    pageSize,
    total,
    totalPages,
    pagedItems: pagedDimensions,
    setPage,
    setPageSize,
  } = useTablePagination(filteredDimensions || []);

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">{t("dimension.title")}</h2>
        </div>
        <div className="flex items-center space-x-2">
          {!isTenant && (
            <TenantFilter value={selectedTenant} onChange={setSelectedTenant} defaultLabel={t("dimension.platformDimensions")} />
          )}
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search dimensions..."
              className="w-64 pl-8"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                onClick={() =>
                  qc.invalidateQueries({ queryKey: ["dimensions"] })
                }
              >
                <RotateCw className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>刷新</TooltipContent>
          </Tooltip>
          {editable && (
            <Button
              onClick={() => {
                resetForm();
                setIsDialogOpen(true);
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              {t("dimension.newDimension")}
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1">
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("dimension.dimName")}</TableHead>
                <TableHead>{t("dimension.dimDesc")}</TableHead>
                <TableHead className="text-center">
                  {t("dimension.taskCount")}
                </TableHead>
                {editable && (
                  <TableHead className="text-right">
                    {t("common.actions")}
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell
                    colSpan={editable ? 4 : 3}
                    className="h-32 text-center text-muted-foreground"
                  >
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </TableCell>
                </TableRow>
              ) : !filteredDimensions?.length ? (
                <TableRow>
                  <TableCell
                    colSpan={editable ? 4 : 3}
                    className="h-32 text-center text-muted-foreground"
                  >
                    {error ? error.message : t("common.noData")}
                  </TableCell>
                </TableRow>
              ) : (
                pagedDimensions.map((dim: any) => (
                  <TableRow key={dim.id}>
                    <TableCell className="font-medium text-sm">
                      <div className="flex items-center gap-2">
                        <Network className="h-4 w-4 text-muted-foreground" />
                        {dim.name}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[300px] truncate text-muted-foreground text-sm">
                      {dim.description || dim.desc || "-"}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="secondary" className="font-mono">
                        {dim.countTasks ?? (Array.isArray(dim.taskIds) ? dim.taskIds.length : 0)}
                      </Badge>
                    </TableCell>
                    {editable && (
                      <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-muted-foreground hover:text-foreground"
                              onClick={() => handleEdit(dim)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>编辑</TooltipContent>
                        </Tooltip>
                        <AlertDialog>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </AlertDialogTrigger>
                            </TooltipTrigger>
                            <TooltipContent>删除</TooltipContent>
                          </Tooltip>
                          <AlertDialogContent className="sm:max-w-[425px]">
                            <AlertDialogHeader>
                              <AlertDialogTitle>确认删除？</AlertDialogTitle>
                              <AlertDialogDescription>
                                确认删除维度「
                                <span className="font-semibold text-foreground">
                                  {dim.name}
                                </span>
                                」？ 这一操作可能会影响关联的任务数据。
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>取消</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => deleteMut.mutate(dim.id)}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                确认删除
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </TableCell>
                    )}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
        <TablePagination
          className="px-4 py-3"
          page={page}
          pageSize={pageSize}
          total={total}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>
              {editingDim
                ? t("dimension.editDimension")
                : t("dimension.newDimension")}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit}>
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="name">{t("dimension.dimName")}</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  required
                  placeholder="Enter dimension name"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="desc">{t("dimension.dimDesc")}</Label>
                <Input
                  id="desc"
                  value={formData.desc}
                  onChange={(e) =>
                    setFormData({ ...formData, desc: e.target.value })
                  }
                  placeholder="可选描述"
                />
              </div>
              <div className="grid gap-2">
                <Label>绑定任务（可选）</Label>
                <div className="rounded-md border">
                  <ScrollArea className="h-48">
                    <div className="space-y-1 p-2">
                      {(Array.isArray(tasks) ? tasks : []).length === 0 ? (
                        <div className="px-2 py-6 text-center text-sm text-muted-foreground">
                          暂无可绑定任务
                        </div>
                      ) : (
                        (Array.isArray(tasks) ? tasks : []).map((task: any) => (
                          <label
                            key={task.id}
                            className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-muted/60"
                          >
                            <Checkbox
                              checked={formData.taskIds.includes(task.id)}
                              onCheckedChange={(checked) => {
                                setFormData((prev) => ({
                                  ...prev,
                                  taskIds: checked
                                    ? Array.from(
                                        new Set([...prev.taskIds, task.id]),
                                      )
                                    : prev.taskIds.filter(
                                        (id) => id !== task.id,
                                      ),
                                }));
                              }}
                            />
                            <span className="text-sm">
                              {task.name || `任务#${task.id}`}
                              <span className="ml-2 text-xs text-muted-foreground">
                                (#{task.id})
                              </span>
                            </span>
                          </label>
                        ))
                      )}
                    </div>
                  </ScrollArea>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsDialogOpen(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={createMut.isPending || updateMut.isPending}
              >
                {(createMut.isPending || updateMut.isPending) && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                {t("common.confirm")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
