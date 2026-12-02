import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useParams } from "@tanstack/react-router";
import { apiGet } from "@/lib/api";
import { getTaskTypeLabel } from "@/lib/taskType";
import { useAuthStore } from "@/stores";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PerformanceECharts } from "@/components/common/PerformanceECharts";

type Resource = { id: number; name: string };
type Task = Resource & { taskType: string; enabled: boolean };
type Probe = Resource & { online: boolean; region: string };
type Stats = { sampleCount: number; successCount: number; successRate: number | null; avgLatencyMs: number | null; p95LatencyMs: number | null };
type Quality = { summary: Stats; trend: (Stats & { bucket: number })[]; groups: (Stats & { key: string })[] };
type LogValue = string | number | boolean | null;
type Log = Record<string, LogValue> & { timestamp: string; taskId: number; probeId: number; latencyMs: number; resultCode: number };
type Logs = { total: number; rows: Log[] };

const titles: Record<string, string> = {
  overview: "质量总览", "task-overview": "任务概览", "probe-overview": "探针质量概览",
};
const fields: Record<string, string> = {
  icmpTime: "平均 RTT (ms)", icmpBagCount: "发送包数", icmpBagLossCount: "丢包数", icmpLossRate: "丢包率 (%)",
  rttMin: "最短 RTT (ms)", rttMax: "最长 RTT (ms)", rttStddev: "RTT 标准差 (ms)",
  responseCode: "响应状态码", responseTime: "总响应 (ms)", dnsTime: "DNS 解析 (ms)", connectTime: "建立连接 (ms)",
  sslTime: "TLS 握手 (ms)", requestTime: "发送请求 (ms)", waitTime: "等待响应 (ms)", downloadTime: "下载 (ms)",
  responseSize: "响应大小 (B)", handshakeTime: "协议握手 (ms)", pingTime: "心跳 (ms)", messageTime: "消息往返 (ms)",
  isHijacked: "检测到劫持", connectionSuccess: "数据库连接成功", querySuccess: "查询成功",
  connectionTime: "数据库连接 (ms)", queryTime: "执行查询 (ms)", tracertHops: "实际跳数",
  targetReached: "到达目标", tracertTime: "路由平均延迟 (ms)", packetCount: "单跳包数", maxHops: "最大跳数", timeout: "超时 (ms)",
  downloadSize: "下载大小 (B)", downloadSpeed: "下载速度 (B/s)", firstByteTime: "首字节 (ms)", lastByteTime: "末字节 (ms)",
  firstPaintTime: "首次绘制 (ms)", firstScreenTime: "首屏 (ms)", domReadyTime: "DOM 就绪 (ms)", onLoadTime: "页面加载 (ms)",
  bytesDownload: "下载总量 (B)", downSpeed: "整页下载速度 (B/s)", resourceNum: "资源数",
  resourceErrorNum: "加载失败资源数", resourceTimeoutNum: "超时资源数", certValid: "证书有效", certExpiryDay: "剩余有效天数", certVersion: "证书版本",
};
const primary: Record<string, string> = {
  ping: "icmpLossRate", http: "responseCode", websocket: "handshakeTime", dns: "isHijacked", sql: "querySuccess",
  mtr: "tracertHops", filedownload: "downloadSpeed", webspeedtest: "firstScreenTime", cert: "certExpiryDay",
};
const emptyStats: Stats = { sampleCount: 0, successCount: 0, successRate: null, avgLatencyMs: null, p95LatencyMs: null };
const formatNumber = (value: number | null, unit = "") => value == null ? "—" : value.toLocaleString(undefined, { maximumFractionDigits: 2 }) + unit;
const formatLog = (value: LogValue) => typeof value === "number" ? formatNumber(value) : typeof value === "boolean" ? (value ? "是" : "否") : value ?? "—";
const timeLabel = (value: string | number) => new Date(value).toLocaleString();

function Filter({ label, value, onChange, options }: {
  label: string; value: string; onChange: (value: string) => void; options: { key: string; label: string }[];
}) {
  return <label className="grid gap-1 text-xs text-muted-foreground">
    {label}
    <select value={value} onChange={e => onChange(e.target.value)} className="h-9 max-w-60 rounded-md border bg-background px-2 text-sm text-foreground">
      {options.map(option => <option value={option.key} key={option.key}>{option.label}</option>)}
    </select>
  </label>;
}

function resourceOptions(items: Resource[], all?: string) {
  const options = items.map(item => ({ key: String(item.id), label: item.name }));
  return all ? [{ key: "", label: all }, ...options] : options;
}

