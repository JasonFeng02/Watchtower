import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";

import { PerformanceECharts } from "@/components/common/PerformanceECharts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { apiGet } from "@/lib/api";

import { queryKeys, type QueryScope } from "@/lib/queryKeys";
import {
  SPARKLINE_REFRESH_MS,
  normalizeSparklineResponse,
  sparklineQueryParams,
  summarizeSparkline,
  type SparkPoint,
  type SparklineMap,
} from "@/lib/sparkline";

const MAX_SPARKLINE_TASKS = 100;

// Tracks which keyed elements are (nearly) on screen so cards only load data
// while visible. Without IntersectionObserver every registered id is visible.
export function useVisibleIds() {
  const [visible, setVisible] = useState<ReadonlySet<string>>(() => new Set());
  const observer = useRef<IntersectionObserver | null>(null);
  const idByElement = useRef(new Map<Element, string>());
  const elementById = useRef(new Map<string, Element>());
  const callbacks = useRef(new Map<string, (el: Element | null) => void>());
  const pending = useRef(new Map<string, boolean>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setVisible((prev) => {
        let changed = false;
        const next = new Set(prev);
        pending.current.forEach((isVisible, id) => {
          if (isVisible && !next.has(id)) {
            next.add(id);
            changed = true;
          } else if (!isVisible && next.has(id)) {
            next.delete(id);
            changed = true;
          }
        });
        pending.current.clear();
        return changed ? next : prev;
      });
    }, 150);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = idByElement.current.get(entry.target);
          if (id) pending.current.set(id, entry.isIntersecting);
        });
        flush();
      },
      { rootMargin: "200px 0px" },
    );
    observer.current = obs;
    idByElement.current.forEach((_id, el) => obs.observe(el));
    return () => {
      obs.disconnect();
      observer.current = null;
      clearTimeout(timer.current);
    };
  }, [flush]);

  const register = useCallback(
    (id: string) => {
      let cb = callbacks.current.get(id);
      if (!cb) {
        cb = (el: Element | null) => {
          const prev = elementById.current.get(id);
          if (prev && prev !== el) {
            observer.current?.unobserve(prev);
            idByElement.current.delete(prev);
            elementById.current.delete(id);
            pending.current.set(id, false);
            flush();
          }
          if (el && prev !== el) {
            idByElement.current.set(el, id);
            elementById.current.set(id, el);
            if (observer.current) observer.current.observe(el);
            else {
              pending.current.set(id, true);
              flush();
            }
          }
        };
        callbacks.current.set(id, cb);
      }
      return cb;
    },
    [flush],
  );

  return { visible, register };
}

interface SparklineSource {
  scope: QueryScope;
  isTenant: boolean;
  hours: number;
  probeId?: string;
}

