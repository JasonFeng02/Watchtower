export function isByteRateField(field?: string): boolean {
  if (!field) return false;
  const key = field.toLowerCase();
  return (
    key.includes("speed") ||
    key.includes("throughput") ||
    key.includes("bandwidth")
  );
}

export function formatByteRate(value: any, digits = 3): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return "-";

  const mb = 1024 * 1024;
  if (Math.abs(num) >= mb) {
    return `${(num / mb).toFixed(digits)} MB/s`;
  }
  return `${(num / 1024).toFixed(digits)} KB/s`;
}
