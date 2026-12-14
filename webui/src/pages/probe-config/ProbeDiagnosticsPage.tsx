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
  return label === "-" ? type || "Unknown" : label;
}

function formatConcurrency(limit?: number | null) {
  if (limit == null) return "Not reported";
  return limit === 0 ? "Unlimited" : limit;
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
        <Button><Server />View probe details</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Probe details</DialogTitle>
          <DialogDescription className="break-all">{probe.name} · #{probe.id}</DialogDescription>
        </DialogHeader>
        <section>
          <div className="rounded-xl bg-muted/60 p-4">
            <h3 className="text-sm text-muted-foreground">Assigned tasks</h3>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{boundCount}</p>
            {types.length > 0 && (
              <ul aria-label="Assigned tasks by type" className="mt-3 flex flex-wrap gap-2">
                {types.map(([type, count]) => (
                  <li key={type} className="rounded-md border bg-card px-2 py-1 text-xs">
                    {taskTypeName(type)} <strong className="ml-1 tabular-nums">{count}</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <dl className="mt-3 divide-y text-sm">
            <InfoRow label="Task limit per probe">No separate limit</InfoRow>
            <InfoRow label="Task limit per type">No separate limit</InfoRow>
            <InfoRow label="Licensed tasks per instance">{capacity?.instanceMaxTasks ?? "Not available"}</InfoRow>
          </dl>
        </section>
        <section className="border-t pt-4">
          <h3 className="text-sm font-semibold">Concurrency reported by the probe</h3>
          <dl className="mt-1 divide-y text-sm">
            <InfoRow label="Maximum concurrent tasks">{formatConcurrency(capacity?.maxConcurrentTasks)}</InfoRow>
            <InfoRow label="Maximum per task type">{formatConcurrency(capacity?.maxConcurrentPerType)}</InfoRow>
          </dl>
        </section>
        {(probe.desc || probe.region || probe.networkType || probe.mac) && (
          <section className="border-t pt-4">
            <h3 className="text-sm font-semibold">Registration</h3>
            <dl className="mt-1 divide-y text-sm">
              {probe.desc && <InfoRow label="Probe description">{probe.desc}</InfoRow>}
              {probe.region && <InfoRow label="Region">{probe.region}</InfoRow>}
              {probe.networkType && <InfoRow label="Network type">{probe.networkType}</InfoRow>}
              {probe.mac && <InfoRow label="MAC address">{probe.mac}</InfoRow>}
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
            <h3 className="flex items-center gap-2 font-semibold"><Radio className="size-4" />Probe connection</h3>
            <Badge variant={online ? "secondary" : "destructive"} className={online ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : undefined}>
              {online ? "Online" : "Offline"}
            </Badge>
          </div>
          <dl className="mt-3 divide-y text-sm">
            <InfoRow label="Last heartbeat">{status.latestSeenAt ? formatTime(status.latestSeenAt) : "No heartbeat yet"}</InfoRow>
            <InfoRow label="Offline threshold">{status.offlineThresholdSecond} s</InfoRow>
            <InfoRow label="Probe IP">{probe.customIp || probe.ip || "—"}</InfoRow>
            <InfoRow label="Probe version">{probe.version || "—"}</InfoRow>
            <InfoRow label="Controller NATS">{nats.connected ? "Connected" : "Disconnected"}</InfoRow>
          </dl>
        </Card>
        <Card className="min-w-0 self-stretch p-5">
          <h3 className="flex items-center gap-2 font-semibold"><RefreshCw className="size-4" />Task sync</h3>
          <dl className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-muted/50 p-4">
            <div>
              <dt className="text-xs text-muted-foreground">Assigned tasks</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{taskCapacity?.boundTaskCount ?? taskSync.tasks.length}</dd>
            </div>
            <div className="border-l pl-4">
              <dt className="text-xs text-muted-foreground">Expected scheduled tasks</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{taskSync.scheduledTaskCount}</dd>
            </div>
          </dl>
          <dl className="mt-2 divide-y text-sm">
            <InfoRow label="Expected configuration version"><code>{taskSync.expectedConfigVersion || "—"}</code></InfoRow>
            <InfoRow label="Last sync acknowledgment">
              {lastAck ? (
                <span className={lastAck.success ? "" : "text-destructive"}>
                  {lastAck.success ? "Applied" : "Apply failed"} · Tasks: {lastAck.taskCount}
                </span>
              ) : "No acknowledgment yet"}
            </InfoRow>
            {lastAck && (
              <>
                <InfoRow label="Acknowledged version"><code>{lastAck.configVersion || "—"}</code></InfoRow>
                <InfoRow label="Acknowledged at">{formatTime(lastAck.appliedAt)}</InfoRow>
                {lastAck.error && <InfoRow label="Error">{lastAck.error}</InfoRow>}
              </>
            )}
          </dl>
        </Card>
      </div>
      <Card className="min-w-0">
        <h3 className="flex items-center gap-2 border-b px-5 py-4 font-semibold">
          <ListChecks className="size-4" />Assigned tasks
        </h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Task name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Mode</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {taskSync.tasks.map(task => (
              <TableRow key={task.taskId}>
                <TableCell className="max-w-xs truncate font-medium" title={task.name}>{task.name}</TableCell>
                <TableCell><Badge variant="outline">{taskTypeName(task.taskType)}</Badge></TableCell>
                <TableCell>{task.mode === "Scheduled" ? "Scheduled" : task.mode === "OneTime" ? "One-time" : task.mode}</TableCell>
                <TableCell>{task.enabled ? "Enabled" : "Disabled"}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">{formatTime(task.updatedAt)}</TableCell>
              </TableRow>
            ))}
            {taskSync.tasks.length === 0 && (
              <TableRow><TableCell colSpan={5} className="h-24 text-center text-muted-foreground">No tasks assigned</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      <details className="rounded-xl border bg-card px-5 py-4 text-sm">
        <summary className="cursor-pointer font-semibold">Heartbeat metadata</summary>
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
    onSuccess: () => toast.success("Sync notification sent"),
    onError: (error: Error) => toast.error(error.message || "Could not send sync notification"),
  });
  const data = query.data;
  return (
    <div className="page-shell min-w-0 overflow-y-auto">
      <header className="page-header">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="outline" size="icon" aria-label="Back to probes" onClick={() => navigate({ to: "/prober" })}><ArrowLeft /></Button>
          <div className="min-w-0">
            <h2 className="page-title">Probe diagnostics</h2>
            {data && <p className="mt-1 break-all text-sm text-muted-foreground">{data.probe.name} · #{data.probe.id}</p>}
          </div>
        </div>
        {validProbe && (
          <div className="page-toolbar">
            {data && <ProbeDetails data={data} />}
            <Button variant="outline" onClick={() => notify.mutate()} disabled={!data || notify.isPending}>
              <Send />Request sync
            </Button>
            <Button variant="outline" size="icon" aria-label="Refresh diagnostics" onClick={() => query.refetch()} disabled={query.isFetching}>
              <RefreshCw className={query.isFetching ? "animate-spin" : ""} />
            </Button>
          </div>
        )}
      </header>
      {!validProbe && <Card className="p-8 text-center text-muted-foreground">Select a probe on the Probes page to view diagnostics.</Card>}
      {validProbe && query.isLoading && (
        <div role="status" className="flex h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />Loading diagnostics...
        </div>
      )}
      {query.isError && (
        <Card role="alert" className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <Activity className="size-4 text-destructive" />Could not load diagnostics: {query.error.message}
          <Button variant="outline" size="sm" onClick={() => query.refetch()}>Retry</Button>
        </Card>
      )}
      {data && <DiagnosticsReport data={data} />}
    </div>
  );
}
