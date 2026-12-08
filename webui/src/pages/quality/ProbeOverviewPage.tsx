import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import {
  Activity,
  ChevronRight,
  Cpu,
  Database,
  Download,
  Globe,
  Loader2,
  Monitor,
  RefreshCw,
  Route,
  Search,
  Search as DnsIcon,
  Shield,
  Wifi,
} from "lucide-react";

import { PerformanceECharts } from "@/components/common/PerformanceECharts";
import { TenantFilter } from "@/components/TenantFilter";
import { useWorkspaceProbes } from "@/hooks/use-workspace-probes";
import { useWorkspaceTasks } from "@/hooks/use-workspace-tasks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiGet } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import {
  alignPointsToTimeline,
  buildAlignedTimeline,
  normalizeLineValue,
  parseCronIntervalMs,
} from "@/lib/line-gap";
import { getTaskTypeLabel, normalizeTaskType } from "@/lib/taskType";
import { useThemeStore } from "@/stores";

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

const TASK_TYPE_META: Record<
  string,
  { label: string; icon: any; color: string }
> = {
  ping: { label: "Ping", icon: Wifi, color: "#2563eb" },
  http: { label: "HTTP", icon: Globe, color: "#059669" },
  websocket: { label: "WebSocket", icon: Globe, color: "#0d9488" },
  dns: { label: "DNS", icon: DnsIcon, color: "#d97706" },
  filedownload: { label: "FileDownload", icon: Download, color: "#ea580c" },
  webspeedtest: { label: "WebSpeedTest", icon: Monitor, color: "#0891b2" },
  cert: { label: "Cert", icon: Shield, color: "#64748b" },
  sql: { label: "SQL", icon: Database, color: "#4338ca" },
  mtr: { label: "MTR", icon: Route, color: "#0f766e" },
};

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

const DEFAULT_PAGE_SIZE = 2000;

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

function getTaskMetricEndpoint(taskType: string) {
  return TASK_METRIC_ENDPOINT[normalizeTaskType(taskType)];
}

function getRelationProbeId(rel: any) {
  return pickText(rel?.probeId, rel?.probe_id, rel?.proberId, rel?.prober_id);
}

