import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiGet } from "@/lib/api";
import { PerformanceECharts } from "@/components/common/PerformanceECharts";
import { normalizeLineValue } from "@/lib/line-gap";
import { Loader2, TrendingUp, BarChart3, Clock } from "lucide-react";
import { useThemeStore } from "@/stores";
import dayjs from "dayjs";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { baseChartOption, chartTheme } from "@/lib/echarts-theme";
import { normalizeTaskType } from "@/lib/taskType";

export function AdvancedChartsPage() {
  const { t } = useTranslation();
  const { theme } = useThemeStore();
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as any;
  const isDark = theme === "dark";
  const echartsTheme = chartTheme();

  const targetType = search.type || "task";
  const targetId = search.id || "";
  const timeRange = search.range || "24h";

  const setSearchParams = (params: any) => {
    navigate({ search: params });
  };

  const getTimeRange = () => {
    const end = dayjs().toISOString();
    let start = dayjs().subtract(24, "hour").toISOString();
    if (timeRange === "1h") start = dayjs().subtract(1, "hour").toISOString();
    if (timeRange === "7d") start = dayjs().subtract(7, "day").toISOString();
    return { start, end };
  };

  const { data: tasks } = useQuery({
    queryKey: ["tasks"],
    queryFn: () => apiGet("/tasks"),
  });

  const { data: sites } = useQuery({
    queryKey: ["sites"],
    queryFn: () => apiGet("/sites"),
  });

  const selectedTaskType = normalizeTaskType(
    tasks?.find((task: any) => String(task.id) === String(targetId))?.taskType,
  );

  const { data: chartData, isLoading } = useQuery({
    queryKey: ["charts", targetType, targetId, timeRange, selectedTaskType],
    queryFn: async () => {
      const { start, end } = getTimeRange();
      if (targetType === "task" && selectedTaskType === "websocket") {
        const detail = await apiGet(`/tasks/${targetId}/detail-series`, { start, end });
        const buckets = new Map<string, { time: string; latency: number; success: number; count: number }>();
        (detail?.series?.items || []).forEach((row: any) => {
          const key = String(row.timestamp);
          const count = Number(row.sampleCount) || 1;
          const bucket = buckets.get(key) || { time: key, latency: 0, success: 0, count: 0 };
          bucket.latency += (Number(row.responseTime) || 0) * count;
          bucket.success += (Number(row.successRate) || 0) * count;
          bucket.count += count;
          buckets.set(key, bucket);
        });
        return Array.from(buckets.values()).sort((a, b) => dayjs(a.time).valueOf() - dayjs(b.time).valueOf()).map((bucket) => ({
          time: bucket.time,
          avgLatency: bucket.latency / bucket.count,
          failRate: 100 - bucket.success / bucket.count,
        }));
      }
      const endpoint =
        targetType === "task" ? "/aggregation/ping" : "/aggregation/site";
      const params: any =
        targetType === "task"
          ? { taskId: targetId, start, end }
          : { siteId: targetId, start, end };
      return apiGet(endpoint, params);
    },
    enabled: !!targetId && (targetType !== "task" || !!selectedTaskType),
  });

  const chartOption = {
    ...baseChartOption(),
    tooltip: { ...baseChartOption().tooltip, trigger: "axis" },
    legend: {
      data: [t("charts.latency"), t("charts.successRate")],
      bottom: 0,
      textStyle: { color: echartsTheme.mutedForeground },
    },
    grid: {
      left: "3%",
      right: "4%",
      top: "10%",
      bottom: "15%",
      containLabel: true,
    },
    xAxis: {
      type: "category",
      data:
        chartData?.map((d: any) =>
          dayjs(d.time || d.dt).format("MM-DD HH:mm"),
        ) || [],
      axisLabel: { color: echartsTheme.mutedForeground },
    },
    yAxis: [
      {
        type: "value",
        name: t("charts.latency"),
        position: "left",
        axisLabel: { color: echartsTheme.mutedForeground },
        splitLine: { lineStyle: { color: echartsTheme.border } },
      },
      {
        type: "value",
        name: t("charts.successRate"),
        position: "right",
        min: 0,
        max: 100,
        axisLabel: { color: echartsTheme.mutedForeground },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: t("charts.latency"),
        type: "line",
        smooth: true,
        connectNulls: false,
        symbol: "none",
        showSymbol: false,
        data:
          chartData?.map((d: any) => normalizeLineValue(Number(d.avgLatency ?? d.rtt_avg))) ||
          [],
        itemStyle: { color: echartsTheme.chart1 },
        areaStyle: { color: echartsTheme.chart1 },
      },
      {
        name: t("charts.successRate"),
        type: "line",
        yAxisIndex: 1,
        smooth: true,
        connectNulls: false,
        symbol: "none",
        showSymbol: false,
        data:
          chartData?.map(
            (d: any) => {
              const failRate = Number(d.failRate);
              if (Number.isFinite(failRate)) {
                return normalizeLineValue(100 - failRate);
              }

              const packetLoss = Number(d.packet_loss);
              if (Number.isFinite(packetLoss)) {
                return normalizeLineValue(100 - packetLoss * 100);
              }

              return null;
            },
          ) || [],
        itemStyle: { color: echartsTheme.chart2 },
      },
    ],
  };

  return (
    <div className="page-shell">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h2 className="page-title">
            {t("charts.title")}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            value={targetType}
            onValueChange={(v) =>
              setSearchParams({ type: v, id: "", range: timeRange })
            }
          >
            <TabsList>
              <TabsTrigger value="task">{t("nav.task")}</TabsTrigger>
              <TabsTrigger value="site">{t("nav.site")}</TabsTrigger>
            </TabsList>
          </Tabs>

          <Select
            value={targetId}
            onValueChange={(v) =>
              setSearchParams({ type: targetType, id: v, range: timeRange })
            }
          >
            <SelectTrigger className="w-[200px]">
              <SelectValue
                placeholder={t(
                  targetType === "task" ? "task.selectTask" : "site.select",
                )}
              />
            </SelectTrigger>
            <SelectContent>
              {targetType === "task"
                ? tasks?.map((t: any) => (
                    <SelectItem key={t.id} value={t.id.toString()}>
                      {t.name}
                    </SelectItem>
                  ))
                : sites?.map((s: any) => (
                    <SelectItem key={s.id} value={s.id.toString()}>
                      {s.name}
                    </SelectItem>
                  ))}
            </SelectContent>
          </Select>

          <Select
            value={timeRange}
            onValueChange={(v) =>
              setSearchParams({ type: targetType, id: targetId, range: v })
            }
          >
            <SelectTrigger className="w-[120px]">
              <Clock className="mr-2 h-4 w-4 opacity-50" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1h">1 {t("common.hour")}</SelectItem>
              <SelectItem value="24h">24 {t("common.hour")}</SelectItem>
              <SelectItem value="7d">7 {t("common.day")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {!targetId ? (
        <Card className="border-dashed h-[400px] flex flex-col items-center justify-center text-muted-foreground">
          <BarChart3 className="h-16 w-16 mb-4 opacity-10" />
          <p>{t(targetType === "task" ? "task.selectTask" : "site.select")}</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-xl font-medium">
                {targetType === "task"
                  ? tasks?.find((t: any) => t.id.toString() === targetId)?.name
                  : sites?.find((s: any) => s.id.toString() === targetId)?.name}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="h-[450px] flex items-center justify-center">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <PerformanceECharts
                  option={chartOption}
                  style={{ height: "450px", width: "100%" }}
                  theme={isDark ? "dark" : ""}
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
