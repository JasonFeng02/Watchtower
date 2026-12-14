import { normalizeTaskType } from "@/lib/taskType";

// Shared row/entity helpers previously copy-pasted across quality, logs and
// system pages. Keep these pure so they can be unit tested.

export function pickDefined<T = any>(...values: T[]): T | undefined {
  return values.find((v) => v !== undefined && v !== null && (v as any) !== "") as T | undefined;
}

export function pickText(...values: any[]): string | undefined {
  const value = pickDefined(...values);
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text.length > 0 ? text : undefined;
}

export function normalizeList(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];
  return [data.items, data.list, data.records, data.rows, data.data, data.result].find(Array.isArray) ?? [];
}

export function toNumeric(value: any): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string") {
    const text = value.trim();
    if (/^-?\d+(\.\d+)?$/.test(text)) {
      const parsed = Number(text);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

// Accepts Date, unix seconds/ms numbers, numeric strings and date strings
// ("YYYY-MM-DD HH:mm:ss" or ISO). Returns 0 when unparseable.
export function parseTimestampMs(value: any): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1_000_000_000_000 ? value * 1000 : value;
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return 0;
    if (/^\d+$/.test(text)) {
      const num = Number(text);
      if (!Number.isFinite(num)) return 0;
      return num < 1_000_000_000_000 ? num * 1000 : num;
    }
    const normalized = text.includes(" ") ? text.replace(" ", "T") : text;
    const parsed = Date.parse(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function getProbeName(probe: any, probeId?: string): string {
  return (
    pickText(probe?.name, probe?.probeName, probe?.probe_name, probe?.displayName, probe?.display_name) ||
    (probeId ? `Probe #${probeId}` : "-")
  );
}

export function getTaskParams(task: any): Record<string, any> {
  const raw = task?.params;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === "object" ? raw : {};
}

export function getTaskTarget(task: any): string {
  const params = getTaskParams(task);
  const taskType = normalizeTaskType(task?.taskType);
  if (taskType === "dns") {
    return params?.domainName || params?.domain || params?.domain_name || params?.url || "-";
  }
  if (taskType === "sql") {
    const host = params?.host || "";
    const port = params?.port ? `:${params.port}` : "";
    const database = params?.database ? `/${params.database}` : "";
    return host ? `${host}${port}${database}` : params?.url || "-";
  }
  if (taskType === "mtr") return params?.target || params?.url || "-";
  if (taskType === "filedownload" || taskType === "cert") return params?.url || "-";
  return (
    params?.url ||
    params?.target ||
    params?.host ||
    params?.domainName ||
    params?.domain_name ||
    task?.target ||
    "-"
  );
}
