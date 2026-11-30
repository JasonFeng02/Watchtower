import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { apiGet } from "@/lib/api";
import { PerformanceECharts } from "@/components/common/PerformanceECharts";

export function QualityPage() {
  const { t } = useTranslation();

  const { data: topFailures } = useQuery({
    queryKey: ["quality", "top-failures"],
    queryFn: () => apiGet("/quality/top/failures"),
  });

  const { data: topSlowHttp } = useQuery({
    queryKey: ["quality", "top-slow-http"],
    queryFn: () => apiGet("/quality/top/slow-http"),
  });

  const { data: topSlowPing } = useQuery({
    queryKey: ["quality", "top-slow-ping"],
    queryFn: () => apiGet("/quality/top/slow-ping"),
  });

  const renderTopKChart = (
    title: string,
    data: any[],
    xKey: string,
    yKey: string,
  ) => {
    if (!data || data.length === 0)
      return (
        <div className="flex h-[300px] items-center justify-center text-muted-foreground border-2 border-dashed rounded-lg">
          {t("common.noData")}
        </div>
      );

    const option = {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "var(--popover)",
        borderColor: "var(--border)",
        textStyle: { color: "var(--popover-foreground)" },
      },
      grid: {
        left: "3%",
        right: "4%",
        bottom: "3%",
        top: "10%",
        containLabel: true,
      },
      xAxis: {
        type: "value",
        splitLine: {
          lineStyle: { type: "dashed", color: "var(--border)" },
        },
        axisLabel: { color: "var(--muted-foreground)" },
      },
      yAxis: {
        type: "category",
        data: data.map((item) => item[xKey]).reverse(),
        axisLabel: {
          color: "var(--foreground)",
          width: 100,
          overflow: "truncate",
        },
        axisLine: { lineStyle: { color: "var(--border)" } },
      },
      series: [
        {
          name: title,
          type: "bar",
          data: data.map((item) => item[yKey]).reverse(),
          itemStyle: {
            color: "var(--primary)",
            borderRadius: [0, 4, 4, 0],
          },
          barWidth: "40%",
        },
      ],
    };

    return (
      <PerformanceECharts
        option={option}
        style={{ height: "300px", width: "100%" }}
      />
    );
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">
            {t("nav.quality")}
          </h2>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>{t("quality.topFailures")}</CardTitle>
            <CardDescription>
              Highest failure rates across all tasks
            </CardDescription>
          </CardHeader>
          <CardContent>
            {renderTopKChart(
              t("quality.failRate"),
              topFailures || [],
              "taskName",
              "failRate",
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>{t("quality.topSlowHttp")}</CardTitle>
            <CardDescription>Highest latency HTTP/TCP tasks</CardDescription>
          </CardHeader>
          <CardContent>
            {renderTopKChart(
              t("quality.latency"),
              topSlowHttp || [],
              "taskName",
              "avgLatency",
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>{t("quality.topSlowPing")}</CardTitle>
            <CardDescription>
              Highest round-trip time ICMP/Trace tasks
            </CardDescription>
          </CardHeader>
          <CardContent>
            {renderTopKChart(
              t("quality.latency"),
              topSlowPing || [],
              "taskName",
              "avgRtt",
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>{t("quality.topDnsHijack")}</CardTitle>
            <CardDescription>
              Tasks with potential DNS hijacking
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex h-[300px] items-center justify-center text-muted-foreground border-2 border-dashed rounded-lg bg-muted/20">
              Feature coming soon
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
