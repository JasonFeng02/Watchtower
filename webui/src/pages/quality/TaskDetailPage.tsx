import { useDeferredValue, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import dayjs from "dayjs";
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { PerformanceECharts } from "@/components/common/PerformanceECharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { apiGet } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import {
  alignPointsToTimeline,
  buildAlignedTimeline,
  normalizeLineValue,
  parseCronIntervalMs,
} from "@/lib/line-gap";
import { formatByteRate, isByteRateField } from "@/lib/rate";
import { getTaskTypeLabel, normalizeTaskType } from "@/lib/taskType";

interface TaskSummary {
  total: number;
  success: number;
  failCount: number;
  failRate: number;
  avgLatency: number;
  p50?: number;
  p90: number;
  p95?: number;
  p99: number;
}

interface TaskDetailProbe {
  probeId: number;
  probeName: string;
}

interface TaskDetailResponse {
  task?: any;
  summary?: TaskSummary;
  probes?: TaskDetailProbe[];
  snapshots?: any[];
  series?: {
    items?: any[];
    intervalSeconds?: number;
  };
}

type TimeRangePreset = "1h" | "6h" | "24h" | "7d" | "30d" | "custom";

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

const CHART_EXCLUDED_FIELDS = new Set([
  "timestamp",
  "sampleCount",
  "taskId",
  "probeId",
  "taskProbeId",
  "probeName",
]);
const SNAPSHOT_EXCLUDED_FIELDS = new Set([
  "taskId",
  "taskProbeId",
  "probeId",
  "probeName",
]);
const REALTIME_REFRESH_MS = 5000;

