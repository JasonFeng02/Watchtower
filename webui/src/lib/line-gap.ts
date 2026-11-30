function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function inferIntervalMs(points: Array<[number, number | null]>): number {
  const deltas: number[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const delta = points[i][0] - points[i - 1][0];
    if (Number.isFinite(delta) && delta > 0) {
      deltas.push(delta);
    }
  }
  if (deltas.length === 0) return 0;
  return median(deltas);
}

function normalizePoints(points: Array<[number, number | null]>): Array<[number, number | null]> {
  if (points.length <= 1) return points;
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  const deduped: Array<[number, number | null]> = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const current = sorted[i];
    const last = deduped[deduped.length - 1];
    if (last && last[0] === current[0]) {
      deduped[deduped.length - 1] = current;
    } else {
      deduped.push(current);
    }
  }
  return deduped;
}

function normalizeTsList(timestamps: number[]): number[] {
  return timestamps
    .filter((ts) => Number.isFinite(ts) && ts > 0)
    .sort((a, b) => a - b);
}

function uniqueSortedTimestamps(timestamps: number[]): number[] {
  const sorted = normalizeTsList(timestamps);
  if (sorted.length <= 1) return sorted;

  const unique: number[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] !== unique[unique.length - 1]) {
      unique.push(sorted[i]);
    }
  }
  return unique;
}

function normalizeModulo(value: number, mod: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(mod) || mod <= 0) return 0;
  const result = value % mod;
  return result >= 0 ? result : result + mod;
}

function roundToAlignedBucket(ts: number, intervalMs: number, anchorTs: number): number {
  if (!Number.isFinite(ts) || !Number.isFinite(intervalMs) || intervalMs <= 0) {
    return ts;
  }
  const offset = ts - anchorTs;
  const steps = Math.round(offset / intervalMs);
  return anchorTs + steps * intervalMs;
}

function estimateAlignedAnchorTs(
  timestamps: number[],
  intervalMs: number,
): number {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) return 0;

  const sorted = normalizeTsList(timestamps);
  if (sorted.length === 0) return 0;

  let sinSum = 0;
  let cosSum = 0;

  sorted.forEach((ts) => {
    const phase = normalizeModulo(ts, intervalMs);
    const angle = (phase / intervalMs) * Math.PI * 2;
    sinSum += Math.sin(angle);
    cosSum += Math.cos(angle);
  });

  if (Math.abs(sinSum) < 1e-6 && Math.abs(cosSum) < 1e-6) {
    return normalizeModulo(sorted[0], intervalMs);
  }

  const angle = Math.atan2(sinSum, cosSum);
  const normalizedAngle = angle >= 0 ? angle : angle + Math.PI * 2;
  return Math.round((normalizedAngle / (Math.PI * 2)) * intervalMs);
}

function resolveIntervalMs(
  timestamps: number[],
  expectedIntervalMs?: number,
): number {
  if (Number.isFinite(expectedIntervalMs) && (expectedIntervalMs as number) > 0) {
    return expectedIntervalMs as number;
  }
  const sorted = normalizeTsList(timestamps);
  if (sorted.length <= 1) return 0;
  const deltas: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const delta = sorted[i] - sorted[i - 1];
    if (delta > 0) deltas.push(delta);
  }
  return deltas.length > 0 ? median(deltas) : 0;
}

function parseCronFieldStep(field: string): number {
  const text = String(field || "").trim();
  if (!text) return 0;
  if (text === "*") return 1;

  const stepMatch = text.match(/^(?:\*|\d+|\d+-\d+)\/(\d+)$/);
  if (stepMatch) {
    const step = Number(stepMatch[1]);
    return Number.isFinite(step) && step > 0 ? step : 0;
  }

  if (text.includes(",")) {
    const values = text
      .split(",")
      .map((v) => Number(v.trim()))
      .filter((v) => Number.isFinite(v))
      .sort((a, b) => a - b);
    if (values.length >= 2) {
      let minDiff = Number.POSITIVE_INFINITY;
      for (let i = 1; i < values.length; i += 1) {
        const diff = values[i] - values[i - 1];
        if (diff > 0 && diff < minDiff) minDiff = diff;
      }
      return Number.isFinite(minDiff) ? minDiff : 0;
    }
  }

  if (/^\d+$/.test(text)) return 0;
  return 0;
}

