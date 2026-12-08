export const LIVE_INTERVAL_MS = 5_000;
export const LIVE_WINDOW_MS = 5 * 60_000;

type SourceStatus = "ok" | "partial" | "unavailable";

export interface ContainerStats {
  id: string;
  name: string;
  service: string;
  state: string;
  cpuPercent: number | null;
  memoryBytes: number | null;
}

export interface MonitorSnapshot {
  sampledAt: string;
  eps: {
    status: "ok" | "warming" | "unavailable";
    received: number | null;
    inserted: number | null;
  };
  clickhouse: {
    status: SourceStatus;
    activeQueries: number | null;
    activeMerges: number | null;
    residentBytes: number | null;
  };
  containers: { status: SourceStatus; items: ContainerStats[] };
}

export interface MonitorPoint {
  time: number;
  snapshot: MonitorSnapshot | null;
}

export function appendMonitorPoint(history: MonitorPoint[], point: MonitorPoint): MonitorPoint[] {
  const last = history[history.length - 1];
  if (!Number.isFinite(point.time) || (last && point.time <= last.time)) return history;
  const cutoff = point.time - LIVE_WINDOW_MS;
  const next = history.filter(({ time }) => time >= cutoff);
  // Leave a visible break when the tab was hidden or a polling interval was missed.
  if (next.length && last.snapshot && point.snapshot && point.time - last.time > LIVE_INTERVAL_MS * 1.5) {
    next.push({ time: last.time + LIVE_INTERVAL_MS, snapshot: null });
  }
  next.push(point);
  return next;
}

export function formatMemory(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return "—";
  if (bytes >= 1024 ** 3) return (bytes / 1024 ** 3).toLocaleString(undefined, { maximumFractionDigits: 2 }) + " GiB";
  return (bytes / 1024 ** 2).toLocaleString(undefined, { maximumFractionDigits: 1 }) + " MiB";
}

// Identify the instance by ID so a recreated container starts a new line.
export function containerTrends(history: MonitorPoint[]) {
  const instances = new Map<string, ContainerStats>();
  const observations = history.map(({ snapshot }) => {
    const byId = new Map<string, ContainerStats>();
    if (snapshot && snapshot.containers.status !== "unavailable") {
      for (const item of snapshot.containers.items) {
        instances.set(item.id, item);
        byId.set(item.id, item);
      }
    }
    return byId;
  });
  return Array.from(instances.values(), item => ({
    item,
    cpu: observations.map((point, i) => [history[i].time, point.get(item.id)?.cpuPercent ?? null]),
    memory: observations.map((point, i) => [history[i].time, point.get(item.id)?.memoryBytes ?? null]),
  }));
}
