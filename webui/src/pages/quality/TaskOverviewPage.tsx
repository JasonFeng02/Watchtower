import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/card";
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
import { useWorkspaceProbes } from "@/hooks/use-workspace-probes";
import { useWorkspaceTasks } from "@/hooks/use-workspace-tasks";
import { useWorkspace } from "@/lib/workspace";
import { getTaskTypeLabel, normalizeTaskType } from "@/lib/taskType";
import {
  alignPointsToTimeline,
  buildAlignedTimeline,
  normalizeLineValue,
  parseCronIntervalMs,
} from "@/lib/line-gap";
import { PerformanceECharts } from "@/components/common/PerformanceECharts";
import {
  Loader2,
  Activity,
  Search,
  RefreshCw,
  LayoutGrid,
  List,
  ChevronRight,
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
import { useMemo, useState, useEffect } from "react";

const AUTO_REFRESH_MS = 10_000;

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

function getTaskTarget(task: any) {
  const raw = task?.params;
  const params =
    typeof raw === "string"
      ? (() => {
          try {
            return JSON.parse(raw);
          } catch {
            return {};
          }
        })()
      : raw || {};
  const taskType = normalizeTaskType(task?.taskType);
  if (taskType === "dns") {
    return params?.domainName || params?.domain || params?.domain_name || params?.url || "-";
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
  if (taskType === "cert") {
    return params?.url || "-";
  }
  return (
    params?.url ||
    params?.target ||
    params?.host ||
    params?.domainName ||
    params?.domain_name ||
    task?.target ||
    "-"
  );
}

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

const TASK_METRIC_ENDPOINT: Record<string, string> = {
  ping: "/stats/raw/ping",
  http: "/stats/http",
  websocket: "/stats/websocket",
  dns: "/stats/dns",
  filedownload: "/stats/filedownload",
  webspeedtest: "/stats/webspeedtest",
  cert: "/stats/cert",
  sql: "/stats/sql",
  mtr: "/stats/mtr",
};

const PRIMARY_LATENCY_FIELD: Record<string, string> = {
  ping: "icmpTime",
  http: "responseTime",
  websocket: "responseTime",
  dns: "dnsTime",
  filedownload: "lastByteTime",
  webspeedtest: "lastByteTime",
  cert: "sslTime",
  sql: "queryTime",
  mtr: "tracertTime",
};

function getTaskMetricEndpoint(taskType: string) {
  return TASK_METRIC_ENDPOINT[normalizeTaskType(taskType)];
}

function normalizeList(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.list)) return data.list;
  if (Array.isArray(data.records)) return data.records;
  if (Array.isArray(data.rows)) return data.rows;
  return [];
}

function pickDefined<T = any>(...values: T[]) {
  return values.find((v) => v !== undefined && v !== null && v !== "") as
    | T
    | undefined;
}

function pickText(...values: any[]) {
  const value = pickDefined(...values);
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text.length > 0 ? text : undefined;
}

function parseTimestampMs(value: any): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1_000_000_000_000 ? value * 1000 : value;
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return 0;
    if (/^\d+$/.test(text)) {
      const num = Number(text);
      if (!Number.isFinite(num)) return 0;
      return num < 1_000_000_000_000 ? num * 1000 : num;
    }
    const normalized = text.includes(" ") ? text.replace(" ", "T") : text;
    const ts = dayjs(normalized).valueOf();
    if (Number.isFinite(ts)) return ts;
    const fallback = Date.parse(normalized);
    return Number.isFinite(fallback) ? fallback : 0;
  }
  return 0;
}

function getRowTaskProbeId(row: any) {
  return pickText(
    row?.taskProbeId,
    row?.task_probe_id,
    row?.taskProbeID,
    row?.taskprobeid,
    row?.task_probe_relation_id,
  );
}

function getRowProbeId(row: any) {
  return pickText(
    row?.probeId,
    row?.probe_id,
    row?.probeID,
    row?.probeid,
    row?.proberId,
    row?.prober_id,
    row?.probe?.id,
  );
}

function getProbeName(probe: any, probeId?: string) {
  return (
    pickText(
      probe?.name,
      probe?.probeName,
      probe?.probe_name,
      probe?.displayName,
      probe?.display_name,
    ) || (probeId ? `探针-${probeId}` : "-")
  );
}

