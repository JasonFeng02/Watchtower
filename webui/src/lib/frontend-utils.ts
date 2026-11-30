import dayjs from "dayjs";

export function parseJSONSafe<T = any>(value: unknown, fallback: T): T {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "object") return value as T;
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return fallback;
  }
}

export function stringifyJSON(value: unknown) {
  return JSON.stringify(value ?? null, null, 2);
}

export function parseList(value: string): string[] {
  return value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function joinList(value: unknown): string {
  return Array.isArray(value) ? value.join("\n") : "";
}

export function parseNumberList(value: string): number[] {
  return parseList(value)
    .map((item) => Number(item))
    .filter((item) => Number.isFinite(item) && item > 0);
}

export function formatDateTime(value: unknown): string {
  if (!value) return "-";
  const parsed = dayjs(value as any);
  return parsed.isValid() ? parsed.format("YYYY-MM-DD HH:mm:ss") : String(value);
}

export function downloadJSON(filename: string, payload: unknown) {
  const text =
    typeof payload === "string" ? payload : JSON.stringify(payload ?? {}, null, 2);
  const blob = new Blob([text], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function compact(value: unknown, max = 120): string {
  const text =
    typeof value === "string" ? value : JSON.stringify(value ?? "-", null, 0);
  return text.length > max ? `${text.slice(0, max)}...` : text;
}
