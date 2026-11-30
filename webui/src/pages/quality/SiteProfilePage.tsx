import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { apiGet } from "@/lib/api";
import { PerformanceECharts } from "@/components/common/PerformanceECharts";
import { normalizeLineValue } from "@/lib/line-gap";
import * as echarts from "echarts";
import { Activity, Loader2, MapPin } from "lucide-react";
import { useTheme } from "next-themes";

type SiteScorePoint = {
  time: string;
  score: number;
};

type SiteScoreRow = {
  siteId: number;
  name: string;
  slug: string;
  currentScore: number;
  currentAt?: string | null;
  series: SiteScorePoint[];
};

type SiteScoreboardResp = {
  hours: number;
  generatedAt?: string;
  items: SiteScoreRow[];
};

function scoreLevelClass(score: number) {
  if (score >= 90) return "text-emerald-500";
  if (score >= 70) return "text-amber-500";
  return "text-destructive";
}

function formatTimeLabel(input?: string | null) {
  if (!input) return "--";
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleString();
}

function buildTrendOption(row: SiteScoreRow, theme: string | undefined, t: (key: string) => string) {
  const points = Array.isArray(row.series) ? row.series : [];
  const labels = points.map((x) =>
    new Date(x.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  );
  const values = points.map((x) => normalizeLineValue(Number(x.score)));

  let minIdx = -1;
  let maxIdx = -1;
  values.forEach((v, idx) => {
    if (v === null || !Number.isFinite(v)) return;
    const minValue = minIdx >= 0 ? values[minIdx] : null;
    const maxValue = maxIdx >= 0 ? values[maxIdx] : null;
    if (minIdx === -1 || minValue === null || v < minValue) minIdx = idx;
    if (maxIdx === -1 || maxValue === null || v > maxValue) maxIdx = idx;
  });

  const markLineData: Array<{ name: string; xAxis: string }> = [];
  if (maxIdx >= 0 && labels[maxIdx]) markLineData.push({ name: "最高点", xAxis: labels[maxIdx] });
  if (minIdx >= 0 && labels[minIdx] && minIdx !== maxIdx) markLineData.push({ name: "最低点", xAxis: labels[minIdx] });

  const lineColor = theme === "dark" ? "rgba(96,165,250,1)" : "rgba(37,99,235,1)";
  const areaTopColor = theme === "dark" ? "rgba(96,165,250,0.35)" : "rgba(37,99,235,0.28)";
  const areaBottomColor = theme === "dark" ? "rgba(37,99,235,0.05)" : "rgba(37,99,235,0.03)";
  const dashColor = theme === "dark" ? "rgba(96,165,250,0.8)" : "rgba(37,99,235,0.7)";

  return {
    backgroundColor: "transparent",
    animation: true,
    grid: {
      left: "1%",
      right: "1%",
      bottom: "8%",
      top: "10%",
      containLabel: true,
    },
    tooltip: {
      trigger: "axis",
      borderRadius: 8,
      padding: [10, 12],
      backgroundColor: "hsl(var(--popover))",
      borderColor: "hsl(var(--border))",
      textStyle: {
        color: "hsl(var(--popover-foreground))",
      },
      valueFormatter: (v: unknown) => {
        const raw = Array.isArray(v) ? v[1] : v;
        const num = Number(raw);
        return Number.isFinite(num) ? `${num.toFixed(2)}` : "-";
      },
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: labels,
      axisLine: {
        lineStyle: {
          color: "hsl(var(--border))",
        },
      },
      axisLabel: {
        color: "hsl(var(--muted-foreground))",
        fontSize: 11,
      },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      min: 0,
      max: 100,
      axisLabel: {
        color: "hsl(var(--muted-foreground))",
        fontSize: 11,
      },
      splitLine: {
        lineStyle: {
          color: "hsl(var(--border))",
          type: "dashed",
        },
      },
    },
    series: [
      {
        name: t("siteProfile.scoreTrend"),
        type: "line",
        smooth: true,
        connectNulls: false,
        symbol: "none",
        showSymbol: false,
        lineStyle: {
          width: 2.8,
          color: lineColor,
        },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: areaTopColor },
            { offset: 1, color: areaBottomColor },
          ]),
        },
        itemStyle: {
          color: lineColor,
        },
        markLine: {
          symbol: ["none", "none"],
          silent: true,
          label: {
            show: true,
            color: dashColor,
            fontSize: 10,
            formatter: "{b}",
          },
          lineStyle: {
            type: "dashed",
            width: 1.5,
            color: dashColor,
          },
          data: markLineData,
        },
        data: values,
      },
    ],
  };
}

export function SiteProfilePage() {
  const { t } = useTranslation();
  const { resolvedTheme: theme } = useTheme();

  const { data, isLoading, error } = useQuery<SiteScoreboardResp>({
    queryKey: ["site-scoreboard", 12],
    queryFn: () => apiGet("/sites/profile/scoreboard", { hours: 12 }),
    refetchInterval: 60 * 1000,
  });

  const rows = Array.isArray(data?.items) ? data.items : [];

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">{t("siteProfile.title")}</h2>
        </div>
        <div className="text-xs text-muted-foreground">
          {t("siteProfile.updatedAt")}: {formatTimeLabel(data?.generatedAt)}
        </div>
      </div>

      {isLoading ? (
        <Card className="flex min-h-[320px] items-center justify-center shadow-sm">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </Card>
      ) : error ? (
        <Card className="flex min-h-[320px] items-center justify-center shadow-sm border-dashed bg-muted/10">
          <div className="text-sm text-muted-foreground">
            {String((error as Error)?.message || t("common.error"))}
          </div>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="flex min-h-[320px] items-center justify-center shadow-sm border-dashed bg-muted/10">
          <div className="flex flex-col items-center gap-3 text-center">
            <MapPin className="h-9 w-9 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">{t("siteProfile.emptySites")}</p>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {rows.map((row) => (
            <Card key={row.siteId} className="shadow-sm">
              <CardContent className="py-4">
                <div className="grid gap-4 items-stretch lg:grid-cols-[280px_minmax(0,1fr)]">
                  <div className="h-[180px] flex flex-col space-y-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-primary" />
                        <div className="font-semibold truncate">{row.name}</div>
                      </div>
                      <div className="text-xs text-muted-foreground font-mono">{row.slug}</div>
                      <div className="text-xs text-muted-foreground">
                        {t("siteProfile.updatedAt")}: {formatTimeLabel(row.currentAt)}
                      </div>
                    </div>
                    <div className="mt-auto rounded-lg border bg-background p-3 space-y-1">
                      <div className="text-xs text-muted-foreground flex items-center gap-1">
                        <Activity className="h-3.5 w-3.5" />
                        {t("siteProfile.realtimeScore")}
                      </div>
                      <div className={`flex items-end gap-1 text-3xl font-bold tracking-tight ${scoreLevelClass(Number(row.currentScore || 0))}`}>
                        {Number(row.currentScore || 0).toFixed(1)}
                        <span className="text-[11px] text-muted-foreground font-normal">/ 100</span>
                      </div>
                    </div>
                  </div>

                  <div className="h-[180px] w-full rounded-lg border bg-background/40 p-2">
                    <PerformanceECharts
                      option={buildTrendOption(row, theme, t)}
                      style={{ height: "100%", width: "100%" }}
                      lttbThreshold={300}
                      opts={{ renderer: "svg" }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