const FIELD_LABELS_ZH: Record<string, string> = {
  timestamp: "时间",
  successRate: "成功率 (%)",
  sampleCount: "样本数",
  resultCode: "状态码",
  errName: "错误类型",
  errMsg: "错误信息",
  protocol: "协议",
  url: "目标地址",
  targetIp: "目标IP",
  ipAddrType: "IP地址类型",
  browserType: "浏览器类型",
  address: "目标地址",
  host: "主机",
  port: "端口",
  networkType: "网络类型",
  timeout: "超时时间",
  responseCode: "HTTP状态码",
  responseTime: "响应耗时 (ms)",
  mode: "检测模式",
  handshakeTime: "握手耗时 (ms)",
  pingTime: "Ping/Pong 耗时 (ms)",
  messageTime: "业务消息耗时 (ms)",
  responseSize: "响应大小 (Byte)",
  responseMessage: "响应消息",
  subprotocol: "协商子协议",
  error_name: "错误类型",
  connectTime: "TCP耗时 (ms)",
  sslTime: "TLS耗时 (ms)",
  httpVersion: "HTTP版本",
  requestMethod: "请求方法",
  requestHeader: "请求头",
  requestHeaders: "请求头",
  responseHeader: "响应头",
  responseHeaders: "响应头",
  dnsTime: "DNS耗时 (ms)",
  tcpTime: "TCP耗时 (ms)",
  tlsTime: "TLS耗时 (ms)",
  requestTime: "请求耗时 (ms)",
  firstByteTime: "首包耗时 (ms)",
  downloadTime: "下载耗时 (ms)",
  downloadSize: "下载大小 (Byte)",
  downloadSpeed: "下载速度 (KB/s/MB/s)",
  bytesDownload: "总下载字节数 (Byte)",
  icmpTime: "平均RTT (ms)",
  rttMin: "最小RTT (ms)",
  rttAvg: "平均RTT (ms)",
  rttMax: "最大RTT (ms)",
  icmpBagCount: "发包数",
  icmpBagLossCount: "丢包数",
  icmpLossRate: "丢包率 (%)",
  aAdress: "A记录",
  cnameAdress: "CNAME",
  nsAdress: "NS记录",
  txtAdress: "TXT记录",
  mxAdress: "MX记录",
  isHijacked: "是否劫持",
  isHijack: "是否劫持",
  dnsDetail: "DNS明细",
  databaseType: "数据库类型",
  database: "数据库名",
  connectionSuccess: "连接成功",
  querySuccess: "查询成功",
  connectionTime: "连接耗时 (ms)",
  queryTime: "查询耗时 (ms)",
  tracertTime: "追踪耗时 (ms)",
  tracertHops: "经过跳数",
  count: "探测次数",
  firstPaint: "首次绘制 (ms)",
  firstPaintTime: "首次绘制耗时 (ms)",
  firstScreenTime: "首屏耗时 (ms)",
  firstContentfulPaint: "首次内容绘制 (ms)",
  largestContentfulPaint: "最大内容绘制 (ms)",
  cumulativeLayoutShift: "累计布局偏移",
  domContentLoadedTime: "DOM就绪耗时 (ms)",
  domReadyTime: "DOM就绪耗时 (ms)",
  domCompleteTime: "DOM完成耗时 (ms)",
  pageLoadTime: "页面加载耗时 (ms)",
  onLoadTime: "onLoad耗时 (ms)",
  baseDnsTime: "基础DNS耗时 (ms)",
  baseConnectTime: "基础连接耗时 (ms)",
  baseSSLTime: "基础SSL耗时 (ms)",
  baseRequestTime: "基础请求耗时 (ms)",
  baseWaitTime: "基础等待耗时 (ms)",
  baseDownloadTime: "基础下载耗时 (ms)",
  baseBytesDownload: "基础下载字节数 (Byte)",
  baseDownloadSpeed: "基础下载速度 (KB/s/MB/s)",
  downSpeed: "整页下载速度 (KB/s/MB/s)",
  renderSpeed: "渲染速度 (KB/s/MB/s)",
  roundTrips: "网络往返次数",
  dnsLookUps: "DNS解析次数",
  tcpConnects: "TCP连接次数",
  pingRtt: "Ping RTT (ms)",
  mtu: "MTU",
  resourceNum: "请求总数",
  resourceRightNum: "成功请求数",
  resourceErrorNum: "失败请求数",
  resourceTimeoutNum: "超时请求数",
  resourceDnsNum: "DNS请求数",
  resourceConnectNum: "连接请求数",
  resourceSslNum: "SSL请求数",
  resourceRequestNum: "请求阶段数",
  resourceRedirectNum: "重定向请求数",
  resourceAvgDnsTime: "平均DNS耗时 (ms)",
  resourceAvgConnectTime: "平均连接耗时 (ms)",
  resourceAvgSslTime: "平均SSL耗时 (ms)",
  resourceAvgRequestTime: "平均请求耗时 (ms)",
  resourceAvgRedirectTime: "平均重定向耗时 (ms)",
  resourceAvgWaitTime: "平均等待耗时 (ms)",
  resourceAvgDownloadTime: "平均下载耗时 (ms)",
  certExpiryDay: "证书剩余天数",
  certInfo: "证书信息",
  certAlias: "证书别名",
  certEncryptAlgorithm: "证书加密算法",
  certSerialNumber: "证书序列号",
  certVersion: "证书版本",
  certIssuer: "证书颁发者",
  certSubject: "证书主题",
  certSubjectAlternativeNames: "证书SAN",
  certFingerprint: "证书指纹",
  certChain: "证书链",
  certValidTime: "证书有效期",
  certValid: "证书有效",
  certValidRate: "证书有效率 (%)",
  connectionSuccessRate: "连接成功率 (%)",
  querySuccessRate: "查询成功率 (%)",
  isHijackedRate: "劫持率 (%)",
  targetReachedRate: "到达目标率 (%)",
  lastByteTime: "最后字节耗时 (ms)",
};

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

function getRowProbeId(row: any) {
  return pickText(
    row?.probeId,
    row?.probe_id,
    row?.probeID,
    row?.probeid,
    row?.proberId,
    row?.prober_id,
  );
}