function toNumeric(value: any): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string") {
    const text = value.trim();
    if (/^-?\d+(\.\d+)?$/.test(text)) {
      const parsed = Number(text);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

function TaskHealthCard({
  task,
  tenantId,
  probeMap,
  probeTaskMap,
}: {
  task: any;
  tenantId: string;
  probeMap: Map<string, any>;
  probeTaskMap: Map<string, any>;
}) {
  const navigate = useNavigate();
  const { isTenant, routePrefix } = useWorkspace();
  const taskType = normalizeTaskType(task?.taskType);
  const metricEndpoint = isTenant
    ? taskType
      ? `/tenant/observability/logs/${taskType}`
      : undefined
    : getTaskMetricEndpoint(taskType);

  const end = dayjs().valueOf();
  const start = dayjs().subtract(24, "hour").valueOf();
  const {
    data: rawMetricsData,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["task-health-raw", isTenant ? "tenant" : "admin", task.id, taskType, tenantId],
    queryFn: () =>
      apiGet(metricEndpoint as string, {
        taskId: task.id,
        ...(tenantId ? { tenantId } : {}),
        start,
        end,
        page: 1,
        pageSize: 500,
      }),
    enabled: !!metricEndpoint,
    refetchInterval: AUTO_REFRESH_MS,
  });

  const rows = useMemo(() => {
    const list = normalizeList((rawMetricsData as any)?.items ?? rawMetricsData);
    return [...list].sort((a, b) => {
      const ta = parseTimestampMs(a?.timestamp);
      const tb = parseTimestampMs(b?.timestamp);
      return ta - tb;
    });
  }, [rawMetricsData]);

  const normalizedRows = useMemo(() => {
    return rows.map((row: any) => {
      const taskProbeId = getRowTaskProbeId(row);
      const rel = taskProbeId ? probeTaskMap.get(taskProbeId) : undefined;
      const probeId = pickText(getRowProbeId(row), rel?.probeId, rel?.probe_id) || "-";
      const probe = probeMap.get(probeId);
      const probeName =
        getProbeName(probe, probeId) ||
        pickText(row?.probeName, row?.probe_name, row?.proberName, row?.prober_name) ||
        "-";

      return {
        ...row,
        __probeId: probeId,
        __probeName: probeName,
        __timestampMs: parseTimestampMs(row?.timestamp),
      };
    });
  }, [probeMap, probeTaskMap, rows]);

  const coreMetricField = useMemo(() => {
    const preferred = PRIMARY_LATENCY_FIELD[taskType];
    if (
      preferred &&
      normalizedRows.some((row: any) => toNumeric(row?.[preferred]) !== undefined)
    ) {
      return preferred;
    }

    const dynamic = new Set<string>();
    normalizedRows.forEach((row: any) => {
      Object.keys(row || {}).forEach((key) => {
        if (key === "timestamp" || key === "taskId" || key === "probeId" || key === "taskProbeId") return;
        if (key.startsWith("__")) return;
        if (toNumeric(row?.[key]) !== undefined) {
          dynamic.add(key);
        }
      });
    });
    return Array.from(dynamic)[0] || preferred || "responseTime";
  }, [normalizedRows, taskType]);

  const chartProbeIds = useMemo(() => {
    const set = new Set<string>();
    normalizedRows.forEach((row: any) => {
      const probeId = String(row?.__probeId ?? "").trim();
      if (probeId && probeId !== "-") {
        set.add(probeId);
      }
    });
    return Array.from(set).sort((a, b) => Number(a) - Number(b));
  }, [normalizedRows]);

  const hasAnyData =
    chartProbeIds.length > 0 &&
    normalizedRows.some((row: any) => Number.isFinite(Number(row?.__timestampMs || 0)) && Number(row?.__timestampMs || 0) > 0);
  const expectedIntervalMs = parseCronIntervalMs(task?.cron);
  const alignedTime = useMemo(() => {
    const timestamps = normalizedRows
      .map((row: any) => Number(row?.__timestampMs || 0))
      .filter((ts) => Number.isFinite(ts) && ts > 0);
    return buildAlignedTimeline(timestamps, expectedIntervalMs);
  }, [expectedIntervalMs, normalizedRows]);

  const chartOption = {
    animation: false,
    grid: { left: 42, right: 14, top: 20, bottom: 26 },
    legend: {
      show: false,
    },
    xAxis: {
      type: "time",
      axisLabel: {
        color: "#999",
        fontSize: 10,
        formatter: (value: number) => dayjs(value).format("HH:mm:ss"),
      },
      axisLine: { lineStyle: { color: "#eee" } },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      axisLabel: { color: "#999", fontSize: 10 },
      splitLine: { lineStyle: { color: "#f0f0f0" } },
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: "rgba(255, 255, 255, 0.95)",
      borderColor: "#eee",
      borderWidth: 1,
      textStyle: { color: "#666", fontSize: 12 },
      formatter: (params: any) => {
        if (!Array.isArray(params) || params.length === 0) return "";
        const axisValue = Number(params[0]?.axisValue);
        const axisLabel = Number.isFinite(axisValue)
          ? dayjs(axisValue).format("MM-DD HH:mm:ss")
          : params[0]?.axisValueLabel || "-";
        const lines = [`<b>${axisLabel}</b>`];
        params.forEach((p: any) => {
          const rawValue = Array.isArray(p.value) ? p.value[1] : p.value;
          const value = rawValue ?? "-";
          lines.push(`${p.marker}${p.seriesName}: ${value}`);
        });
        return lines.join("<br/>");
      },
    },
    series: chartProbeIds.map((probeId) => {
      const points: Array<[number, number | null]> = [];
      normalizedRows.forEach((row: any) => {
        if (String(row?.__probeId) !== probeId) return;
        const ts = Number(row?.__timestampMs || 0);
        if (!Number.isFinite(ts) || ts <= 0) return;
        const value = normalizeLineValue(toNumeric(row?.[coreMetricField]), {
          disconnected: Number(row?.resultCode) !== 2400,
        });
        points.push([ts, value]);
      });
      const seriesPoints = alignPointsToTimeline(
        points,
        alignedTime.timeline,
        alignedTime.intervalMs,
        alignedTime.anchorTs,
      );
      return {
        name: getProbeName(probeMap.get(probeId), probeId),
        type: "line",
        smooth: true,
        connectNulls: false,
        symbol: "none",
        showSymbol: false,
        data: seriesPoints,
      };
    }),
  };

  return (
    <Card
      className="group cursor-pointer"
      onClick={() =>
        navigate({ to: `${routePrefix}/task-detail` as any, search: { id: task.id } as any })
      }
    >
      <CardHeader className="space-y-0 p-4 pb-2">
        <div className="flex items-start justify-between">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="truncate text-sm font-semibold text-foreground">
              {task.name}
            </span>
            {getTypeBadge(task.taskType)}
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <div className="mt-3">
          <div className="h-[180px] w-full">
            {isLoading ? (
              <div className="flex h-full items-center justify-center">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              </div>
            ) : !metricEndpoint ? (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                当前任务类型暂无日志查询接口
              </div>
            ) : isError || !hasAnyData ? (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                暂无监控数据
              </div>
            ) : (
              <PerformanceECharts
                option={chartOption}
                style={{ height: "100%", width: "100%" }}
                lttbThreshold={400}
                disableLineSampling
                opts={{ renderer: "canvas" }}
              />
            )}
          </div>
        </div>
      </CardContent>
    </Card>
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
  const { data: probesData } = useWorkspaceProbes(isTenant, tenantId, AUTO_REFRESH_MS);
  const { data: probeTasksData = [] } = useQuery({
    queryKey: ["probe-tasks"],
    queryFn: () => apiGet("/relation/prober-task"),
    enabled: !isTenant,
    refetchInterval: AUTO_REFRESH_MS,
  });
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

  const probeMap = useMemo(() => {
    const map = new Map<string, any>();
    normalizeList(probesData).forEach((probe: any) => {
      if (probe?.id !== undefined && probe?.id !== null) {
        map.set(String(probe.id), probe);
      }
    });
    return map;
  }, [probesData]);

  const probeTaskMap = useMemo(() => {
    const map = new Map<string, any>();
    normalizeList(probeTasksData).forEach((rel: any) => {
      if (rel?.id !== undefined && rel?.id !== null) {
        map.set(String(rel.id), rel);
      }
    });
    return map;
  }, [probeTasksData]);

  const taskList = useMemo(() => normalizeList(tasks), [tasks]);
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
            onClick={() => refetch()}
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
                <TaskHealthCard
                  key={task.id}
                  task={task}
                  tenantId={tenantId}
                  probeMap={probeMap}
                  probeTaskMap={probeTaskMap}
                />
              ))}
            </div>
          )}
        </ScrollArea>
      </div>
    </div>
  );
}
