import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiGet } from "@/lib/api";
import { TenantFilter } from "@/components/TenantFilter";
import { useWorkspaceTasks } from "@/hooks/use-workspace-tasks";
import { useWorkspace } from "@/lib/workspace";
import { getTaskTypeLabel, normalizeTaskType } from "@/lib/taskType";
import { getTaskTarget, normalizeList } from "@/lib/data-utils";
import { TaskSparklineCard, useTaskSparklines, useVisibleIds } from "@/components/quality/TaskSparkline";
import {
  Loader2,
  Activity,
  Search,
  RefreshCw,
  LayoutGrid,
  List,
  Eye,
  Wifi,
  Globe,
  Database,
  Monitor,
  Route,
  Download,
  Shield,
  Search as DnsIcon,
} from "lucide-react";
import dayjs from "dayjs";
import { useCallback, useMemo, useState, useEffect } from "react";

const AUTO_REFRESH_MS = 30_000;
const SPARKLINE_HOURS = 24;

const TASK_TYPE_ORDER = [
  "ping",
  "http",
  "websocket",
  "dns",
  "filedownload",
  "webspeedtest",
  "cert",
  "sql",
  "mtr",
] as const;

const TASK_TYPE_META: Record<string, { label: string; icon: any }> = {
  ping: { label: "Ping", icon: Wifi },
  http: { label: "HTTP", icon: Globe },
  websocket: { label: "WebSocket", icon: Globe },
  dns: { label: "DNS", icon: DnsIcon },
  filedownload: { label: "FileDownload", icon: Download },
  webspeedtest: { label: "WebSpeedTest", icon: Monitor },
  cert: { label: "Cert", icon: Shield },
  sql: { label: "SQL", icon: Database },
  mtr: { label: "MTR", icon: Route },
};

function getTypeBadge(type: string) {
  const normalized = normalizeTaskType(type);
  const meta = TASK_TYPE_META[normalized];
  if (!meta) {
    return (
      <Badge variant="outline" className="gap-1 font-normal">
        {getTaskTypeLabel(type)}
      </Badge>
    );
  }
  const Icon = meta.icon;
  return (
    <Badge variant="outline" className="gap-1 font-normal">
      <Icon className="h-3 w-3" /> {meta.label}
    </Badge>
  );
}