function getProbeName(probe: any, probeId?: string) {
  return (
    pickText(
      probe?.probeName,
      probe?.probe_name,
      probe?.name,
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

function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1] ?? sorted[base];
  return sorted[base] + rest * (next - sorted[base]);
}

function buildSummaryFromRows(rows: any[], taskType: string) {
  const total = rows.length;
  const success = rows.filter((row) => Number(row?.resultCode) === 2400).length;
  const failCount = Math.max(0, total - success);
  const failRate = total > 0 ? (failCount / total) * 100 : 0;
  const metricKey =
    PRIMARY_LATENCY_FIELD[normalizeTaskType(taskType)] || "responseTime";
  const metricValues = rows
    .map((row) => toNumeric(row?.[metricKey]))
    .filter((v): v is number => v !== undefined);
  const avgLatency =
    metricValues.length > 0
      ? metricValues.reduce((sum, val) => sum + val, 0) / metricValues.length
      : 0;

  return {
    total,
    success,
    failCount,
    failRate,
    avgLatency,
    p50: quantile(metricValues, 0.5),
    p90: quantile(metricValues, 0.9),
    p95: quantile(metricValues, 0.95),
    p99: quantile(metricValues, 0.99),
  };
}

function formatCellValue(value: any, field?: string) {
  if (value === null || value === undefined || value === "") return "-";
  if (isByteRateField(field)) {
    return formatByteRate(value);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "number") {
    return Number.isFinite(value) ? value.toFixed(2) : "-";
  }
  return String(value);
}

function renderCellBubble(value: any, field?: string) {
  const text = formatCellValue(value, field);
  if (text === "-") return "-";
  const content = String(text);
  const preview = content.length > 72 ? `${content.slice(0, 72)}...` : content;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex max-w-[260px] cursor-help items-center rounded border bg-muted/40 px-2 py-0.5 font-mono text-xs truncate">
          {preview}
        </span>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        className="max-w-[560px] break-all font-mono text-xs"
      >
        {content}
      </TooltipContent>
    </Tooltip>
  );
}

function formatNumber(value: any, fallback = "0.00"): string {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : fallback;
}

function formatCount(value: any, fallback = "0"): string {
  const num = Number(value);
  return Number.isFinite(num) ? String(Math.round(num)) : fallback;
}