function localInputTime(value: number) {
  const date = new Date(value);
  return new Date(value - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function DateFilter({ start, end, apply }: { start: number; end: number; apply: (start: number, end: number) => void }) {
  const [error, setError] = useState("");
  return <details className="w-full text-sm">
    <summary className="w-fit cursor-pointer text-muted-foreground">指定起止时间</summary>
    <form className="mt-2 flex flex-wrap items-end gap-3" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const from = new Date(String(form.get("start"))).getTime();
      const to = new Date(String(form.get("end"))).getTime();
      if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to || to > Date.now() || to - from > 7 * 86400_000) {
        setError("结束时间需晚于开始时间且不超过当前时间，单次查询最长 7 天");
        return;
      }
      setError("");
      apply(from, to);
    }}>
      {[["start", "开始时间", start], ["end", "结束时间", end]].map(([name, label, value]) =>
        <label key={name} className="grid gap-1 text-xs text-muted-foreground">{label}
          <input required type="datetime-local" name={String(name)} defaultValue={localInputTime(Number(value))}
            className="h-9 rounded-md border bg-background px-2 text-sm text-foreground"/>
        </label>)}
      <Button type="submit" variant="outline" size="sm">查询</Button>
      {error && <span role="alert" className="text-destructive">{error}</span>}
    </form>
  </details>;
}