export function TaskOverviewPage() {
  const navigate = useNavigate();
  const { isAdmin, isTenant, routePrefix } = useWorkspace();
  const [tenantId, setTenantId] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "card">("card");
  const [searchText, setSearchText] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [dimensionFilter, setDimensionFilter] = useState("all");

  const { data: tasks, isLoading, refetch } = useWorkspaceTasks(isTenant, tenantId, AUTO_REFRESH_MS);
  const { data: dimensions = [], isLoading: dimensionsLoading } = useQuery({
    queryKey: ["dimensions", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/dimensions" : "/dimensions"),
    refetchInterval: AUTO_REFRESH_MS,
  });
  const { data: adminTaskDimensions = [], isLoading: taskDimensionsLoading } = useQuery({
    queryKey: ["task-dimensions"],
    queryFn: () => apiGet("/relation/task-dimension"),
    enabled: !isTenant,
    refetchInterval: AUTO_REFRESH_MS,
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

  const taskList = useMemo(() => normalizeList(tasks), [tasks]);
  const { visible, register } = useVisibleIds();
  const sparklines = useTaskSparklines(visible, {
    scope: isTenant ? "tenant" : "admin",
    isTenant,
    hours: SPARKLINE_HOURS,
  });
  const openTask = useCallback(
    (taskId: number) => navigate({ to: `${routePrefix}/task-detail` as any, search: { id: taskId } as any }),
    [navigate, routePrefix],
  );
  const dimensionOptions = useMemo(() => {
    const options = normalizeList(dimensions);
    if (!tenantId) return options;
    const taskIds = new Set(taskList.map((task) => Number(task.id)));
    const dimensionIds = new Set(normalizeList(taskDimensions)
      .filter((rel) => taskIds.has(Number(rel.taskId)))
      .map((rel) => Number(rel.dimensionId)));
    return options.filter((dim) => dimensionIds.has(Number(dim.id)));
  }, [dimensions, taskDimensions, taskList, tenantId]);
  const taskTypeOptions = useMemo(() => {
    const typeSet = new Set<string>();
    taskList.forEach((task: any) => {
      const type = normalizeTaskType(task?.taskType);
      if (type) typeSet.add(type);
    });
    const ordered = TASK_TYPE_ORDER.filter((type) => typeSet.has(type));
    const extra = Array.from(typeSet)
      .filter((type) => !TASK_TYPE_ORDER.includes(type as any))
      .sort();
    return [...ordered, ...extra];
  }, [taskList]);

  useEffect(() => {
    if (!isLoading && typeFilter !== "all" && !taskTypeOptions.includes(typeFilter)) {
      setTypeFilter("all");
    }
  }, [isLoading, taskTypeOptions, typeFilter]);

  useEffect(() => {
    if (isLoading || dimensionsLoading || taskDimensionsLoading || dimensionFilter === "all") return;
    if (!dimensionOptions.some((dimension) => String(dimension.id) === dimensionFilter)) {
      setDimensionFilter("all");
    }
  }, [dimensionFilter, dimensionOptions, dimensionsLoading, isLoading, taskDimensionsLoading]);

  const filteredTasks =
    taskList.filter((task: any) => {
      const taskName = String(task?.name || "");
      const matchesSearch = taskName
        .toLowerCase()
        .includes(searchText.toLowerCase());
      const matchesType =
        typeFilter === "all" || normalizeTaskType(task?.taskType) === typeFilter;
      const matchesDimension =
        dimensionFilter === "all" ||
        (Array.isArray(taskDimensions) ? taskDimensions : []).some(
          (rel: any) =>
            Number(rel.taskId) === Number(task?.id) &&
            Number(rel.dimensionId) === Number(dimensionFilter),
        );
      return matchesSearch && matchesType && matchesDimension;
    });

  return (
    <div className="page-shell overflow-hidden">
      <div className="page-header shrink-0 gap-3">
        <h2 className="page-title shrink-0 leading-9">任务概览</h2>

        <div className="page-toolbar min-w-0 flex-1 justify-end gap-3">
          <div className="flex items-center rounded-md border bg-muted/30 p-0.5">
            <Button
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="sm"
              className="h-8 rounded-[4px] px-3"
              onClick={() => setViewMode("list")}
            >
              <List className="mr-1.5 h-4 w-4" /> 列表
            </Button>
            <Button
              variant={viewMode === "card" ? "secondary" : "ghost"}
              size="sm"
              className="h-8 rounded-[4px] px-3"
              onClick={() => setViewMode("card")}
            >
              <LayoutGrid className="mr-1.5 h-4 w-4" /> 卡片图
            </Button>
          </div>

          <div className="relative min-w-[200px] flex-1 md:max-w-[280px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="搜索任务"
              className="h-9 pl-9"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>

          {isAdmin && <TenantFilter value={tenantId} onChange={setTenantId} />}
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="h-9 w-[120px]">
              <SelectValue placeholder="类型" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部类型</SelectItem>
              {taskTypeOptions.map((type) => (
                <SelectItem key={type} value={type}>
                  {getTaskTypeLabel(type)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={dimensionFilter} onValueChange={setDimensionFilter}>
            <SelectTrigger className="h-9 w-[140px]">
              <SelectValue placeholder="维度" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部维度</SelectItem>
              {dimensionOptions.map((dim: any) => (
                <SelectItem key={dim.id} value={String(dim.id)}>
                  {dim.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 px-3"
            onClick={() => { refetch(); sparklines.refetch(); }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <ScrollArea className="h-full pr-4">
          {isLoading ? (
            <div className="flex h-64 items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredTasks.length === 0 ? (
            <Card className="flex h-64 flex-col items-center justify-center border-dashed p-8 text-center">
              <Activity className="mb-4 h-10 w-10 text-muted-foreground" />
              <h3 className="text-lg font-medium text-foreground">暂无任务</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                没有找到符合条件的任务
              </p>
            </Card>
          ) : viewMode === "list" ? (
            <Card className="overflow-x-auto">
              <Table className="min-w-max">
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-nowrap">任务名称</TableHead>
                    <TableHead className="whitespace-nowrap">类型</TableHead>
                    <TableHead className="whitespace-nowrap">状态</TableHead>
                    <TableHead className="whitespace-nowrap">目标地址</TableHead>
                    <TableHead className="whitespace-nowrap">更新时间</TableHead>
                    <TableHead className="whitespace-nowrap text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTasks.map((task: any) => (
                    <TableRow key={task.id}>
                      <TableCell className="font-medium whitespace-nowrap">
                        {task.name || "-"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {getTypeBadge(task.taskType)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge variant={task?.enabled === false ? "outline" : "default"}>
                          {task?.enabled === false ? "禁用" : "启用"}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[420px] truncate whitespace-nowrap text-muted-foreground" title={getTaskTarget(task)}>
                        {getTaskTarget(task)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {task?.updatedAt
                          ? dayjs(task.updatedAt).format("YYYY-MM-DD HH:mm")
                          : "-"}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="gap-1"
                          onClick={() =>
                            navigate({
                              to: `${routePrefix}/task-detail` as any,
                              search: { id: task.id } as any,
                            })
                          }
                        >
                          <Eye className="h-4 w-4" />
                          查看
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          ) : (
            <div
              className="grid grid-cols-1 gap-4 auto-rows-max pb-6 md:grid-cols-2 xl:grid-cols-3"
            >
              {filteredTasks.map((task: any) => (
                <TaskSparklineCard
                  key={task.id}
                  id={String(task.id)}
                  register={register}
                  title={task.name}
                  badge={getTypeBadge(task.taskType)}
                  points={sparklines.series[String(task.id)]}
                  isError={sparklines.isError}
                  hoursLabel="24h"
                  onOpen={() => openTask(task.id)}
                />
              ))}
            </div>
          )}
        </ScrollArea>
      </div>
    </div>
  );
}
