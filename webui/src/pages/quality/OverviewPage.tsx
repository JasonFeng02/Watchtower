import { queryKeys } from "@/lib/queryKeys";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { apiGet } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { getTaskTypeLabel, normalizeTaskType } from "@/lib/taskType";
import {
  Activity,
  ClipboardList,
  AlertTriangle,
  Loader2,
  Database,
  Network,
  ShieldCheck,
} from "lucide-react";
import { PerformanceECharts } from "@/components/common/PerformanceECharts";
import { useThemeStore } from "@/stores";
import dayjs from "dayjs";
import { normalizeLineValue } from "@/lib/line-gap";
import { baseChartOption, chartTheme } from "@/lib/echarts-theme";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function OverviewPage() {
  const { t } = useTranslation();
  const { theme } = useThemeStore();
  const { isTenant } = useWorkspace();
  const isDark = theme === "dark";
  const [topN, setTopN] = useState("all");

  const { data: adminSummary } = useQuery({
    queryKey: ["overview", "summary"],
    queryFn: () => apiGet("/overview/summary"),
    enabled: !isTenant,
    refetchInterval: 60 * 1000,
  });

  const { data: commandPanel, isLoading: commandLoading } = useQuery({
    queryKey: ["overview", "command"],
    queryFn: () => apiGet("/overview/command"),
    enabled: !isTenant,
    refetchInterval: 60 * 1000,
    retry: false,
  });

  const { data: adminActiveAlerts = [] } = useQuery({
    queryKey: ["overview", "active-alerts"],
    queryFn: () => apiGet("/alerts/active"),
    enabled: !isTenant,
    refetchInterval: 30 * 1000,
  });

  const { data: trends, isLoading: trendsLoading } = useQuery({
    queryKey: ["overview", "site-scoreboard", 12],
    queryFn: () => apiGet("/sites/profile/scoreboard", { hours: 12 }),
    enabled: !isTenant,
    refetchInterval: 60 * 1000,
  });

  const { data: tenantTasks = [] } = useQuery({
    queryKey: queryKeys.tasks.scope("tenant"),
    queryFn: () => apiGet<any[]>("/tenant/tasks"),
    enabled: isTenant,
    refetchInterval: 60 * 1000,
  });

  const { data: tenantProbes = [] } = useQuery({
    queryKey: queryKeys.probes.scope("tenant"),
    queryFn: () => apiGet<any[]>("/tenant/probes"),
    enabled: isTenant,
    refetchInterval: 60 * 1000,
  });

  const { data: tenantProfile } = useQuery({
    queryKey: ["tenant", "profile"],
    queryFn: () => apiGet<any>("/tenant/profile"),
    enabled: isTenant,
    refetchInterval: 60 * 1000,
  });

  const { data: tenantActiveAlerts = [] } = useQuery({
    queryKey: ["tenant", "ops", "active-alerts"],
    queryFn: () => apiGet<any[]>("/tenant/ops/active-alerts"),
    enabled: isTenant,
    refetchInterval: 30 * 1000,
  });

  const { data: tenantQuality, isLoading: tenantQualityLoading } = useQuery({
    queryKey: ["tenant", "observability", "quality", "overview"],
    queryFn: () =>
      apiGet<any>("/tenant/observability/quality/overview", {
        start: dayjs().subtract(24, "hour").toISOString(),
        end: dayjs().toISOString(),
      }),
    enabled: isTenant,
    refetchInterval: 60 * 1000,
  });

  const summary = useMemo(() => {
    if (!isTenant) return adminSummary;
    const probeList = Array.isArray(tenantProbes) ? tenantProbes : [];
    const taskList = Array.isArray(tenantTasks) ? tenantTasks : [];
    const alertList = Array.isArray(tenantActiveAlerts) ? tenantActiveAlerts : [];
    const probeOnline = probeList.filter((p: any) => p?.online).length;
    const probeTotal = probeList.length;
    const probeOffline = Math.max(0, probeTotal - probeOnline);
    const taskTypes: Record<string, number> = {};
    taskList.forEach((task: any) => {
      const tt = normalizeTaskType(task?.taskType);
      if (tt) taskTypes[tt] = (taskTypes[tt] || 0) + 1;
    });
    const successRate = tenantQuality?.summary?.successRate;
    const score =
      typeof successRate === "number"
        ? Math.round(successRate)
        : probeTotal > 0
          ? Math.round((probeOnline / probeTotal) * 100)
          : 0;
    return {
      totalProbes: probeTotal,
      totalTasks: taskList.length,
      totalAlerts: alertList.length,
      score,
      probeOnline,
      probeOffline,
      probeTotal,
      taskTypes,
    };
  }, [adminSummary, isTenant, tenantActiveAlerts, tenantProbes, tenantQuality, tenantTasks]);

  const activeAlerts = isTenant ? tenantActiveAlerts : adminActiveAlerts;

  const trendItems = Array.isArray((trends as any)?.items)
    ? (trends as any).items
    : [];

  const getCurrentScore = (site: any) => {
    if (typeof site?.currentScore === "number") {
      return site.currentScore;
    }
    const points = Array.isArray(site?.series) ? site.series : [];
    if (points.length === 0) return 0;
    return Number(points[points.length - 1]?.score || 0);
  };

  const visibleTrendItems = useMemo(() => {
    if (topN === "all") return trendItems;
    const n = Number(topN);
    if (!Number.isFinite(n) || n <= 0) return trendItems;
    return [...trendItems]
      .sort((a: any, b: any) => getCurrentScore(a) - getCurrentScore(b))
      .slice(0, n);
  }, [topN, trendItems]);

  const timelineSet = new Set<string>();
  visibleTrendItems.forEach((site: any) => {
    const points = Array.isArray(site?.series) ? site.series : [];
    points.forEach((point: any) => {
      if (point?.time) {
        timelineSet.add(point.time);
      }
    });
  });

  const timeline = Array.from(timelineSet).sort(
    (a, b) => new Date(a).getTime() - new Date(b).getTime(),
  );
  const echartsTheme = chartTheme();

  const trendOption = {
    ...baseChartOption(),
    tooltip: {
      ...baseChartOption().tooltip,
      trigger: "axis",
    },
    legend: {
      type: "scroll",
      top: 0,
      textStyle: { color: echartsTheme.mutedForeground },
    },
    grid: {
      left: "3%",
      right: "4%",
      top: "16%",
      bottom: "12%",
      containLabel: true,
    },
    xAxis: {
      type: "category",
      data: timeline.map((time) => dayjs(time).format("HH:mm")),
      axisLabel: { color: echartsTheme.mutedForeground },
      axisLine: { lineStyle: { color: echartsTheme.border } },
    },
    yAxis: {
      type: "value",
      name: t("overview.siteScore"),
      min: 0,
      max: 100,
      axisLabel: { color: echartsTheme.mutedForeground },
      splitLine: { lineStyle: { color: echartsTheme.border } },
    },
    dataZoom: [
      { type: "inside", start: 0, end: 100 },
      {
        type: "slider",
        height: 18,
        bottom: 6,
        borderColor: echartsTheme.border,
      },
    ],
    series: visibleTrendItems.map((site: any) => {
      const pointMap = new Map<string, number | null>();
      (Array.isArray(site?.series) ? site.series : []).forEach((point: any) => {
        if (point?.time) {
          pointMap.set(point.time, normalizeLineValue(Number(point.score)));
        }
      });
      return {
        name: `${site?.name || `Site-${site?.siteId ?? ""}`} (${getCurrentScore(site).toFixed(1)})`,
        type: "line",
        smooth: true,
        symbol: "none",
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 2 },
        emphasis: { focus: "series" },
        data: timeline.map((ts) => (pointMap.has(ts) ? pointMap.get(ts) ?? null : null)),
      };
    }),
  };

  const getTaskTypeCount = (taskType: string) => {
    const taskTypes = summary?.taskTypes || {};
    return Object.entries(taskTypes).reduce((total, [rawType, count]) => {
      if (normalizeTaskType(rawType) !== taskType) return total;
      const numeric = Number(count);
      return total + (Number.isFinite(numeric) ? numeric : 0);
    }, 0);
  };

  const tenantTrend = Array.isArray(tenantQuality?.trend) ? tenantQuality.trend : [];
  const tenantTrendOption = {
    ...baseChartOption(),
    tooltip: {
      ...baseChartOption().tooltip,
      trigger: "axis",
    },
    legend: {
      data: ["成功率 (%)", "测量次数"],
      top: 0,
      textStyle: { color: echartsTheme.mutedForeground },
    },
    grid: {
      left: "3%",
      right: "4%",
      top: "16%",
      bottom: "12%",
      containLabel: true,
    },
    xAxis: {
      type: "time",
      axisLabel: { color: echartsTheme.mutedForeground, hideOverlap: true },
      axisLine: { lineStyle: { color: echartsTheme.border } },
    },
    yAxis: [
      {
        type: "value",
        name: "成功率 (%)",
        min: 0,
        max: 100,
        axisLabel: { color: echartsTheme.mutedForeground },
        splitLine: { lineStyle: { color: echartsTheme.border } },
      },
      {
        type: "value",
        name: "测量次数",
        minInterval: 1,
        axisLabel: { color: echartsTheme.mutedForeground },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: "测量次数",
        type: "bar",
        yAxisIndex: 1,
        itemStyle: { color: "#93c5fd" },
        data: tenantTrend.map((p: any) => [p.bucket * 1000, p.sampleCount]),
      },
      {
        name: "成功率 (%)",
        type: "line",
        smooth: true,
        symbol: "none",
        itemStyle: { color: "#059669" },
        lineStyle: { width: 2 },
        data: tenantTrend.map((p: any) => [p.bucket * 1000, p.successRate]),
      },
    ],
  };

  const command = useMemo(() => {
    if (!isTenant) return (commandPanel as any) || {};
    const probeList = Array.isArray(tenantProbes) ? tenantProbes : [];
    const taskList = Array.isArray(tenantTasks) ? tenantTasks : [];
    const probeOnline = probeList.filter((p: any) => p?.online).length;
    const probeTotal = probeList.length;
    const enabledTasks = taskList.filter((task: any) => task?.enabled !== false).length;
    const successRate = Number(tenantQuality?.summary?.successRate || 0);
    const alertList = Array.isArray(tenantActiveAlerts) ? tenantActiveAlerts : [];
    return {
      overallStatus: alertList.length > 0 ? "warning" : "healthy",
      score: summary?.score || 0,
      probes: {
        online: probeOnline,
        total: probeTotal,
        onlineRate: probeTotal > 0 ? (probeOnline / probeTotal) * 100 : 0,
      },
      tasks: {
        successRate,
        enabled: enabledTasks,
        total: taskList.length,
      },
    };
  }, [commandPanel, isTenant, summary?.score, tenantActiveAlerts, tenantProbes, tenantQuality, tenantTasks]);
  const commandStatus = String(command?.overallStatus || "");
  const commandScore = Number(command?.score || 0);
  const commandDiagnostics = Array.isArray(command?.diagnostics)
    ? command.diagnostics
    : [];
  const capacityRisks = Array.isArray(command?.capacityPlan?.risks)
    ? command.capacityPlan.risks
    : [];
  const topologyImpacts = Array.isArray(command?.topology?.impactedNodes)
    ? command.topology.impactedNodes
    : [];

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">{t("overview.title")}</h2>
        </div>
      </div>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <ShieldCheck className="h-4 w-4" />
            运行态指挥面板
          </h3>
          {(!isTenant && commandLoading) || (isTenant && tenantQualityLoading) ? (
            <Badge variant="outline">加载中</Badge>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  commandStatus === "critical" || commandStatus === "warning"
                    ? "destructive"
                    : "secondary"
                }
              >
                {commandStatus || "unknown"}
              </Badge>
              <Badge variant="outline">评分 {commandScore || "-"}</Badge>
            </div>
          )}
        </div>
        <div className="grid gap-4 lg:grid-cols-4">
          {(isTenant
            ? [
                {
                  label: "探针在线率",
                  value: `${Number(command?.probes?.onlineRate || 0).toFixed(1)}%`,
                  sub: `${command?.probes?.online || 0}/${command?.probes?.total || 0} 在线`,
                  icon: Activity,
                },
                {
                  label: "任务 24h 成功率",
                  value: `${Number(command?.tasks?.successRate || 0).toFixed(1)}%`,
                  sub: `${command?.tasks?.enabled || 0} 启用 / 共 ${command?.tasks?.total || 0}`,
                  icon: ClipboardList,
                },
                {
                  label: "任务配额",
                  value: `${tenantProfile?.usedTasks ?? command?.tasks?.total ?? 0} / ${tenantProfile?.limits?.maxTasks ?? "-"}`,
                  sub: `单任务探针上限 ${tenantProfile?.limits?.maxBoundProbesPerTask ?? "-"}`,
                  icon: Database,
                },
                {
                  label: "活跃告警",
                  value: `${Array.isArray(activeAlerts) ? activeAlerts.length : 0}`,
                  sub: tenantProfile?.name || "当前租户",
                  icon: AlertTriangle,
                },
              ]
            : [
                {
                  label: "探针在线率",
                  value: `${Number(command?.probes?.onlineRate || 0).toFixed(1)}%`,
                  sub: `${command?.probes?.online || 0}/${command?.probes?.total || 0} 在线`,
                  icon: Activity,
                },
                {
                  label: "任务 24h 成功率",
                  value: `${Number(command?.tasks?.successRate || 0).toFixed(1)}%`,
                  sub: `${command?.tasks?.enabled || 0} 启用 / 共 ${command?.tasks?.total || 0}`,
                  icon: ClipboardList,
                },
                {
                  label: "SLO 预算",
                  value: `${command?.slo?.exhausted || 0} 耗尽`,
                  sub: `${command?.slo?.warning || 0} 预警 / ${command?.slo?.enabled || 0} 启用`,
                  icon: AlertTriangle,
                },
                {
                  label: "数据链路",
                  value: command?.dataPlane?.status || "-",
                  sub: command?.dataPlane?.diagnosticsState || "system diagnostics",
                  icon: Database,
                },
              ]
          ).map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="rounded-lg border p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm text-muted-foreground">{item.label}</div>
                  <Icon className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="mt-2 text-2xl font-semibold">{item.value}</div>
                <div className="mt-1 truncate text-xs text-muted-foreground" title={item.sub}>
                  {item.sub}
                </div>
              </div>
            );
          })}
          {!isTenant && (
            <>
              <div className="rounded-lg border p-4 lg:col-span-2">
                <div className="mb-3 flex items-center gap-2 text-sm font-medium">
                  <Network className="h-4 w-4" />
                  拓扑影响
                </div>
                <div className="space-y-2">
                  {topologyImpacts.length === 0 ? (
                    <div className="text-sm text-muted-foreground">暂无高影响节点</div>
                  ) : (
                    topologyImpacts.slice(0, 4).map((item: any) => (
                      <div key={`${item.type}-${item.id}-${item.label}`} className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate">{item.label || `${item.type}#${item.id}`}</span>
                        <Badge variant="outline">{item.alertCount || 0} 条告警</Badge>
                      </div>
                    ))
                  )}
                </div>
              </div>
              <div className="rounded-lg border p-4 lg:col-span-2">
                <div className="mb-3 flex items-center gap-2 text-sm font-medium">
                  <AlertTriangle className="h-4 w-4" />
                  容量与诊断
                </div>
                <div className="space-y-2">
                  {capacityRisks.length === 0 && commandDiagnostics.length === 0 ? (
                    <div className="text-sm text-muted-foreground">暂无容量风险或诊断建议</div>
                  ) : (
                    <>
                      {capacityRisks.slice(0, 3).map((risk: any, idx: number) => (
                        <div key={`risk-${idx}`} className="text-sm">
                          <span className="font-medium">{risk.title || risk.status || "risk"}</span>
                          <span className="text-muted-foreground"> - {risk.message || risk.reason || "-"}</span>
                        </div>
                      ))}
                      {commandDiagnostics.slice(0, 3).map((item: any, idx: number) => (
                        <a key={`diag-${idx}`} className="block text-sm text-primary" href={item.url || "/diagnostics"}>
                          {item.label || "诊断链接"}
                        </a>
                      ))}
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("overview.probeCount")}
            </CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{summary?.totalProbes ?? "-"}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("overview.taskCount")}
            </CardTitle>
            <ClipboardList className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{summary?.totalTasks ?? "-"}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("overview.alertCount")}
            </CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{summary?.totalAlerts ?? "-"}</div>
          </CardContent>
        </Card>
      </div>

      {Array.isArray(activeAlerts) && activeAlerts.length > 0 && (
        <Card className="border-destructive/30 bg-destructive/5 p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              <div>
                <div className="font-medium">当前活跃告警 {activeAlerts.length} 条</div>
                <div className="text-sm text-muted-foreground">
                  {activeAlerts
                    .slice(0, 3)
                    .map((item: any) => item.alertRule || item.taskName || item.name || item.measurement)
                    .join(" / ")}
                </div>
              </div>
            </div>
            <Link
              className="text-sm font-medium text-primary"
              to={isTenant ? "/tenant/alert-active" : "/alert-active"}
            >
              查看活跃告警
            </Link>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="flex flex-col items-center justify-center p-6 lg:col-span-1">
          <CardTitle className="mb-4 text-base font-medium">
            {t("overview.healthScore")}
          </CardTitle>
          <div className="relative flex items-center justify-center">
            <svg className="h-40 w-40 -rotate-90" viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r="50"
                fill="none"
                className="stroke-muted"
                strokeWidth="8"
              />
              <circle
                cx="60"
                cy="60"
                r="50"
                fill="none"
                className="stroke-primary"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${((summary?.score || 0) / 100) * 314} 314`}
              />
            </svg>
            <span className="absolute text-4xl font-bold text-primary">
              {summary?.score ?? 0}
            </span>
          </div>
        </Card>

        <Card className="p-6 lg:col-span-1">
          <CardTitle className="mb-6 text-base font-medium">
            {t("overview.probeHealth")}
          </CardTitle>
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">
                  {t("probe.online")}
                </span>
                <span className="text-sm font-bold text-green-500">
                  {summary?.probeOnline ?? 0}
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-green-500 transition-all duration-500"
                  style={{
                    width: `${summary?.probeTotal ? (summary.probeOnline / summary.probeTotal) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">
                  {t("probe.offline")}
                </span>
                <span className="text-sm font-bold text-destructive">
                  {summary?.probeOffline ?? 0}
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-destructive transition-all duration-500"
                  style={{
                    width: `${summary?.probeTotal ? (summary.probeOffline / summary.probeTotal) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </Card>

        <Card className="p-6 lg:col-span-1">
          <CardTitle className="mb-6 text-base font-medium">
            {t("overview.taskTypeOverview")}
          </CardTitle>
          <div className="grid grid-cols-2 gap-4">
            {["ping", "http", "websocket", "dns", "filedownload", "webspeedtest", "cert", "sql", "mtr"].map((type) => (
              <div key={type} className="flex flex-col p-3 rounded-lg bg-muted/50">
                <span className="text-xs text-muted-foreground uppercase">
                  {getTaskTypeLabel(type)}
                </span>
                <span className="text-lg font-bold">{getTaskTypeCount(type)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-lg font-medium">
            {isTenant ? "24h 质量趋势" : t("overview.healthTrend")}
          </CardTitle>
          {!isTenant && (
            <div className="w-[220px]">
              <Select value={topN} onValueChange={setTopN}>
                <SelectTrigger>
                  <SelectValue placeholder={t("overview.lowScoreFilter")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("overview.lowScoreAll")}</SelectItem>
                  <SelectItem value="5">{t("overview.lowScoreTop", { n: 5 })}</SelectItem>
                  <SelectItem value="10">{t("overview.lowScoreTop", { n: 10 })}</SelectItem>
                  <SelectItem value="20">{t("overview.lowScoreTop", { n: 20 })}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </CardHeader>
        <CardContent>
          {(isTenant ? tenantQualityLoading : trendsLoading) ? (
            <div className="h-[350px] flex items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 mr-2 animate-spin" />
              Loading...
            </div>
          ) : isTenant ? (
            tenantTrend.length === 0 ? (
              <div className="h-[350px] flex items-center justify-center text-sm text-muted-foreground">
                {t("overview.noTrendData")}
              </div>
            ) : (
              <PerformanceECharts
                option={tenantTrendOption}
                style={{ height: "350px", width: "100%" }}
                theme={isDark ? "dark" : ""}
              />
            )
          ) : timeline.length === 0 ? (
            <div className="h-[350px] flex items-center justify-center text-sm text-muted-foreground">
              {t("overview.noTrendData")}
            </div>
          ) : (
            <PerformanceECharts
              option={trendOption}
              style={{ height: "350px", width: "100%" }}
              theme={isDark ? "dark" : ""}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