// Loads sparklines for the visible task ids with one batched request,
// refreshing every SPARKLINE_REFRESH_MS. Results for cards that scrolled away
// are retained so scrolling back does not flash a spinner.
export function useTaskSparklines(visibleIds: ReadonlySet<string>, source: SparklineSource) {
  const ids = useMemo(
    () => Array.from(visibleIds).sort((a, b) => Number(a) - Number(b)),
    [visibleIds],
  );
  const sourceKey = `${source.scope}|${source.hours}|${source.probeId ?? ""}`;
  const query = useQuery({
    queryKey: [...queryKeys.quality.taskSparklines(source.scope, ids.map(Number), source.hours), source.probeId ?? ""],
    queryFn: async () => {
      const path = source.isTenant ? "/tenant/observability/quality/task-sparklines" : "/quality/task-sparklines";
      const series: SparklineMap = {};
      for (let start = 0; start < ids.length; start += MAX_SPARKLINE_TASKS) {
        const params = sparklineQueryParams(ids.slice(start, start + MAX_SPARKLINE_TASKS), source.hours, source.probeId);
        const data = await apiGet(path, params);
        Object.assign(series, normalizeSparklineResponse(data));
      }
      return series;
    },
    enabled: ids.length > 0,
    refetchInterval: SPARKLINE_REFRESH_MS,
    placeholderData: keepPreviousData,
  });

  const [merged, setMerged] = useState<{ key: string; series: SparklineMap }>(() => ({
    key: sourceKey,
    series: {},

  }));
  useEffect(() => {
    if (merged.key !== sourceKey) setMerged({ key: sourceKey, series: {} });
  }, [merged.key, sourceKey]);
  useEffect(() => {
    if (!query.data || query.isPlaceholderData) return;
    setMerged((prev) => {
      const base = prev.key === sourceKey ? prev : { key: sourceKey, series: {} };
      const series = { ...base.series };
      ids.forEach((id) => {
        series[id] = query.data[id] ?? [];
      });
      return { key: sourceKey, series };
    });
    // ids intentionally omitted: data always corresponds to the ids in its key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data, query.isPlaceholderData, sourceKey]);

  return {
    series: merged.key === sourceKey ? merged.series : {},
    isError: query.isError,
    refetch: query.refetch,
  };
}

function formatMs(value: number | null) {
  if (value === null) return "-";
  return value >= 100 ? `${Math.round(value)} ms` : `${value.toFixed(1)} ms`;
}

interface TaskSparklineCardProps {
  language?: string;
  id: string;
  register: (id: string) => (el: Element | null) => void;
  title: ReactNode;
  badge?: ReactNode;
  points: SparkPoint[] | undefined;
  hoursLabel: string;
  isError?: boolean;
  color?: string;
  isDark?: boolean;
  onOpen?: () => void;
}

export const TaskSparklineCard = memo(function TaskSparklineCard({
  language,
  id,
  register,
  title,
  badge,
  points,
  hoursLabel,
  isError,
  color = "#2563eb",
  isDark,
  onOpen,
}: TaskSparklineCardProps) {
  const { t } = useTranslation(undefined, { lng: language });
  const summary = useMemo(() => summarizeSparkline(points ?? []), [points]);
  const hasData = !!points && points.some((p) => p.total > 0);
  const option = useMemo(() => {
    const axisColor = isDark ? "#a1a1aa" : "#71717a";
    const split = isDark ? "#27272a" : "#f4f4f5";
    return {
      animation: false,
      grid: { left: 42, right: 36, top: 20, bottom: 26 },
      legend: { show: false },
      tooltip: { trigger: "axis", confine: true },
      xAxis: {
        type: "time",
        axisLabel: { color: axisColor, fontSize: 10, formatter: (v: number) => dayjs(v).format("HH:mm") },
        axisTick: { show: false },
      },
      yAxis: [
        { type: "value", name: "", axisLabel: { color: axisColor, fontSize: 10 }, splitLine: { lineStyle: { color: split } } },
        { type: "value", min: 0, max: 100, axisLabel: { color: axisColor, fontSize: 10, formatter: "{value}%" }, splitLine: { show: false } },
      ],
      series: [
        {
          name: `${t("sparkline.latency")} (ms)`,
          type: "line",
          smooth: true,
          connectNulls: false,
          symbol: "none",
          lineStyle: { width: 2, color },
          itemStyle: { color },
          areaStyle: { color: `${color}18` },
          data: (points ?? []).map((p) => [p.t, p.avgLatencyMs === null ? null : Number(p.avgLatencyMs.toFixed(2))]),
        },
        {
          name: `${t("sparkline.success")} (%)`,
          type: "line",
          yAxisIndex: 1,
          step: "middle",
          symbol: "none",
          lineStyle: { width: 1, color: "#16a34a", opacity: 0.6 },
          itemStyle: { color: "#16a34a" },
          data: (points ?? []).map((p) => [p.t, p.total > 0 ? Number(((p.success / p.total) * 100).toFixed(1)) : null]),
        },
      ],
    };
  }, [color, isDark, points, t]);

  return (
    <Card ref={register(id) as any} className="group cursor-pointer" onClick={onOpen}>
      <CardHeader className="space-y-0 p-4 pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="truncate text-sm font-semibold text-foreground">{title}</span>
            {badge}
          </div>
          <div className="shrink-0 text-right text-[11px] text-muted-foreground">
            <div>{hoursLabel} {t("sparkline.success")} {summary.successRate === null ? "-" : `${summary.successRate.toFixed(2)}%`}</div>
            <div>{t("sparkline.latency")} {formatMs(summary.avgLatencyMs)}</div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <div className="h-[180px] w-full">
          {isError && !hasData ? (
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">{t("sparkline.error")}</div>
          ) : points === undefined ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          ) : !hasData ? (
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">{t("sparkline.empty")}</div>
          ) : (
            <PerformanceECharts
              option={option}
              style={{ height: "100%", width: "100%" }}
              lttbThreshold={400}
              disableLineSampling
              opts={{ renderer: "canvas" }}
              theme={isDark ? "dark" : ""}
            />
          )}
        </div>

      </CardContent>
    </Card>
  );
});