export function parseCronIntervalMs(cronExpr?: string | null): number | undefined {
  const cron = String(cronExpr || "").trim();
  if (!cron) return undefined;

  const fields = cron.split(/\s+/).filter(Boolean);
  if (fields.length !== 5 && fields.length !== 6) return undefined;

  const hasSeconds = fields.length === 6;
  const secField = hasSeconds ? fields[0] : "0";
  const minField = hasSeconds ? fields[1] : fields[0];
  const hourField = hasSeconds ? fields[2] : fields[1];
  const dayField = hasSeconds ? fields[3] : fields[2];

  const secStep = parseCronFieldStep(secField);
  if (secStep > 0) return secStep * 1000;

  const secFixed = /^\d+$/.test(secField);
  const minStep = parseCronFieldStep(minField);
  if (secFixed && minStep > 0) return minStep * 60_000;

  const minFixed = /^\d+$/.test(minField);
  const hourStep = parseCronFieldStep(hourField);
  if (secFixed && minFixed && hourStep > 0) return hourStep * 3_600_000;

  const hourFixed = /^\d+$/.test(hourField);
  const dayStep = parseCronFieldStep(dayField);
  if (secFixed && minFixed && hourFixed && dayStep > 0) return dayStep * 86_400_000;

  return undefined;
}

export function normalizeLineValue(
  value: number | null | undefined,
  options: { disconnected?: boolean; treatZeroAsGap?: boolean } = {},
): number | null {
  const { disconnected = false, treatZeroAsGap = true } = options;
  if (disconnected) return null;
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  if (treatZeroAsGap && value === 0) return null;
  return value;
}

export function injectGapBreakPoints(
  rawPoints: Array<[number, number | null]>,
  expectedIntervalMs?: number,
): Array<[number, number | null]> {
  if (rawPoints.length <= 2) return rawPoints;

  const points = normalizePoints(rawPoints);
  if (points.length <= 2) return points;

  const inferredIntervalMs = inferIntervalMs(points);
  const intervalMs =
    Number.isFinite(expectedIntervalMs) && (expectedIntervalMs as number) > 0
      ? (expectedIntervalMs as number)
      : inferredIntervalMs;
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) return points;

  // Consider a report missing only when gap is significantly larger than normal cadence.
  const gapThresholdMs = Math.max(intervalMs * 2.5, intervalMs + 1000);
  const result: Array<[number, number | null]> = [points[0]];

  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    const delta = curr[0] - prev[0];

    if (
      prev[1] !== null &&
      curr[1] !== null &&
      Number.isFinite(delta) &&
      delta > gapThresholdMs
    ) {
      const breakTs = prev[0] + Math.floor(Math.min(intervalMs, delta / 2));
      if (breakTs > prev[0] && breakTs < curr[0]) {
        result.push([breakTs, null]);
      }
    }

    result.push(curr);
  }

  return result;
}

export function buildAlignedTimeline(
  timestamps: number[],
  expectedIntervalMs?: number,
): { timeline: number[]; intervalMs: number; anchorTs: number } {
  const sorted = uniqueSortedTimestamps(timestamps);
  if (sorted.length === 0) {
    return { timeline: [], intervalMs: 0, anchorTs: 0 };
  }

  const intervalMs = resolveIntervalMs(sorted, expectedIntervalMs);
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    return { timeline: sorted, intervalMs: 0, anchorTs: sorted[0] };
  }

  const anchorTs = estimateAlignedAnchorTs(sorted, intervalMs);
  const startBucket = roundToAlignedBucket(sorted[0], intervalMs, anchorTs);
  const endBucket = roundToAlignedBucket(
    sorted[sorted.length - 1],
    intervalMs,
    anchorTs,
  );
  const timeline: number[] = [];

  for (let bucket = startBucket; bucket <= endBucket; bucket += intervalMs) {
    timeline.push(bucket);
  }

  return {
    timeline,
    intervalMs,
    anchorTs,
  };
}

export function alignPointsToTimeline(
  rawPoints: Array<[number, number | null]>,
  timeline: number[],
  intervalMs: number,
  anchorTs: number,
): Array<[number, number | null]> {
  if (timeline.length === 0) return [];
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    const valueByTs = new Map<number, number | null>();
    normalizePoints(rawPoints).forEach(([ts, value]) => valueByTs.set(ts, value));
    return timeline.map((ts) => [ts, valueByTs.get(ts) ?? null]);
  }

  const valueByBucket = new Map<number, { ts: number; value: number | null }>();
  normalizePoints(rawPoints).forEach(([ts, value]) => {
    if (!Number.isFinite(ts) || ts <= 0) return;
    const bucket = roundToAlignedBucket(ts, intervalMs, anchorTs);
    const prev = valueByBucket.get(bucket);
    if (!prev || ts >= prev.ts) {
      valueByBucket.set(bucket, { ts, value });
    }
  });

  return timeline.map((bucket) => [bucket, valueByBucket.get(bucket)?.value ?? null]);
}
