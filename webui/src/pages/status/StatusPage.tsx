import { useEffect } from "react";
import { useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { PerformanceECharts } from "@/components/common/PerformanceECharts";

const states: Record<string, { label: string; color: string }> = {
  operational: { label: "运行正常", color: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  degraded: { label: "部分服务异常", color: "text-amber-800 bg-amber-50 border-amber-200" },
  outage: { label: "服务异常", color: "text-red-700 bg-red-50 border-red-200" },
  unknown: { label: "数据不足或已过期", color: "text-slate-700 bg-slate-100 border-slate-200" },
  paused: { label: "监测已暂停", color: "text-slate-700 bg-slate-100 border-slate-200" },
};
interface HealthPoint {
  timestamp: string;
  successRate: number | null;
}
interface PublicPage {
  name: string; description: string; status: string; generatedAt: string; dataAvailable: boolean;
  components: { name: string; status: string; lastCheckedAt?: string; successRate24h?: number }[];
  healthHistory: HealthPoint[];
}

const hourFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });

function HealthHistory({ history, available }: { history: HealthPoint[]; available: boolean }) {
  return (
    <section aria-labelledby="health-history" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id="health-history" className="font-semibold">最近 24 小时健康趋势</h2>
      {available && history.some(point => point.successRate != null) ? (
        <>
          <p className="mt-1 text-sm text-slate-600">每小时探测成功率</p>
          <PerformanceECharts style={{ height: 180 }} option={{
            animation: false,
            aria: { enabled: true },
            grid: { left: 46, right: 18, top: 18, bottom: 28 },
            tooltip: {
              trigger: "axis", confine: true, renderMode: "richText",
              valueFormatter: (value: unknown) => typeof value === "number" && Number.isFinite(value)
                ? `${value.toFixed(2)}%` : "暂无样本",
            },
            xAxis: {
              type: "time", min: "dataMin", max: "dataMax", splitNumber: 5,
              axisLabel: { hideOverlap: true, formatter: (time: number) => hourFormat.format(time) },
            },
            yAxis: { type: "value", min: 0, max: 100, interval: 25, axisLabel: { formatter: "{value}%" } },
            series: [{
              name: "探测成功率", type: "line", connectNulls: false, symbol: "circle", symbolSize: 5,
              itemStyle: { color: "#047857" }, encode: { x: 0, y: 1, tooltip: 1 },
              data: history.map(point => [Date.parse(point.timestamp), point.successRate]),
            }],
          }} />
        </>
      ) : <p className="mt-2 text-sm text-slate-500">{available ? "最近 24 小时暂无探测样本。" : "历史数据暂不可用。"}</p>}
    </section>
  );
}

export function StatusPage() {
  const { slug, tenantIdentifier } = useParams({ strict: false }) as { slug: string; tenantIdentifier?: string };
  const endpoint = tenantIdentifier
    ? `/public/status/tenant/${encodeURIComponent(tenantIdentifier)}/${encodeURIComponent(slug)}`
    : `/public/status/${encodeURIComponent(slug)}`;
  const query = useQuery({
    queryKey: ["public-status", tenantIdentifier, slug],
    queryFn: ({ signal }) => api<PublicPage>(endpoint, { anonymous: true, cache: "no-store", signal }),
    staleTime: 0,
    refetchInterval: 5_000,
    refetchIntervalInBackground: true,
    retry: 1,
  });
  useEffect(() => {
    const previous = document.title;
    document.title = query.data && !query.isError ? `${query.data.name} · 服务状态` : "服务状态 · WatchTower";
    return () => { document.title = previous; };
  }, [query.data?.name, query.isError]);
  const page = query.isError ? undefined : query.data;
  const overall = states[page?.status || "unknown"] || states.unknown;
  return (
    <main className="min-h-svh bg-slate-50 px-4 py-12 text-slate-900 sm:py-20">
      <div className="mx-auto max-w-3xl space-y-8">
        <header className="space-y-3">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{page?.name || "服务状态"}</h1>
          {page?.description && <p className="whitespace-pre-line text-slate-600">{page.description}</p>}
        </header>
        {query.isLoading ? <p role="status">正在获取最新状态…</p> : query.isError ? (
          <div role="alert" className="rounded-xl border bg-white p-6"><p>{query.error.message}</p><Button className="mt-4" variant="outline" onClick={() => query.refetch()}>重试</Button></div>
        ) : page && <>
          <section aria-live="polite" className={`rounded-xl border p-6 ${overall.color}`}>
            <h2 className="text-xl font-semibold">{overall.label}</h2>
            {!page.dataAvailable && <p className="mt-2 text-sm">数据暂不可用</p>}
          </section>
          <HealthHistory history={page.healthHistory ?? []} available={page.dataAvailable} />
          <section aria-label="服务组件" className="divide-y rounded-xl border border-slate-200 bg-white">
            {page.components.length === 0 && <p className="p-6 text-slate-500">尚未添加监测服务。</p>}
            {page.components.map((component, index) => {
              const state = states[component.status] || states.unknown;
              return <article key={index} className="space-y-3 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-medium">{component.name}</h3><span className={`rounded-full border px-3 py-1 text-xs font-medium ${state.color}`}>{state.label}</span></div>
                <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                  <span>最近 24 小时采样成功率：{component.successRate24h == null ? "暂无数据" : `${component.successRate24h.toFixed(2)}%`}</span>
                  <span>最后探测：{component.lastCheckedAt ? new Date(component.lastCheckedAt).toLocaleString() : "暂无数据"}</span>
                </div>
              </article>;
            })}
          </section>
          <footer className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <p>更新于 {new Date(page.generatedAt).toLocaleString()} · 每 5 秒自动刷新</p>
            <Button variant="ghost" size="sm" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw size={14} className={query.isFetching ? "animate-spin" : ""} />刷新</Button>
          </footer>
        </>}
      </div>
    </main>
  );
}
