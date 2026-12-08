import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PerformanceECharts } from "@/components/common/PerformanceECharts";
import { api } from "@/lib/api";
import { baseChartOption, chartTheme } from "@/lib/echarts-theme";
import {
  appendMonitorPoint, containerTrends, formatMemory, LIVE_INTERVAL_MS, LIVE_WINDOW_MS,
  type ContainerStats, type MonitorPoint, type MonitorSnapshot,
} from "@/lib/live-monitor";
import { useThemeStore } from "@/stores";

const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});
const metricFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const numberText = (value: number | null | undefined) => value == null ? "—" : metricFormat.format(value);

function useLiveMonitor() {
  const [visible, setVisible] = useState(() => !document.hidden);
  const [history, setHistory] = useState<MonitorPoint[]>([]);
  const clockOffset = useRef(0);
  useEffect(() => {
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);
  const query = useQuery({
    queryKey: ["sys", "monitor", "live"],
    queryFn: ({ signal }) => api<MonitorSnapshot>("/sys/monitor/live", { signal, cache: "no-store" }),
    enabled: visible,
    refetchInterval: LIVE_INTERVAL_MS,
    refetchIntervalInBackground: false,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const { data, dataUpdatedAt, isError, errorUpdatedAt } = query;
  useEffect(() => {
    if (!data || isError) return;
    const time = Date.parse(data.sampledAt);
    if (!Number.isFinite(time)) return;
    clockOffset.current = time - dataUpdatedAt;
    setHistory(previous => appendMonitorPoint(previous, { time, snapshot: data }));
  }, [data, dataUpdatedAt, isError]);
  useEffect(() => {
    if (isError) {
      const time = errorUpdatedAt + clockOffset.current;
      setHistory(previous => previous.length ? appendMonitorPoint(previous, { time, snapshot: null }) : previous);
    }
  }, [isError, errorUpdatedAt]);
  return { history, data: isError ? undefined : data, lastSampledAt: data?.sampledAt, isError };
}

type LineData = (number | null)[][];
interface ChartLine {
  id: string;
  name: string;
  data: LineData;
  color: string;
  dashed?: boolean;
}

function TrendCard({ title, unit, lines, end, legend = false }: {
  title: string; unit: string; lines: ChartLine[]; end: number; legend?: boolean;
}) {
  const theme = chartTheme();
  const base = baseChartOption();
  const hasData = lines.some(line => line.data.some(([, value]) => value != null));
  const axisValue = (value: number) => unit === "内存" ? formatMemory(value) : metricFormat.format(value);
  const option = {
    ...base,
    animation: false,
    legend: { ...base.legend, show: legend, left: 0, top: 0 },
    tooltip: {
      ...base.tooltip, trigger: "axis", confine: true, renderMode: "richText",
      valueFormatter: (value: number | null) => value == null ? "—" : axisValue(value) + (unit === "%" ? "%" : ""),
    },
    grid: { left: 8, right: 16, top: legend ? 42 : 14, bottom: 8, containLabel: true },
    xAxis: {
      type: "time", min: end - LIVE_WINDOW_MS, max: end, splitNumber: 4,
      axisLabel: { color: theme.mutedForeground, hideOverlap: true, formatter: (value: number) => timeFormat.format(value) },
      axisLine: { lineStyle: { color: theme.border } },
    },
    yAxis: {
      type: "value", min: 0, splitNumber: 4,
      axisLabel: { color: theme.mutedForeground, formatter: axisValue },
      splitLine: { lineStyle: { type: "dashed", color: theme.border } },
    },
    series: lines.map(line => ({
      ...line, type: "line", connectNulls: false, symbolSize: 4,
      itemStyle: { color: line.color }, lineStyle: { width: 2, type: line.dashed ? "dashed" : "solid" }, emphasis: { focus: "series" },
    })),
  };
  return (
    <Card className="min-w-0">
      <CardHeader className="p-4 pb-0"><CardTitle className="text-sm">{title}</CardTitle></CardHeader>
      <CardContent className="relative p-4">
        <PerformanceECharts option={option} notMerge style={{ height: 200 }} />
        {!hasData && <span className="pointer-events-none absolute inset-0 grid place-content-center text-xs text-muted-foreground">
          <span className="rounded bg-card/90 px-2 py-1">暂无采样点</span>
        </span>}
      </CardContent>
    </Card>
  );
}

function Metric({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <Card>
      <CardHeader className="p-4 pb-2"><CardTitle className="text-sm font-medium">{label}</CardTitle></CardHeader>
      <CardContent className="flex flex-wrap items-baseline gap-1.5 p-4 pt-0">
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        {unit && <span className="text-xs text-muted-foreground">{unit}</span>}
      </CardContent>
    </Card>
  );
}

const databaseService = "watchtower-clickhouse";

function containerLabel(item: ContainerStats) {
  if (item.service === databaseService) return "数据库";
  return item.name || item.service || item.id.slice(0, 12);
}

function ContainerView({ history, current, end }: {
  history: MonitorPoint[]; current?: MonitorSnapshot["containers"]; end: number;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const trends = containerTrends(history);
  const instances = trends.map(({ item }) => item);
  const theme = chartTheme();
  const serviceColors: Record<string, string> = {
    [databaseService]: theme.chart2, "watchtower-server": theme.chart3,
    "watchtower-fe": theme.chart1, "watchtower-nats": theme.chart4, "watchtower-container-monitor": theme.chart5,
  };
  const names = instances.map(containerLabel);
  const lines = trends.map(({ item, cpu, memory }, i) => {
    const repeatedName = names.indexOf(names[i]) !== names.lastIndexOf(names[i]);
    const name = repeatedName ? names[i] + " · " + item.id.slice(0, 8) : names[i];
    return { id: item.id, name, color: serviceColors[item.service] || theme.primary, cpu, memory };
  });
  const shown = lines.filter(line => !hidden.includes(line.id));
  const items = current && current.status !== "unavailable" ? current.items : [];
  const notice = current?.status === "partial" ? "部分容器指标暂不可用" :
    current?.status === "unavailable" ? "容器采集器不可用" :
    current?.status === "ok" && !items.length ? "当前节点没有 WatchTower 容器" : "";
  return (
    <div className="space-y-3">
      <div className="grid gap-4 lg:grid-cols-2">
        <TrendCard title="CPU 使用率 (%)" unit="%" end={end} lines={shown.map(line => ({ ...line, data: line.cpu }))} />
        <TrendCard title="内存使用量" unit="内存" end={end} lines={shown.map(line => ({ ...line, data: line.memory }))} />
      </div>
      {lines.length > 0 && <div className="flex flex-wrap gap-2" role="group" aria-label="显示容器曲线">
        {lines.map(line => <button key={line.id} type="button" aria-pressed={!hidden.includes(line.id)}
          className="inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs hover:bg-muted aria-[pressed=false]:opacity-45"
          onClick={() => setHidden(previous => previous.includes(line.id) ? previous.filter(id => id !== line.id) : [...previous, line.id])}>
          <span className="size-2 rounded-full" style={{ backgroundColor: line.color }} />{line.name}
        </button>)}
      </div>}
      <Card className="overflow-hidden">
        <Table aria-label="当前容器资源">
          <TableHeader><TableRow>
            <TableHead>容器</TableHead><TableHead>状态</TableHead>
            <TableHead className="text-right">CPU 使用率</TableHead><TableHead className="text-right">内存使用量</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {items.map(item => <TableRow key={item.id}>
              <TableCell><div className="font-medium">{containerLabel(item)}</div>
                {item.service === databaseService
                  ? <div className="text-xs text-muted-foreground">{item.id.slice(0, 12)}</div>
                  : item.service && item.service !== item.name && <div className="text-xs text-muted-foreground">{item.service}</div>}
              </TableCell>
              <TableCell>{item.state === "running" ? "运行中" : item.state || "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{item.cpuPercent == null ? "—" : numberText(item.cpuPercent) + "%"}</TableCell>
              <TableCell className="text-right tabular-nums">{formatMemory(item.memoryBytes)}</TableCell>
            </TableRow>)}
            {!items.length && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">
              {notice || "暂无容器采样"}
            </TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

export function SystemMonitorPage() {
  const { t } = useTranslation();
  useThemeStore(state => state.theme);
  const { history, data, lastSampledAt, isError } = useLiveMonitor();
  const end = history[history.length - 1]?.time ?? Date.now();
  const theme = chartTheme();
  const eps = data?.eps.status === "ok" ? data.eps : undefined;
  const database = data?.clickhouse.status === "unavailable" ? undefined : data?.clickhouse;
  const epsNotice = data?.eps.status === "warming" ? "EPS 正在采样" :
    data?.eps.status === "unavailable" ? "EPS 采集不可用" : "";
  const databaseNotice = data?.clickhouse.status === "partial" ? "部分数据库指标暂不可用" :
    data?.clickhouse.status === "unavailable" ? "数据库指标暂不可用" : "";
  const rateLines = (["received", "inserted"] as const).map(key => ({
    id: key, name: key === "received" ? "接收 EPS" : "入库 EPS",
    color: key === "received" ? theme.chart3 : theme.chart2,
    dashed: key === "inserted",
    data: history.map(({ time, snapshot }) => [time, snapshot?.eps.status === "ok" ? snapshot.eps[key] : null]),
  }));
  return (
    <div className="page-shell">
      <div className="page-header">
        <h2 className="page-title">{t("nav.systemMonitor")}</h2>
        <span className="text-xs text-muted-foreground">
          最近 5 分钟 · 每 5 秒刷新{lastSampledAt && " · 最后采样 " + timeFormat.format(Date.parse(lastSampledAt))}
        </span>
      </div>
      {isError && <p role="status" className="text-sm text-destructive">系统监控暂不可用，正在等待下次刷新。</p>}
      <section className="space-y-3" aria-labelledby="database-status-title">
        <h3 id="database-status-title" className="text-lg font-semibold tracking-tight">日志与数据库状态</h3>
        {(epsNotice || databaseNotice) && <p role="status" className="text-xs text-muted-foreground">{[epsNotice, databaseNotice].filter(Boolean).join(" · ")}</p>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Metric label="接收 EPS" value={numberText(eps?.received)} unit="条/秒" />
          <Metric label="入库 EPS" value={numberText(eps?.inserted)} unit="条/秒" />
          <Metric label="数据库活动查询" value={numberText(database?.activeQueries)} />
          <Metric label="进行中的合并" value={numberText(database?.activeMerges)} />
        </div>
        <TrendCard title="日志吞吐量（条/秒）" unit="EPS" end={end} lines={rateLines} legend />
        <p className="text-sm text-muted-foreground">数据库常驻内存 <span className="ml-1 font-medium tabular-nums text-foreground">{formatMemory(database?.residentBytes)}</span></p>
      </section>
      <section className="space-y-3" aria-labelledby="container-resources-title">
        <h3 id="container-resources-title" className="text-lg font-semibold tracking-tight">容器资源</h3>
        <ContainerView history={history} current={data?.containers} end={end} />
      </section>
    </div>
  );
}
