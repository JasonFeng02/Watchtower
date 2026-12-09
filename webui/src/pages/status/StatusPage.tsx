import { useEffect } from "react";
import { useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";

const states: Record<string, { label: string; color: string }> = {
  operational: { label: "运行正常", color: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  degraded: { label: "部分服务异常", color: "text-amber-800 bg-amber-50 border-amber-200" },
  outage: { label: "服务异常", color: "text-red-700 bg-red-50 border-red-200" },
  unknown: { label: "数据不足或已过期", color: "text-slate-700 bg-slate-100 border-slate-200" },
  paused: { label: "监测已暂停", color: "text-slate-700 bg-slate-100 border-slate-200" },
};
interface PublicPage {
  name: string; description: string; status: string; generatedAt: string; dataAvailable: boolean;
  components: { name: string; status: string; lastCheckedAt?: string; successRate24h?: number }[];
}
export function StatusPage() {
  const { slug, tenantIdentifier } = useParams({ strict: false }) as { slug: string; tenantIdentifier?: string };
  const endpoint = tenantIdentifier
    ? `/public/status/tenant/${encodeURIComponent(tenantIdentifier)}/${encodeURIComponent(slug)}`
    : `/public/status/${encodeURIComponent(slug)}`;
  const query = useQuery({
    queryKey: ["public-status", tenantIdentifier, slug],
    queryFn: () => api<PublicPage>(endpoint, { anonymous: true }),
    refetchInterval: 30_000,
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
            <p>更新于 {new Date(page.generatedAt).toLocaleString()}</p>
            <Button variant="ghost" size="sm" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw size={14} className={query.isFetching ? "animate-spin" : ""} />刷新</Button>
          </footer>
        </>}
      </div>
    </main>
  );
}
