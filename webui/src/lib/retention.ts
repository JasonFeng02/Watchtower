export const RETENTION_DAY_FIELDS: Array<[string, string]> = [
  ["rawMetricDays", "原始指标"],
  ["minuteRollupDays", "分钟汇总"],
  ["healthScoreDays", "健康分"],
  ["alertLogDays", "告警流水"],
  ["actionLogDays", "动作流水"],
  ["quarantineDays", "异常指标隔离"],
];

export type RetentionParse =
  | { ok: true; policy: Record<string, any> }
  | { ok: false; error: string };

// Strict parse: invalid JSON, non-objects and empty policies are errors so the
// page can never submit `{}` (the backend would reset everything to defaults).
export function parseRetentionPolicyText(text: string): RetentionParse {
  if (!text.trim()) return { ok: false, error: "策略为空" };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (err: any) {
    return { ok: false, error: `JSON 格式错误：${err?.message || "无法解析"}` };
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "策略必须是 JSON 对象" };
  }
  const policy = value as Record<string, any>;
  for (const [key, label] of RETENTION_DAY_FIELDS) {
    const days = policy[key];
    if (days === undefined) return { ok: false, error: `缺少 ${label}（${key}）` };
    if (typeof days !== "number" || !Number.isInteger(days) || days <= 0) {
      return { ok: false, error: `${label}（${key}）必须是正整数` };
    }
  }
  const measurement = policy.measurementDays;
  if (measurement !== undefined && measurement !== null) {
    if (typeof measurement !== "object" || Array.isArray(measurement)) {
      return { ok: false, error: "measurementDays 必须是对象" };
    }
    for (const [key, days] of Object.entries(measurement)) {
      if (typeof days !== "number" || !Number.isInteger(days) || days <= 0) {
        return { ok: false, error: `measurementDays.${key} 必须是正整数` };
      }
    }
  }
  return { ok: true, policy };
}

// Updates one numeric field; empty / invalid input leaves the policy unchanged
// (returns null) instead of writing 0.
export function setRetentionDays(policy: Record<string, any>, key: string, raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isInteger(n) || n <= 0) return null;
  return { ...policy, [key]: n };
}

export interface RetentionShortening {
  key: string;
  label: string;
  from: number;
  to: number;
}

// Lists every retention value that becomes shorter than the saved policy;
// shrinking retention makes ClickHouse drop data irreversibly.
export function shortenedRetention(saved: Record<string, any> | undefined, next: Record<string, any>): RetentionShortening[] {
  if (!saved) return [];
  const out: RetentionShortening[] = [];
  const check = (key: string, label: string, from: unknown, to: unknown) => {
    const a = Number(from);
    const b = Number(to);
    if (Number.isFinite(a) && a > 0 && Number.isFinite(b) && b > 0 && b < a) {
      out.push({ key, label, from: a, to: b });
    }
  };
  for (const [key, label] of RETENTION_DAY_FIELDS) check(key, label, saved[key], next[key]);
  const savedM = saved.measurementDays && typeof saved.measurementDays === "object" ? saved.measurementDays : {};
  const nextM = next.measurementDays && typeof next.measurementDays === "object" ? next.measurementDays : {};
  for (const [key, from] of Object.entries(savedM)) {
    // A removed override falls back to the raw default, compare against it.
    const to = key in nextM ? nextM[key] : next.rawMetricDays;
    check(`measurementDays.${key}`, `${key} 原始指标`, from, to);
  }
  for (const [key, to] of Object.entries(nextM)) {
    if (!(key in savedM)) check(`measurementDays.${key}`, `${key} 原始指标`, saved.rawMetricDays, to);
  }
  return out;
}
