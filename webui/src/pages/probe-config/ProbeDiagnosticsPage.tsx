import type { ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import dayjs from "dayjs";
import { Activity, ArrowLeft, ListChecks, Loader2, Radio, RefreshCw, Send, Server } from "lucide-react";
import { toast } from "sonner";

import { apiGet, apiPost } from "@/lib/api";
import { getTaskTypeLabel } from "@/lib/taskType";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface ProbeTask {
  taskId: number;
  name: string;
  taskType: string;
  mode: string;
  enabled: boolean;
  updatedAt: string;
}

interface ProbeDiagnostics {
  probe: {
    id: number;
    name: string;
    version: string;
    ip: string;
    customIp: string;
    desc?: string;
    mac?: string;
    region?: string;
    networkType?: string;
  };
  status: {
    state: "online" | "offline";
    latestSeenAt: string | null;
    offlineThresholdSecond: number;
    heartbeatMeta: Record<string, unknown>;
  };
  nats: { connected: boolean };
  taskSync: {
    expectedConfigVersion: string;
    scheduledTaskCount: number;
    tasks: ProbeTask[];
    latestLogs: {
      appliedAt?: string;
      taskCount: number;
      success: boolean;
      configVersion: string;
      error?: string;
    }[];
  };
  taskCapacity?: {
    boundTaskCount: number;
    boundByType: Record<string, number>;
    instanceMaxTasks: number | null;
    maxConcurrentTasks: number | null;
    maxConcurrentPerType: number | null;
  };
}

function formatTime(timestamp?: string | null) {
  return timestamp ? dayjs(timestamp).format("YYYY-MM-DD HH:mm:ss") : "—";
}

function taskTypeName(type: string) {
  const label = getTaskTypeLabel(type);
  return label === "-" ? type || "未知" : label;
}

function formatConcurrency(limit?: number | null) {
  if (limit == null) return "未上报";
  return limit === 0 ? "不限" : limit;
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-all text-right font-medium tabular-nums">{children}</dd>
    </div>
  );
}