function getRelationTaskId(rel: any) {
  return pickText(rel?.taskId, rel?.task_id);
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
  if (taskType === "filedownload" || taskType === "cert") {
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

function getFieldLabel(t: (key: string) => string, field: string) {
  const key = `alert.fields.${field}`;
  const translated = t(key);
  return translated === key ? field : translated;
}

async function fetchPagedRows(
  endpoint: string,
  baseParams: Record<string, string | number>,
  fetchAllPages: boolean,
  isTenant = false,
) {
  if (fetchAllPages && !isTenant) {
    return apiGet(endpoint, {
      ...baseParams,
      all: 1,
    });
  }

  const pageSize = isTenant ? 500 : DEFAULT_PAGE_SIZE;
  const firstResp = await apiGet(endpoint, {
    ...baseParams,
    page: 1,
    pageSize,
  });
  const firstItems = normalizeList((firstResp as any)?.items ?? firstResp);
  return {
    ...(typeof firstResp === "object" && firstResp ? firstResp : {}),
    items: firstItems,
    total: Number((firstResp as any)?.total || firstItems.length),
    page: Number((firstResp as any)?.page || 1),
    pageSize: Number((firstResp as any)?.pageSize || pageSize),
  };
}

function getTimeRangeHours(range: "1h" | "6h" | "24h") {
  if (range === "1h") return 1;
  if (range === "6h") return 6;
  return 24;
}

function ProbeTaskTrendCard({
  task,
  probe,
  tenantId,
  timeRange,
  refetchInterval,
}: {
  task: any;
  probe: any;
  tenantId: string;
  timeRange: "1h" | "6h" | "24h";
  refetchInterval: number | false;
}) {
  const { t } = useTranslation();
  const { theme } = useThemeStore();
  const { isTenant, routePrefix } = useWorkspace();
  const navigate = useNavigate();
  const isDark = theme === "dark";
  const taskType = normalizeTaskType(task?.taskType);
  const metricEndpoint = isTenant
    ? taskType
      ? `/tenant/observability/logs/${taskType}`
      : undefined
    : getTaskMetricEndpoint(taskType);
  const chartColor = TASK_TYPE_META[taskType]?.color || "#2563eb";
  const hours = getTimeRangeHours(timeRange);

  const {
    data: rawMetricsData,
    isLoading,
    isError,
  } = useQuery({
    queryKey: [
      "probe-task-trend",
      isTenant ? "tenant" : "admin",
      String(probe?.id ?? ""),
      String(task?.id ?? ""),
      taskType,
      timeRange,
      tenantId,
    ],
    queryFn: () => {
      const end = dayjs().valueOf();
      const start = dayjs(end).subtract(hours, "hour").valueOf();
      return fetchPagedRows(
        metricEndpoint as string,
        {
          taskId: task.id,
          probeId: probe.id,
          ...(tenantId ? { tenantId } : {}),
          start,
          end,
        },
        timeRange !== "1h",
        isTenant,
      );
    },
    enabled: !!metricEndpoint && !!task?.id && !!probe?.id,
    refetchInterval,
  });

  const rows = useMemo(() => {
    const list = normalizeList((rawMetricsData as any)?.items ?? rawMetricsData);
    return [...list]
      .map((row: any) => ({
        ...row,
        __timestampMs: parseTimestampMs(row?.timestamp),
      }))
      .sort((a, b) => Number(a?.__timestampMs || 0) - Number(b?.__timestampMs || 0));
  }, [rawMetricsData]);

  const coreMetricField = useMemo(() => {
    const preferred = PRIMARY_LATENCY_FIELD[taskType];
    if (
      preferred &&
      rows.some((row: any) => toNumeric(row?.[preferred]) !== undefined)
    ) {
      return preferred;
    }

    const dynamic = new Set<string>();
    rows.forEach((row: any) => {
      Object.keys(row || {}).forEach((key) => {
        if (key === "timestamp" || key === "taskId" || key === "probeId" || key === "taskProbeId") {
          return;
        }
        if (key.startsWith("__")) return;
        if (key === "resultCode") return;
        if (toNumeric(row?.[key]) !== undefined) {
          dynamic.add(key);
        }
      });
    });
    return Array.from(dynamic)[0] || preferred || "responseTime";
  }, [rows, taskType]);

  const expectedIntervalMs = parseCronIntervalMs(task?.cron);
  const rawPoints = useMemo(() => {
    return rows
      .map((row: any) => {
        const ts = Number(row?.__timestampMs || 0);
        if (!Number.isFinite(ts) || ts <= 0) return null;
        const value = normalizeLineValue(toNumeric(row?.[coreMetricField]), {
          disconnected: Number(row?.resultCode) !== 2400,
        });
        return [ts, value] as [number, number | null];
      })
      .filter((point): point is [number, number | null] => Array.isArray(point));
  }, [coreMetricField, rows]);

  const alignedTime = useMemo(() => {
    const timestamps = rawPoints
      .map(([ts]) => ts)
      .filter((ts) => Number.isFinite(ts) && ts > 0);
    return buildAlignedTimeline(timestamps, expectedIntervalMs);
  }, [expectedIntervalMs, rawPoints]);

  const chartPoints = useMemo(() => {
    return alignPointsToTimeline(
      rawPoints,
      alignedTime.timeline,
      alignedTime.intervalMs,
      alignedTime.anchorTs,
    );
  }, [
    alignedTime.anchorTs,
    alignedTime.intervalMs,
    alignedTime.timeline,
    rawPoints,
  ]);

  const latestPoint = useMemo(() => {
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      const ts = Number(rows[i]?.__timestampMs || 0);
      if (ts > 0) return rows[i];
    }
    return undefined;
  }, [rows]);

  const latestTimestamp = Number(latestPoint?.__timestampMs || 0);
  const metricLabel = getFieldLabel(t, coreMetricField);
  const timeRangeLabel = t(`probeOverview.${timeRange}`);
  const hasAnyData = chartPoints.some((point) => point[1] !== null);

  const chartOption = useMemo(
    () => ({
      animation: false,
      grid: { left: 42, right: 14, top: 20, bottom: 26 },
      xAxis: {
        type: "time",
        axisLabel: {
          color: isDark ? "#a1a1aa" : "#71717a",
          fontSize: 10,
          formatter: (value: number) => dayjs(value).format("HH:mm:ss"),
        },
        axisLine: {
          lineStyle: { color: isDark ? "#3f3f46" : "#e4e4e7" },
        },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        axisLabel: {
          color: isDark ? "#a1a1aa" : "#71717a",
          fontSize: 10,
        },
        splitLine: {
          lineStyle: { color: isDark ? "#27272a" : "#f4f4f5" },
        },
      },
      tooltip: {
        trigger: "axis",
        backgroundColor: isDark ? "rgba(24, 24, 27, 0.96)" : "rgba(255, 255, 255, 0.96)",
        borderColor: isDark ? "#3f3f46" : "#e4e4e7",
        borderWidth: 1,
        textStyle: { color: isDark ? "#f4f4f5" : "#18181b", fontSize: 12 },
        formatter: (params: any) => {
          if (!Array.isArray(params) || params.length === 0) return "";
          const axisValue = Number(params[0]?.axisValue);
          const axisLabel = Number.isFinite(axisValue)
            ? dayjs(axisValue).format("MM-DD HH:mm:ss")
            : params[0]?.axisValueLabel || "-";
          const rawValue = Array.isArray(params[0]?.value)
            ? params[0].value[1]
            : params[0]?.value;
          return [`<b>${axisLabel}</b>`, `${params[0]?.marker}${metricLabel}: ${rawValue ?? "-"}`].join("<br/>");
        },
      },
      series: [
        {
          name: metricLabel,
          type: "line",
          smooth: true,
          connectNulls: false,
          symbol: "none",
          showSymbol: false,
          lineStyle: { width: 2, color: chartColor },
          itemStyle: { color: chartColor },
          areaStyle: {
            color: isDark
              ? `${chartColor}22`
              : `${chartColor}16`,
          },
          data: chartPoints,
        },
      ],
    }),
    [chartColor, chartPoints, isDark, metricLabel],
  );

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
              {task?.name || "-"}
            </span>
            {getTypeBadge(task?.taskType)}
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </div>

      </CardHeader>

      <CardContent className="px-4 pb-4">
        <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>
            {metricLabel}
          </span>
          <span>
            {latestTimestamp > 0 ? dayjs(latestTimestamp).format("MM-DD HH:mm:ss") : timeRangeLabel}
          </span>
        </div>

        <div className="h-[180px] w-full">
          {isLoading ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          ) : !metricEndpoint ? (
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
              {t("probeOverview.noEndpoint")}
            </div>
          ) : isError || !hasAnyData ? (
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
              {t("probeOverview.noMetricData")}
            </div>
          ) : (
            <PerformanceECharts
              option={chartOption}
              style={{ height: "100%", width: "100%" }}
              lttbThreshold={500}
              disableLineSampling
              opts={{ renderer: "canvas" }}
              theme={isDark ? "dark" : ""}
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function ProbeOverviewPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as any;
  const queryClient = useQueryClient();
  const { isAdmin, isTenant, routePrefix } = useWorkspace();

  const [tenantId, setTenantId] = useState("");
  const [searchText, setSearchText] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [timeRange, setTimeRange] = useState<"1h" | "6h" | "24h">("1h");

  const deferredSearchText = useDeferredValue(searchText.trim().toLowerCase());
  const refetchIntervalMs = AUTO_REFRESH_MS;

  const { data: tasksData, isLoading: tasksLoading, refetch: refetchTasks } =
    useWorkspaceTasks(isTenant, tenantId, refetchIntervalMs);
  const { data: probesData, isLoading: probesLoading, refetch: refetchProbes } =
    useWorkspaceProbes(isTenant, tenantId, refetchIntervalMs);
  const {
    data: adminProbeTasksData = [],
    isLoading: relationsLoading,
    refetch: refetchProbeTasks,
  } = useQuery({
    queryKey: ["probe-tasks"],
    queryFn: () => apiGet("/relation/prober-task"),
    enabled: !isTenant,
    refetchInterval: refetchIntervalMs,
  });

  const probeList = useMemo(() => {
    return [...normalizeList(probesData)].sort((a: any, b: any) => {
      return getProbeName(a, String(a?.id ?? "")).localeCompare(
        getProbeName(b, String(b?.id ?? "")),
        "zh-CN",
      );
    });
  }, [probesData]);

  const probeMap = useMemo(() => {
    const map = new Map<string, any>();
    probeList.forEach((probe: any) => {
      if (probe?.id !== undefined && probe?.id !== null) {
        map.set(String(probe.id), probe);
      }
    });
    return map;
  }, [probeList]);

  const taskList = useMemo(() => {
    return normalizeList(tasksData);
  }, [tasksData]);

  const probeTasksData = useMemo(() => {
    if (!isTenant) return adminProbeTasksData;
    return taskList.flatMap((task: any) =>
      (Array.isArray(task?.probeIds) ? task.probeIds : []).map((probeId: any) => ({
        taskId: task.id,
        probeId,
      })),
    );
  }, [adminProbeTasksData, isTenant, taskList]);

  const requestedProbeId = pickText(search.probeId);
  const fallbackProbeId = probeList.length > 0 ? String(probeList[0].id) : "";
  const selectedProbeId =
    requestedProbeId && probeMap.has(requestedProbeId)
      ? requestedProbeId
      : fallbackProbeId;

  useEffect(() => {
    if (!selectedProbeId) return;
    if (requestedProbeId === selectedProbeId) return;
    navigate({
      to: `${routePrefix}/probe-overview` as any,
      search: { probeId: selectedProbeId } as any,
      replace: true,
    });
  }, [navigate, requestedProbeId, routePrefix, selectedProbeId]);

  const selectedProbe = selectedProbeId ? probeMap.get(selectedProbeId) : undefined;

  const relatedTaskIds = useMemo(() => {
    const set = new Set<string>();
    normalizeList(probeTasksData).forEach((rel: any) => {
      if (getRelationProbeId(rel) === selectedProbeId) {
        const taskId = getRelationTaskId(rel);
        if (taskId) set.add(taskId);
      }
    });
    return set;
  }, [probeTasksData, selectedProbeId]);

  const probeTasks = useMemo(() => {
    return taskList
      .filter((task: any) => relatedTaskIds.has(String(task?.id)))
      .sort((a: any, b: any) => {
        const typeA = normalizeTaskType(a?.taskType);
        const typeB = normalizeTaskType(b?.taskType);
        const orderA = TASK_TYPE_ORDER.indexOf(typeA as any);
        const orderB = TASK_TYPE_ORDER.indexOf(typeB as any);
        const normalizedOrderA = orderA === -1 ? Number.MAX_SAFE_INTEGER : orderA;
        const normalizedOrderB = orderB === -1 ? Number.MAX_SAFE_INTEGER : orderB;
        if (normalizedOrderA !== normalizedOrderB) {
          return normalizedOrderA - normalizedOrderB;
        }
        return String(a?.name || "").localeCompare(String(b?.name || ""), "zh-CN");
      });
  }, [relatedTaskIds, taskList]);

  const taskTypeOptions = useMemo(() => {
    const set = new Set<string>();
    probeTasks.forEach((task: any) => {
      const type = normalizeTaskType(task?.taskType);
      if (type) set.add(type);
    });
    const ordered = TASK_TYPE_ORDER.filter((type) => set.has(type));
    const extra = Array.from(set)
      .filter((type) => !TASK_TYPE_ORDER.includes(type as any))
      .sort();
    return [...ordered, ...extra];
  }, [probeTasks]);

  const isLoading = tasksLoading || probesLoading || (!isTenant && relationsLoading);
  useEffect(() => {
    if (!isLoading && typeFilter !== "all" && !taskTypeOptions.includes(typeFilter)) {
      setTypeFilter("all");
    }
  }, [isLoading, taskTypeOptions, typeFilter]);

  const filteredTasks = useMemo(() => {
    return probeTasks.filter((task: any) => {
      const taskName = String(task?.name || "").toLowerCase();
      const target = String(getTaskTarget(task) || "").toLowerCase();
      const matchesSearch =
        !deferredSearchText ||
        taskName.includes(deferredSearchText) ||
        target.includes(deferredSearchText);
      const matchesType =
        typeFilter === "all" || normalizeTaskType(task?.taskType) === typeFilter;
      return matchesSearch && matchesType;
    });
  }, [deferredSearchText, probeTasks, typeFilter]);

  const handleRefresh = async () => {
    await Promise.all([
      refetchTasks(),
      refetchProbes(),
      ...(isTenant ? [] : [refetchProbeTasks()]),
    ]);
    if (selectedProbeId) {
      await queryClient.invalidateQueries({
        queryKey: ["probe-task-trend", isTenant ? "tenant" : "admin", selectedProbeId],
      });
    }
  };

  return (
    <div className="page-shell overflow-hidden">
      <div className="page-header shrink-0 gap-3">
        <h2 className="page-title shrink-0 leading-9">{t("probeOverview.title")}</h2>

        <div className="page-toolbar min-w-0 flex-1 justify-end gap-3">
          {isAdmin && <TenantFilter value={tenantId} onChange={setTenantId} />}
          <Select
            value={selectedProbeId}
            onValueChange={(value) =>
              navigate({
                to: `${routePrefix}/probe-overview` as any,
                search: { probeId: value } as any,
              })
            }
            disabled={probeList.length === 0}
          >
            <SelectTrigger className="h-9 w-[240px]">
              <SelectValue placeholder={t("probeOverview.selectProbe")} />
            </SelectTrigger>
            <SelectContent>
              {probeList.map((probe: any) => {
                const probeId = String(probe?.id ?? "");
                return (
                  <SelectItem key={probeId} value={probeId}>
                    {getProbeName(probe, probeId)}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>

          <div className="relative min-w-[200px] flex-1 md:max-w-[280px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={t("probeOverview.searchTask")}
              className="h-9 pl-9"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="h-9 w-[140px]">
              <SelectValue placeholder={t("probeOverview.typeFilter")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("probeOverview.allTypes")}</SelectItem>
              {taskTypeOptions.map((type) => (
                <SelectItem key={type} value={type}>
                  {getTaskTypeLabel(type)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={timeRange}
            onValueChange={(value: "1h" | "6h" | "24h") => setTimeRange(value)}
          >
            <SelectTrigger className="h-9 w-[120px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1h">{t("probeOverview.1h")}</SelectItem>
              <SelectItem value="6h">{t("probeOverview.6h")}</SelectItem>
              <SelectItem value="24h">{t("probeOverview.24h")}</SelectItem>
            </SelectContent>
          </Select>

          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 px-3"
            onClick={handleRefresh}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("probeOverview.refresh")}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <ScrollArea className="h-full pr-4">
          {isLoading ? (
            <div className="flex h-64 items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : !selectedProbeId ? (
            <Card className="flex h-64 flex-col items-center justify-center border-dashed p-8 text-center">
              <Cpu className="mb-4 h-10 w-10 text-muted-foreground" />
              <h3 className="text-lg font-medium text-foreground">
                {t("probeOverview.noProbe")}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("probeOverview.noProbeDesc")}
              </p>
            </Card>
          ) : filteredTasks.length === 0 ? (
            <Card className="flex h-64 flex-col items-center justify-center border-dashed p-8 text-center">
              <Activity className="mb-4 h-10 w-10 text-muted-foreground" />
              <h3 className="text-lg font-medium text-foreground">
                {t("probeOverview.noTask")}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("probeOverview.noTaskDesc")}
              </p>
            </Card>
          ) : (
            <div className="grid auto-rows-max grid-cols-1 gap-4 pb-6 md:grid-cols-2 xl:grid-cols-3">
              {filteredTasks.map((task: any) => (
                <ProbeTaskTrendCard
                  key={task.id}
                  task={task}
                  probe={selectedProbe}
                  tenantId={tenantId}
                  timeRange={timeRange}
                  refetchInterval={refetchIntervalMs}
                />
              ))}
            </div>
          )}
        </ScrollArea>
      </div>
    </div>
  );
}