function formatFieldLabel(field: string) {
  if (!field) return "-";
  if (FIELD_LABELS_ZH[field]) return FIELD_LABELS_ZH[field];
  return field.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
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

function formatDateTime(value: any, format = "YYYY-MM-DD HH:mm:ss"): string {
  const ts = parseTimestampMs(value);
  if (ts <= 0) return "-";
  return dayjs(ts).format(format);
}

function getPresetDurationMs(range: TimeRangePreset): number | undefined {
  switch (range) {
    case "1h":
      return 60 * 60 * 1000;
    case "6h":
      return 6 * 60 * 60 * 1000;
    case "24h":
      return 24 * 60 * 60 * 1000;
    case "7d":
      return 7 * 24 * 60 * 60 * 1000;
    case "30d":
      return 30 * 24 * 60 * 60 * 1000;
    default:
      return undefined;
  }
}

function shouldTreatZeroAsGap(field: string) {
  if (!field) return true;
  if (field === "successRate" || field === "sampleCount" || field === "count")
    return false;
  if (
    field.endsWith("Rate") ||
    field.endsWith("Count") ||
    field.endsWith("Num")
  )
    return false;
  return true;
}

function sortMetricRows(data: any) {
  const list = normalizeList(data);
  return list
    .map((row: any) => ({
      ...row,
      __timestampMs: parseTimestampMs(row?.timestamp),
    }))
    .sort(
      (a, b) => Number(a?.__timestampMs || 0) - Number(b?.__timestampMs || 0),
    );
}

function decorateRowsWithProbeMeta(
  rows: any[],
  probeNameById: Map<string, string>,
) {
  return rows.map((row: any) => {
    const probeId = pickText(getRowProbeId(row));
    const probeName =
      pickText(
        row?.probeName,
        row?.probe_name,
        probeId ? probeNameById.get(probeId) : undefined,
      ) || (probeId ? `探针-${probeId}` : "-");
    return {
      ...row,
      __probeId: probeId || "-",
      __probeName: probeName,
    };
  });
}

export function TaskDetailPage() {
  const search = useSearch({ strict: false }) as any;
  const navigate = useNavigate();
  const { isTenant, routePrefix } = useWorkspace();
  const taskId = search.id;

  const [timeRange, setTimeRange] = useState<TimeRangePreset>("24h");
  const [probeFilter, setProbeFilter] = useState("all");
  const [dataMode, setDataMode] = useState<"realtime" | "range">("realtime");
  const [refreshMode, setRefreshMode] = useState<"auto" | "off">("auto");
  const [rangeStartMs, setRangeStartMs] = useState(() =>
    dayjs().subtract(24, "hour").valueOf(),
  );
  const [rangeEndMs, setRangeEndMs] = useState(() => dayjs().valueOf());

  const realtimeHours = timeRange === "1h" ? 1 : timeRange === "6h" ? 6 : 24;
  const nowMs = dayjs().valueOf();
  const realtimeStartMs = dayjs(nowMs)
    .subtract(realtimeHours, "hour")
    .valueOf();
  const normalizedRangeStartMs = Math.min(rangeStartMs, rangeEndMs);
  const normalizedRangeEndMs = Math.max(rangeStartMs, rangeEndMs);
  const startMs =
    dataMode === "realtime" ? realtimeStartMs : normalizedRangeStartMs;
  const endMs = dataMode === "realtime" ? nowMs : normalizedRangeEndMs;
  const autoRefreshEnabled = dataMode === "realtime" && refreshMode === "auto";
  const showSnapshotCard = dataMode === "realtime";

  const buildQueryTimeRange = () => {
    const end =
      dataMode === "realtime" ? dayjs().valueOf() : normalizedRangeEndMs;
    const start =
      dataMode === "realtime"
        ? dayjs(end).subtract(realtimeHours, "hour").valueOf()
        : normalizedRangeStartMs;
    return { start, end };
  };

  const {
    data: detailData,
    error: detailError,
    isLoading: isDetailLoading,
    refetch: refetchDetail,
  } = useQuery<TaskDetailResponse>({
    queryKey: [
      "task-detail",
      isTenant ? "tenant" : "admin",
      taskId,
      dataMode,
      timeRange,
      normalizedRangeStartMs,
      normalizedRangeEndMs,
      probeFilter,
      showSnapshotCard,
    ],
    queryFn: async () => {
      const { start, end } = buildQueryTimeRange();
      if (!isTenant) {
        const params: Record<string, string | number> = { start, end };
        if (probeFilter !== "all") {
          params.probeId = probeFilter;
        }
        if (showSnapshotCard) {
          params.includeSnapshot = 1;
        }
        return apiGet(`/tasks/${taskId}/detail-series`, params);
      }
      const [task, probesRaw] = await Promise.all([
        apiGet(`/tenant/tasks/${taskId}`),
        apiGet("/tenant/probes"),
      ]);
      const tt = normalizeTaskType(task?.taskType);
      const logParams: Record<string, string | number> = {
        taskId,
        start,
        end,
        page: 1,
        pageSize: 500,
      };
      if (probeFilter !== "all") {
        logParams.probeId = probeFilter;
      }
      const logsResp = tt
        ? await apiGet(`/tenant/observability/logs/${tt}`, logParams)
        : { rows: [] };
      const rows = normalizeList(logsResp);
      const taskProbeSet = new Set(
        (Array.isArray(task?.probeIds) ? task.probeIds : []).map((id: any) => Number(id)),
      );
      const probes: TaskDetailProbe[] = normalizeList(probesRaw)
        .filter((p: any) => taskProbeSet.size === 0 || taskProbeSet.has(Number(p?.id)))
        .map((p: any) => ({
          probeId: Number(p.id),
          probeName: p.name || `探针-${p.id}`,
        }));
      return {
        task,
        summary: buildSummaryFromRows(rows, tt),
        probes,
        snapshots: rows,
        series: { items: rows },
      };
    },
    enabled: !!taskId,
    refetchInterval: autoRefreshEnabled ? REALTIME_REFRESH_MS : false,
  });

  const task = detailData?.task;
  const taskType = normalizeTaskType(task?.taskType);

  const baseProbeNameById = useMemo(() => {
    const map = new Map<string, string>();
    normalizeList(detailData?.probes).forEach((probe: any) => {
      const probeId = pickText(probe?.probeId, probe?.probe_id, probe?.id);
      if (!probeId) return;
      map.set(probeId, getProbeName(probe, probeId));
    });
    return map;
  }, [detailData?.probes]);

  const seriesRowsRaw = useMemo(
    () => sortMetricRows(detailData?.series?.items),
    [detailData?.series?.items],
  );
  const snapshotRowsRaw = useMemo(
    () => sortMetricRows(detailData?.snapshots),
    [detailData?.snapshots],
  );

  const seriesRows = useMemo(
    () => decorateRowsWithProbeMeta(seriesRowsRaw, baseProbeNameById),
    [baseProbeNameById, seriesRowsRaw],
  );
  const deferredSeriesRows = useDeferredValue(seriesRows);
  const snapshotRows = useMemo(
    () => decorateRowsWithProbeMeta(snapshotRowsRaw, baseProbeNameById),
    [baseProbeNameById, snapshotRowsRaw],
  );

  const probeNameById = useMemo(() => {
    const map = new Map(baseProbeNameById);
    seriesRows.forEach((row: any) => {
      const probeId = String(row?.__probeId ?? "").trim();
      if (!probeId || probeId === "-") return;
      const probeName = pickText(
        row?.__probeName,
        row?.probeName,
        row?.probe_name,
      );
      if (probeName && !map.has(probeId)) {
        map.set(probeId, probeName);
      }
    });
    snapshotRows.forEach((row: any) => {
      const probeId = String(row?.__probeId ?? "").trim();
      if (!probeId || probeId === "-") return;
      const probeName = pickText(
        row?.__probeName,
        row?.probeName,
        row?.probe_name,
      );
      if (probeName && !map.has(probeId)) {
        map.set(probeId, probeName);
      }
    });
    return map;
  }, [baseProbeNameById, seriesRows, snapshotRows]);

  const probeOptions = useMemo(() => {
    const ids = new Set<string>();
    normalizeList(detailData?.probes).forEach((probe: any) => {
      const probeId = pickText(probe?.probeId, probe?.probe_id, probe?.id);
      if (probeId) {
        ids.add(probeId);
      }
    });
    seriesRows.forEach((row: any) => {
      const probeId = String(row?.__probeId ?? "").trim();
      if (probeId && probeId !== "-") {
        ids.add(probeId);
      }
    });
    snapshotRows.forEach((row: any) => {
      const probeId = String(row?.__probeId ?? "").trim();
      if (probeId && probeId !== "-") {
        ids.add(probeId);
      }
    });
    return Array.from(ids).sort((a, b) => Number(a) - Number(b));
  }, [detailData?.probes, seriesRows, snapshotRows]);

  const chartDataByField = useMemo(() => {
    const fieldPoints = new Map<
      string,
      Map<string, Array<[number, number | null]>>
    >();
    const booleanFields = new Set<string>();

    deferredSeriesRows.forEach((row: any) => {
      const probeId = String(row?.__probeId ?? "").trim();
      const ts = Number(row?.__timestampMs || 0);
      if (!probeId || probeId === "-" || !Number.isFinite(ts) || ts <= 0) {
        return;
      }

      Object.keys(row || {}).forEach((field) => {
        if (CHART_EXCLUDED_FIELDS.has(field) || field.startsWith("__")) return;

        const rawValue = row?.[field];
        const numericValue = toNumeric(rawValue);
        if (numericValue === undefined) return;

        if (typeof rawValue === "boolean") {
          booleanFields.add(field);
        }

        const lineValue = normalizeLineValue(numericValue, {
          disconnected:
            row?.resultCode !== undefined
              ? Number(row?.resultCode) !== 2400
              : false,
          treatZeroAsGap: shouldTreatZeroAsGap(field),
        });

        let probePoints = fieldPoints.get(field);
        if (!probePoints) {
          probePoints = new Map<string, Array<[number, number | null]>>();
          fieldPoints.set(field, probePoints);
        }

        const points = probePoints.get(probeId);
        if (points) {
          points.push([ts, lineValue]);
        } else {
          probePoints.set(probeId, [[ts, lineValue]]);
        }
      });
    });

    return { fieldPoints, booleanFields };
  }, [deferredSeriesRows]);

  const chartFields = useMemo(
    () => Array.from(chartDataByField.fieldPoints.keys()).sort(),
    [chartDataByField],
  );

  const chartProbeIds = useMemo(() => {
    const ids = new Set<string>();
    deferredSeriesRows.forEach((row: any) => {
      const probeId = String(row?.__probeId ?? "").trim();
      if (probeId && probeId !== "-") {
        ids.add(probeId);
      }
    });
    return Array.from(ids).sort((a, b) => Number(a) - Number(b));
  }, [deferredSeriesRows]);

  const probeLatestRows = useMemo(() => {
    const latestMap = new Map<string, any>();
    snapshotRows.forEach((row: any) => {
      const probeId = String(row?.__probeId ?? "").trim();
      if (!probeId || probeId === "-") return;
      const current = latestMap.get(probeId);
      const currentTs = current ? Number(current?.__timestampMs || 0) : -1;
      const nextTs = Number(row?.__timestampMs || 0);
      if (!current || nextTs >= currentTs) {
        latestMap.set(probeId, row);
      }
    });
    return Array.from(latestMap.entries())
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([probeId, row]) => ({ probeId, row }));
  }, [snapshotRows]);

  const snapshotFields = useMemo(() => {
    const fieldSet = new Set<string>();
    probeLatestRows.forEach(({ row }) => {
      Object.keys(row || {}).forEach((field) => {
        if (SNAPSHOT_EXCLUDED_FIELDS.has(field)) return;
        if (field.startsWith("__")) return;
        if (field === "timestamp") return;
        fieldSet.add(field);
      });
    });
    return Array.from(fieldSet).sort();
  }, [probeLatestRows]);

  const fallbackSummary = useMemo(
    () => buildSummaryFromRows(seriesRows, taskType),
    [seriesRows, taskType],
  );
  const summary = detailData?.summary || fallbackSummary;

  const expectedIntervalMs =
    Number(detailData?.series?.intervalSeconds || 0) > 0
      ? Number(detailData?.series?.intervalSeconds || 0) * 1000
      : parseCronIntervalMs(task?.cron);

  const alignedTime = useMemo(() => {
    const timestamps = deferredSeriesRows
      .map((row: any) => Number(row?.__timestampMs || 0))
      .filter((ts) => Number.isFinite(ts) && ts > 0);
    return buildAlignedTimeline(timestamps, expectedIntervalMs);
  }, [deferredSeriesRows, expectedIntervalMs]);

  const chartOptionsByField = useMemo(() => {
    const options: Record<string, any> = {};
    chartFields.forEach((field) => {
      const isBool = chartDataByField.booleanFields.has(field);
      const probePoints = chartDataByField.fieldPoints.get(field) || new Map();
      options[field] = {
        animation: false,
        grid: { left: 50, right: 20, top: 38, bottom: 44 },
        legend: { show: false },
        xAxis: {
          type: "time",
          axisLabel: {
            color: "#999",
            fontSize: 10,
            formatter: (value: number) => dayjs(value).format("MM-DD HH:mm:ss"),
          },
          axisLine: { lineStyle: { color: "#ddd" } },
          axisTick: { show: false },
        },
        yAxis: {
          type: "value",
          axisLabel: {
            color: "#999",
            fontSize: 10,
            formatter: (val: number) =>
              isByteRateField(field)
                ? formatByteRate(val)
                : Number(val).toFixed(2),
          },
          splitLine: { lineStyle: { color: "#f0f0f0", type: "dashed" } },
        },
        tooltip: {
          trigger: "axis",
          confine: true,
          backgroundColor: "rgba(255, 255, 255, 0.98)",
          borderColor: "#eee",
          borderWidth: 1,
          textStyle: { color: "#333", fontSize: 12 },
          formatter: (params: any) => {
            if (!Array.isArray(params) || params.length === 0) return "";
            const axisValue = Number(params[0]?.axisValue);
            const axisLabel = Number.isFinite(axisValue)
              ? dayjs(axisValue).format("MM-DD HH:mm:ss")
              : params[0]?.axisValueLabel || "-";
            const lines = [`<b>${axisLabel}</b>`];
            params.forEach((item: any) => {
              const rawValue = Array.isArray(item.value)
                ? item.value[1]
                : item.value;
              const num = toNumeric(rawValue);
              const display =
                num === undefined
                  ? (rawValue ?? "-")
                  : isByteRateField(field)
                    ? formatByteRate(num)
                    : num.toFixed(2);
              lines.push(`${item.marker}${item.seriesName}: ${display}`);
            });
            return lines.join("<br/>");
          },
        },
        series: chartProbeIds.map((probeId) => ({
          name: probeNameById.get(probeId) || `探针-${probeId}`,
          type: "line",
          smooth: !isBool,
          step: isBool ? "end" : false,
          connectNulls: false,
          symbol: "none",
          showSymbol: false,
          data: alignPointsToTimeline(
            probePoints.get(probeId) || [],
            alignedTime.timeline,
            alignedTime.intervalMs,
            alignedTime.anchorTs,
          ),
        })),
      };
    });
    return options;
  }, [
    alignedTime.anchorTs,
    alignedTime.intervalMs,
    alignedTime.timeline,
    chartDataByField,
    chartFields,
    chartProbeIds,
    probeNameById,
  ]);

  const rangeStartInputValue = useMemo(
    () => dayjs(normalizedRangeStartMs).format("YYYY-MM-DDTHH:mm"),
    [normalizedRangeStartMs],
  );
  const rangeEndInputValue = useMemo(
    () => dayjs(normalizedRangeEndMs).format("YYYY-MM-DDTHH:mm"),
    [normalizedRangeEndMs],
  );

  if (!taskId) return <div>No Task Selected</div>;

  return (
    <div className="page-shell min-w-0 w-full max-w-full overflow-x-hidden [&>*]:max-w-full [&>*]:min-w-0">
      <div className="page-header shrink-0">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => navigate({ to: `${routePrefix}/task-overview` as any })}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-sm">任务概览 /</span>
            <h2 className="page-title truncate">
              {task?.name || `任务-${taskId}`}
              <span className="ml-2 text-sm font-normal">
                ({getTaskTypeLabel(task?.taskType)})
              </span>
            </h2>
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Select
            value={dataMode}
            onValueChange={(value: "realtime" | "range") => {
              setDataMode(value);
              if (value === "range") {
                setRefreshMode("off");
                const end = dayjs().valueOf();
                setRangeEndMs(end);
                const durationMs = getPresetDurationMs(timeRange);
                if (durationMs !== undefined) {
                  setRangeStartMs(end - durationMs);
                }
              } else if (refreshMode === "off") {
                setRefreshMode("auto");
              }
            }}
          >
            <SelectTrigger className="h-9 w-[140px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="realtime">实时数据</SelectItem>
              <SelectItem value="range">时间区间</SelectItem>
            </SelectContent>
          </Select>

          {dataMode === "range" && (
            <Select
              value={timeRange}
              onValueChange={(value) => {
                const next = value as TimeRangePreset;
                setTimeRange(next);
                const durationMs = getPresetDurationMs(next);
                if (durationMs !== undefined) {
                  const end = dayjs().valueOf();
                  setRangeEndMs(end);
                  setRangeStartMs(end - durationMs);
                }
              }}
            >
              <SelectTrigger className="h-9 w-[120px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1h">过去1小时</SelectItem>
                <SelectItem value="6h">过去6小时</SelectItem>
                <SelectItem value="24h">过去24小时</SelectItem>
                <SelectItem value="7d">过去7天</SelectItem>
                <SelectItem value="30d">过去30天</SelectItem>
                <SelectItem value="custom">自定义</SelectItem>
              </SelectContent>
            </Select>
          )}

          {dataMode === "range" && timeRange === "custom" && (
            <div className="flex items-center gap-1.5">
              <div className="w-[200px] min-w-0">
                <DateTimePicker
                  value={rangeStartInputValue}
                  onChange={(next) => {
                    const ms = dayjs(next).valueOf();
                    if (Number.isFinite(ms)) setRangeStartMs(ms);
                  }}
                />
              </div>
              <span className="text-sm font-medium">→</span>
              <div className="w-[200px] min-w-0">
                <DateTimePicker
                  value={rangeEndInputValue}
                  onChange={(next) => {
                    const ms = dayjs(next).valueOf();
                    if (Number.isFinite(ms)) setRangeEndMs(ms);
                  }}
                />
              </div>
            </div>
          )}

          <Select value={probeFilter} onValueChange={setProbeFilter}>
            <SelectTrigger className="h-9 w-[140px]">
              <SelectValue placeholder="探针筛选" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部探针</SelectItem>
              {probeOptions.map((probeId) => (
                <SelectItem key={probeId} value={probeId}>
                  {probeNameById.get(probeId) || `探针-${probeId}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={refreshMode}
            onValueChange={(value: "auto" | "off") => setRefreshMode(value)}
            disabled={dataMode !== "realtime"}
          >
            <SelectTrigger className="h-9 w-[150px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">5秒自动刷新</SelectItem>
              <SelectItem value="off">不刷新</SelectItem>
            </SelectContent>
          </Select>

          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9"
            onClick={() => {
              const now = dayjs().valueOf();
              const durationMs = getPresetDurationMs(timeRange);
              if (dataMode === "range" && durationMs !== undefined) {
                setRangeEndMs(now);
                setRangeStartMs(now - durationMs);
              }
              if (dataMode === "realtime") {
                setRangeEndMs(now);
              }
              refetchDetail();
            }}
          >
            <RefreshCw
              className={`h-4 w-4 ${isDetailLoading ? "animate-spin" : ""}`}
            />
          </Button>

          {dataMode === "range" ? (
            timeRange !== "custom" && (
              <div className="flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-mono">
                <Calendar className="h-4 w-4" />
                <span>{formatDateTime(startMs, "YYYY/MM/DD HH:mm:ss")}</span>
                <span>→</span>
                <span>{formatDateTime(endMs, "YYYY/MM/DD HH:mm:ss")}</span>
              </div>
            )
          ) : (
            <div className="flex h-9 items-center gap-2 rounded-md border px-3 text-sm">
              <Calendar className="h-4 w-4" />
              <span>实时数据</span>
            </div>
          )}
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-1 gap-4 md:grid-cols-5">
        {[
          {
            label: "平均时延",
            value: `${formatNumber(summary?.avgLatency)} ms`,
          },
          {
            label: "可用率",
            value: `${formatNumber(100 - (summary?.failRate || 0))} %`,
          },
          { label: "拨测成功次数", value: formatCount(summary?.success) },
          { label: "拨测失败次数", value: formatCount(summary?.failCount) },
          {
            label: "P90/P95/P99",
            value: `${formatNumber(summary?.p90)}/${formatNumber(summary?.p95)}/${formatNumber(summary?.p99)}`,
          },
        ].map((item, idx) => (
          <Card key={idx}>
            <CardHeader className="p-4 pb-0">
              <span className="text-xs font-medium">{item.label}</span>
            </CardHeader>
            <CardContent className="p-4 pt-2">
              <span className="text-xl text-foreground">{item.value}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex flex-col gap-6">
        {showSnapshotCard && (
          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-foreground">任务探针实时字段信息</span>
              <span className="text-xs">探针数: {probeOptions.length}</span>
            </div>
            {isDetailLoading ? (
              <div className="flex h-[220px] items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : detailError ? (
              <div className="py-8 text-center text-sm text-destructive">
                {detailError instanceof Error
                  ? detailError.message
                  : "实时字段加载失败"}
              </div>
            ) : probeLatestRows.length === 0 ? (
              <div className="py-8 text-center text-sm">
                暂无探针实时字段信息
              </div>
            ) : (
              <TooltipProvider delayDuration={120}>
                <Table className="min-w-max">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">探针</TableHead>
                      <TableHead className="whitespace-nowrap">
                        {formatFieldLabel("timestamp")}
                      </TableHead>
                      {snapshotFields.map((field) => (
                        <TableHead key={field} className="whitespace-nowrap">
                          {formatFieldLabel(field)}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {probeLatestRows.map(({ probeId, row }) => (
                      <TableRow key={probeId}>
                        <TableCell className="whitespace-nowrap text-xs font-medium">
                          {row?.__probeName ||
                            probeNameById.get(probeId) ||
                            `探针-${probeId}`}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {formatDateTime(row?.timestamp)}
                        </TableCell>
                        {snapshotFields.map((field) => (
                          <TableCell
                            key={`${probeId}-${field}`}
                            className="max-w-[260px] text-xs"
                          >
                            {renderCellBubble(row?.[field], field)}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TooltipProvider>
            )}
          </Card>
        )}

        <Card className="p-6">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              <span className="text-foreground">探针探测字段趋势图</span>
            </div>
            <div className="text-xs">字段图表: {chartFields.length}</div>
          </div>
          {isDetailLoading ? (
            <div className="flex h-[360px] items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
          ) : detailError ? (
            <div className="flex h-[200px] items-center justify-center text-sm text-destructive">
              {detailError instanceof Error
                ? detailError.message
                : "聚合数据加载失败"}
            </div>
          ) : chartFields.length === 0 ? (
            <div className="flex h-[200px] items-center justify-center text-sm">
              暂无可绘制字段
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {chartFields.map((field) => (
                <div key={field} className="rounded-lg border p-4">
                  <div className="mb-3 text-sm font-medium text-foreground">
                    {formatFieldLabel(field)}
                  </div>
                  <div className="h-[280px]">
                    <PerformanceECharts
                      option={chartOptionsByField[field]}
                      style={{ height: "100%", width: "100%" }}
                      lttbThreshold={500}
                      disableLineSampling
                      opts={{ renderer: "canvas" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