function QualityView({ quality, feature, tasks, probes }: {
  quality: Quality; feature: string; tasks: Task[]; probes: Probe[];
}) {
  const { summary, trend, groups } = quality;
  const byKey = new Map(groups.map(group => [group.key, group]));
  const probeGroup = feature === "probe-overview";
  const dimension = probeGroup ? "探针" : feature === "task-overview" ? "任务" : "拨测协议";
  let resources: { key: string; name: string; detail?: string }[];
  if (probeGroup) {
    resources = probes.map(probe => ({ key: String(probe.id), name: probe.name, detail: [probe.region, probe.online ? "在线" : "离线"].filter(Boolean).join(" · ") }));
  } else if (feature === "task-overview") {
    resources = tasks.map(task => ({ key: String(task.id), name: task.name, detail: getTaskTypeLabel(task.taskType) + (task.enabled ? "" : " · 已停用") }));
  } else {
    resources = [...new Set(tasks.map(task => task.taskType))].map(tt => ({ key: tt, name: getTaskTypeLabel(tt) }));
  }
  resources.sort((a,b) => (byKey.get(b.key)?.sampleCount ?? 0) - (byKey.get(a.key)?.sampleCount ?? 0) || a.name.localeCompare(b.name));
  const cards = [
    ["测量次数", formatNumber(summary.sampleCount)], ["失败次数", formatNumber(summary.sampleCount - summary.successCount)],
    ["成功率", formatNumber(summary.successRate, "%")], ["平均时延", formatNumber(summary.avgLatencyMs, " ms")],
    ["P95 时延", formatNumber(summary.p95LatencyMs, " ms")],
  ];
  return <>
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
      {cards.map(([label,value]) => <div key={label} className="rounded-lg border bg-card p-4">
        <dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-2 text-xl font-semibold tabular-nums">{value}</dd>
      </div>)}
    </dl>
    <section className="rounded-lg border p-4"><h3 className="font-semibold">成功率与运行次数</h3>
      {trend.length ? <PerformanceECharts style={{ height: 235 }} notMerge option={{
        tooltip: { trigger: "axis" }, legend: { data: ["成功率 (%)", "测量次数"], top: 6 },
        grid: { left: 50, right: 48, top: 46, bottom: 34 },
        xAxis: { type: "time", axisLabel: { hideOverlap: true } },
        yAxis: [{ type: "value", max: 100 }, { type: "value", minInterval: 1 }],
        series: [
          { name: "测量次数", type: "bar", yAxisIndex: 1, itemStyle: {color:"#93c5fd"}, data: trend.map(p => [p.bucket * 1000, p.sampleCount]) },
          { name: "成功率 (%)", type: "line", itemStyle: {color:"#059669"}, data: trend.map(p => [p.bucket * 1000, p.successRate]) },
        ],
      }} /> : <p className="py-8 text-center text-sm text-muted-foreground">当前时间范围暂无拨测样本</p>}
    </section>
    <section className="rounded-lg border"><h3 className="px-4 py-3 font-semibold">{dimension}质量明细</h3>
      <Table><TableHeader><TableRow>{[dimension,"测量次数","失败次数","成功率","平均时延","P95 时延"].map(s => <TableHead key={s}>{s}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{resources.map(resource => {
          const stats = byKey.get(resource.key) ?? emptyStats;
          return <TableRow key={resource.key}><TableCell className="font-medium">{resource.name}
            {resource.detail && <div className="text-xs text-muted-foreground">{resource.detail}</div>}</TableCell>
            <TableCell>{stats.sampleCount}</TableCell><TableCell>{stats.sampleCount - stats.successCount}</TableCell>
            <TableCell>{formatNumber(stats.successRate, "%")}</TableCell><TableCell>{formatNumber(stats.avgLatencyMs," ms")}</TableCell>
            <TableCell>{formatNumber(stats.p95LatencyMs," ms")}</TableCell></TableRow>;
        })}
        {!resources.length && <TableRow><TableCell colSpan={6} className="py-6 text-center">当前范围内没有{dimension}</TableCell></TableRow>}
        </TableBody></Table>
    </section>
  </>;
}

function LogsView({ data, measurement, tasks, probes, page, size, onPage, onSize }: {
  data: Logs; measurement: string; tasks: Task[]; probes: Probe[]; page: number; size: number; onPage: (page: number) => void; onSize: (size: number) => void;
}) {
  const [detail, setDetail] = useState<Log | null>(null);
  const taskNames = new Map(tasks.map(item => [item.id, item.name]));
  const probeNames = new Map(probes.map(item => [item.id, item.name]));
  const mainField = primary[measurement];
  return <div className="rounded-lg border">
    <Table><TableHeader><TableRow>{["时间","任务","探针","结果","时延",fields[mainField],"操作"].map(label => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{data.rows.map((row, i) => <TableRow key={i}>
        <TableCell>{timeLabel(row.timestamp)}</TableCell><TableCell>{taskNames.get(row.taskId) ?? "—"}</TableCell>
        <TableCell>{probeNames.get(row.probeId) ?? "历史执行探针"}</TableCell><TableCell><Badge variant={row.resultCode === 2400 ? "secondary" : "destructive"}>{row.resultCode === 2400 ? "成功" : "失败"}</Badge></TableCell>
        <TableCell>{formatNumber(row.latencyMs," ms")}</TableCell><TableCell>{formatLog(row[mainField])}</TableCell>
        <TableCell><Button size="sm" variant="outline" onClick={() => setDetail(row)}>详情</Button></TableCell>
      </TableRow>)}
      {!data.rows.length && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">当前筛选条件下暂无运行日志</TableCell></TableRow>}
      </TableBody></Table>
    <div className="flex flex-wrap items-center justify-between gap-3 border-t p-3 text-sm">
      <span>共 {data.total} 条 · 第 {page} / {Math.max(1, Math.ceil(data.total / size))} 页</span>
      <div className="flex items-end gap-2">
        <Filter label="每页条数" value={String(size)} options={[10,25,50,100].map(n => ({key:String(n),label:String(n)}))} onChange={v => onSize(Number(v))}/>
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>上一页</Button>
        <Button size="sm" variant="outline" disabled={page * size >= data.total} onClick={() => onPage(page + 1)}>下一页</Button>
      </div>
    </div>
    {detail && <Dialog open onOpenChange={open => { if (!open) setDetail(null); }}>
      <DialogContent aria-describedby={undefined} className="max-h-[80vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{getTaskTypeLabel(measurement)} 运行详情</DialogTitle></DialogHeader>
        <p className="text-sm">{taskNames.get(detail.taskId)} · {probeNames.get(detail.probeId) ?? "历史执行探针"} · {timeLabel(detail.timestamp)}</p>
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div><dt className="text-muted-foreground">拨测结果码</dt><dd>{detail.resultCode}</dd></div>
          {Object.entries(fields).filter(([key]) => key in detail).map(([key,label]) => <div key={key}><dt className="text-muted-foreground">{label}</dt><dd>{formatLog(detail[key])}</dd></div>)}
        </dl>
      </DialogContent>
    </Dialog>}
  </div>;
}

function Workspace({ feature, base, identity }: { feature: string; base: string; identity: string }) {
  const measurement = feature.startsWith("logs/") ? feature.slice(5) : "";
  const [taskId,setTaskId] = useState("");
  const [probeId,setProbeId] = useState("");
  const [status,setStatus] = useState("");
  const [hours,setHours] = useState(24);
  const [end,setEnd] = useState(Date.now);
  const [customStart,setCustomStart] = useState<number | null>(null);
  const [page,setPage] = useState(1);
  const [size,setSize] = useState(25);
  const key = ["tenant-observability",base,identity];
  const tasks = useQuery({ queryKey: [...key,"tasks"], queryFn: () => apiGet<Task[]>(base + "/tasks") });
  const probes = useQuery({ queryKey: [...key,"probes"], queryFn: () => apiGet<Probe[]>(base + "/probes") });
  const taskOptions = (tasks.data ?? []).filter(t => !measurement || t.taskType === measurement);
  const probeOptions = probes.data ?? [];
  const start = customStart ?? end - hours * 3600000;
  const params: Record<string, string | number> = { start: new Date(start).toISOString(), end: new Date(end).toISOString() };
  if (taskId) params.taskId = taskId;
  if (probeId) params.probeId = probeId;
  const logs = useQuery({
    queryKey: [...key,"logs",measurement,params,status,page,size],
    queryFn: () => apiGet<Logs>(base + "/observability/logs/" + measurement,{...params,status,page,pageSize:size}),
    enabled: !!measurement,
  });
  const quality = useQuery({
    queryKey: [...key,"quality",feature,params], queryFn: () => apiGet<Quality>(base + "/observability/quality/" + feature,params),
    enabled: !measurement,
  });
  const query = measurement ? logs : quality;
  const error = tasks.error ?? probes.error ?? query.error;
  const refresh = () => {
    if (customStart == null) setEnd(Date.now());
    else void query.refetch();
    setPage(1);
    void tasks.refetch();
    void probes.refetch();
  };
  const periods = [1, 6, 24, 72, 168].map(n => ({
    key: String(n), label: n < 24 ? "最近 " + n + " 小时" : "最近 " + n / 24 + " 天",
  }));
  if (customStart != null) periods.push({ key: "custom", label: "指定时间范围" });
  return <div className="page-shell">
    <div className="page-header"><h2 className="page-title">{measurement ? getTaskTypeLabel(measurement) + " 日志" : titles[feature]}</h2>
      <Button size="sm" variant="outline" onClick={refresh}><RefreshCw className="size-4"/>刷新</Button></div>
    <div className="flex flex-wrap items-end gap-3">
      <Filter label="时间范围" value={customStart == null ? String(hours) : "custom"} options={periods}
        onChange={v => {setCustomStart(null);setHours(Number(v));setEnd(Date.now());setPage(1);}}/>
      <Filter label="任务" value={taskId} options={resourceOptions(taskOptions,"全部任务")} onChange={v => {setTaskId(v);setPage(1);}}/>
      <Filter label="探针" value={probeId} options={resourceOptions(probeOptions,"全部探针")} onChange={v => {setProbeId(v);setPage(1);}}/>
      {measurement && <Filter label="执行结果" value={status} options={[{key:"",label:"全部结果"},{key:"success",label:"成功"},{key:"failed",label:"失败"}]} onChange={v => {setStatus(v);setPage(1);}}/>}
      <DateFilter key={start + "/" + end} start={start} end={end} apply={(from, to) => {setCustomStart(from);setEnd(to);setPage(1);}}/>
    </div>
    {error ? <p role="alert" className="rounded-md border p-4 text-sm text-destructive">{error.message}</p> :
      tasks.isLoading || probes.isLoading || query.isLoading ? <p className="p-4 text-sm">正在读取运行数据…</p> :
      measurement && logs.data ? <LogsView key={[page,size,taskId,probeId,status,end].join("/")} data={logs.data} measurement={measurement} tasks={taskOptions} probes={probeOptions} page={page} size={size} onPage={setPage} onSize={n => {setSize(n);setPage(1);}}/> :
      quality.data && <QualityView quality={quality.data} feature={feature} tasks={taskOptions.filter(t => !taskId || t.id === Number(taskId))} probes={probeOptions.filter(p => !probeId || p.id === Number(probeId))}/>}
  </div>;
}

export function TenantObservabilityPage({ feature }: { feature: string }) {
  const user = useAuthStore(s => s.user);
  const { tenantId } = useParams({ strict: false });
  const base = tenantId ? "/tenants/" + encodeURIComponent(tenantId) : "/tenant";
  const identity = [user?.id,user?.tenantId,user?.roleType].join("/");
  return <Workspace key={[feature,base,identity].join("/")} feature={feature} base={base} identity={identity}/>;
}
