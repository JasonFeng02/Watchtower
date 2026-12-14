// Contract 4: GET /quality/task-sparklines?taskIds=1,2&hours=24[&probeId=7]
// -> { "<taskId>": [{ t, total, success, avgLatencyMs }] } (minute rollups,
// at most ~120 points per task).
export interface SparkPoint {
  t: number;
  total: number;
  success: number;
  avgLatencyMs: number | null;
}

export type SparklineMap = Record<string, SparkPoint[]>;

export const SPARKLINE_REFRESH_MS = 60_000;
export const SPARKLINE_MAX_POINTS = 120;

function num(value: unknown): number | null {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

export function normalizeSparklineResponse(data: unknown): SparklineMap {
  const out: SparklineMap = {};
  if (!data || typeof data !== "object" || Array.isArray(data)) return out;
  for (const [taskId, raw] of Object.entries(data as Record<string, unknown>)) {
    if (!Array.isArray(raw)) continue;
    out[taskId] = raw
      .map((p: any) => ({
        t: num(p?.t) ?? 0,
        total: Math.max(0, num(p?.total) ?? 0),
        success: Math.max(0, num(p?.success) ?? 0),
        avgLatencyMs: num(p?.avgLatencyMs),
      }))
      .filter((p) => p.t > 0)
      .sort((a, b) => a.t - b.t);
  }
  return out;
}

export function sparklineQueryParams(taskIds: Array<string | number>, hours: number, probeId?: string | number) {
  const ids = Array.from(new Set(taskIds.map(String).filter(Boolean))).sort((a, b) => Number(a) - Number(b));
  const params: Record<string, string | number> = { taskIds: ids.join(","), hours };
  if (probeId !== undefined && probeId !== null && String(probeId) !== "") params.probeId = String(probeId);
  return params;
}

export function summarizeSparkline(points: SparkPoint[]) {
  let total = 0;
  let success = 0;
  let latWeighted = 0;
  let latWeight = 0;
  for (const p of points) {
    total += p.total;
    success += p.success;
    if (p.avgLatencyMs !== null && p.success > 0) {
      latWeighted += p.avgLatencyMs * p.success;
      latWeight += p.success;
    }
  }
  return {
    total,
    success,
    successRate: total > 0 ? (success / total) * 100 : null,
    avgLatencyMs: latWeight > 0 ? latWeighted / latWeight : null,
  };
}