function ProbeDetails({ data }: { data: ProbeDiagnostics }) {
  const { probe, taskSync, taskCapacity: capacity } = data;
  const boundCount = capacity?.boundTaskCount ?? taskSync.tasks.length;
  const types = Object.entries(capacity?.boundByType ?? {}).sort(([a, n], [b, m]) => m - n || a.localeCompare(b));
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button><Server />查看探针详情</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>探针详情</DialogTitle>
          <DialogDescription className="break-all">{probe.name} · #{probe.id}</DialogDescription>
        </DialogHeader>
        <section>
          <div className="rounded-xl bg-muted/60 p-4">
            <h3 className="text-sm text-muted-foreground">当前绑定任务</h3>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{boundCount}</p>
            {types.length > 0 && (
              <ul aria-label="各类型绑定任务数" className="mt-3 flex flex-wrap gap-2">
                {types.map(([type, count]) => (
                  <li key={type} className="rounded-md border bg-card px-2 py-1 text-xs">
                    {taskTypeName(type)} <strong className="ml-1 tabular-nums">{count}</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <dl className="mt-3 divide-y text-sm">
            <InfoRow label="单探针最大绑定任务数">无独立上限</InfoRow>
            <InfoRow label="同类型最大绑定任务数">无独立上限</InfoRow>
            <InfoRow label="实例授权任务总数上限">{capacity?.instanceMaxTasks ?? "未提供"}</InfoRow>
          </dl>
        </section>
        <section className="border-t pt-4">
          <h3 className="text-sm font-semibold">执行并发（探针心跳上报）</h3>
          <dl className="mt-1 divide-y text-sm">
            <InfoRow label="全部任务最大并发数">{formatConcurrency(capacity?.maxConcurrentTasks)}</InfoRow>
            <InfoRow label="同类型任务最大并发数">{formatConcurrency(capacity?.maxConcurrentPerType)}</InfoRow>
          </dl>
        </section>
        {(probe.desc || probe.region || probe.networkType || probe.mac) && (
          <section className="border-t pt-4">
            <h3 className="text-sm font-semibold">注册信息</h3>
            <dl className="mt-1 divide-y text-sm">
              {probe.desc && <InfoRow label="探针描述">{probe.desc}</InfoRow>}
              {probe.region && <InfoRow label="区域">{probe.region}</InfoRow>}
              {probe.networkType && <InfoRow label="网络类型">{probe.networkType}</InfoRow>}
              {probe.mac && <InfoRow label="MAC 地址">{probe.mac}</InfoRow>}
            </dl>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DiagnosticsReport({ data }: { data: ProbeDiagnostics }) {
  const { probe, status, nats, taskSync, taskCapacity } = data;
  const lastAck = taskSync.latestLogs[0];
  const online = status.state === "online";
  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="min-w-0 self-stretch p-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 font-semibold"><Radio className="size-4" />探针连接</h3>
            <Badge variant={online ? "secondary" : "destructive"} className={online ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : undefined}>
              {online ? "在线" : "离线"}
            </Badge>
          </div>
          <dl className="mt-3 divide-y text-sm">
            <InfoRow label="最近心跳">{status.latestSeenAt ? formatTime(status.latestSeenAt) : "暂无心跳"}</InfoRow>
            <InfoRow label="离线阈值">{status.offlineThresholdSecond} 秒</InfoRow>
            <InfoRow label="探针 IP">{probe.customIp || probe.ip || "—"}</InfoRow>
            <InfoRow label="探针版本">{probe.version || "—"}</InfoRow>
            <InfoRow label="服务端 NATS">{nats.connected ? "已连接" : "未连接"}</InfoRow>
          </dl>
        </Card>
        <Card className="min-w-0 self-stretch p-5">
          <h3 className="flex items-center gap-2 font-semibold"><RefreshCw className="size-4" />任务同步</h3>
          <dl className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-muted/50 p-4">
            <div>
              <dt className="text-xs text-muted-foreground">绑定任务</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{taskCapacity?.boundTaskCount ?? taskSync.tasks.length}</dd>
            </div>
            <div className="border-l pl-4">
              <dt className="text-xs text-muted-foreground">预期下发定时任务</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{taskSync.scheduledTaskCount}</dd>
            </div>
          </dl>
          <dl className="mt-2 divide-y text-sm">
            <InfoRow label="预期配置版本"><code>{taskSync.expectedConfigVersion || "—"}</code></InfoRow>
            <InfoRow label="最近同步回执">
              {lastAck ? (
                <span className={lastAck.success ? "" : "text-destructive"}>
                  {lastAck.success ? "已应用" : "应用失败"} · {lastAck.taskCount} 个任务
                </span>
              ) : "暂无回执"}
            </InfoRow>
            {lastAck && (
              <>
                <InfoRow label="回执版本"><code>{lastAck.configVersion || "—"}</code></InfoRow>
                <InfoRow label="回执时间">{formatTime(lastAck.appliedAt)}</InfoRow>
                {lastAck.error && <InfoRow label="错误信息">{lastAck.error}</InfoRow>}
              </>
            )}
          </dl>
        </Card>
      </div>
      <Card className="min-w-0">
        <h3 className="flex items-center gap-2 border-b px-5 py-4 font-semibold">
          <ListChecks className="size-4" />已绑定任务
        </h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>任务名称</TableHead>
              <TableHead>类型</TableHead>
              <TableHead>模式</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>更新时间</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {taskSync.tasks.map(task => (
              <TableRow key={task.taskId}>
                <TableCell className="max-w-xs truncate font-medium" title={task.name}>{task.name}</TableCell>
                <TableCell><Badge variant="outline">{taskTypeName(task.taskType)}</Badge></TableCell>
                <TableCell>{task.mode === "Scheduled" ? "定时" : task.mode === "OneTime" ? "一次性" : task.mode}</TableCell>
                <TableCell>{task.enabled ? "已启用" : "已停用"}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">{formatTime(task.updatedAt)}</TableCell>
              </TableRow>
            ))}
            {taskSync.tasks.length === 0 && (
              <TableRow><TableCell colSpan={5} className="h-24 text-center text-muted-foreground">暂无绑定任务</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      <details className="rounded-xl border bg-card px-5 py-4 text-sm">
        <summary className="cursor-pointer font-semibold">心跳元数据</summary>
        <pre className="mt-4 max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(status.heartbeatMeta, null, 2)}</pre>
      </details>
    </>
  );
}

export function ProbeDiagnosticsPage() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { probeId?: number | string };
  const probeId = Number(search.probeId);
  const validProbe = Number.isSafeInteger(probeId) && probeId > 0;
  const query = useQuery({
    queryKey: ["probe-diagnostics", probeId],
    queryFn: () => apiGet<ProbeDiagnostics>("/prober/" + probeId + "/diagnostics"),
    enabled: validProbe,
    refetchInterval: 10000,
  });
  const notify = useMutation({
    mutationFn: () => apiPost("/prober/" + probeId + "/notify", { type: "notifySyncTasks" }),
    onSuccess: () => toast.success("同步通知已发送"),
    onError: (error: Error) => toast.error(error.message || "通知失败"),
  });
  const data = query.data;
  return (
    <div className="page-shell min-w-0 overflow-y-auto">
      <header className="page-header">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="outline" size="icon" aria-label="返回探针管理" onClick={() => navigate({ to: "/prober" })}><ArrowLeft /></Button>
          <div className="min-w-0">
            <h2 className="page-title">探针诊断</h2>
            {data && <p className="mt-1 break-all text-sm text-muted-foreground">{data.probe.name} · #{data.probe.id}</p>}
          </div>
        </div>
        {validProbe && (
          <div className="page-toolbar">
            {data && <ProbeDetails data={data} />}
            <Button variant="outline" onClick={() => notify.mutate()} disabled={!data || notify.isPending}>
              <Send />通知同步
            </Button>
            <Button variant="outline" size="icon" aria-label="刷新诊断" onClick={() => query.refetch()} disabled={query.isFetching}>
              <RefreshCw className={query.isFetching ? "animate-spin" : ""} />
            </Button>
          </div>
        )}
      </header>
      {!validProbe && <Card className="p-8 text-center text-muted-foreground">请从探针管理页选择要诊断的探针</Card>}
      {validProbe && query.isLoading && (
        <div role="status" className="flex h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />正在读取诊断信息
        </div>
      )}
      {query.isError && (
        <Card role="alert" className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <Activity className="size-4 text-destructive" />诊断信息读取失败：{query.error.message}
          <Button variant="outline" size="sm" onClick={() => query.refetch()}>重试</Button>
        </Card>
      )}
      {data && <DiagnosticsReport data={data} />}
    </div>
  );
}
