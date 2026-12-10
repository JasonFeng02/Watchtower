export const IP_LOCATION_KEYS = ["ipCountry", "ipRegion", "ipCity", "ipAsn", "ipIsp"] as const;

export interface IpLocation {
  ipCountry?: string;
  ipRegion?: string;
  ipCity?: string;
  ipAsn?: number;
  ipIsp?: string;
}

interface DnsRecord extends IpLocation {
  address: string;
}

export function readAsn(value: unknown): number | undefined {
  const asn = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof asn === "number" && Number.isInteger(asn) && asn > 0 && asn <= 0xffffffff
    ? asn
    : undefined;
}

export function readIpLocation(record: Record<string, unknown>): IpLocation {
  const location: IpLocation = {};
  for (const key of IP_LOCATION_KEYS) {
    const value = record[key];
    if (key === "ipAsn") {
      const asn = readAsn(value);
      if (asn !== undefined) location.ipAsn = asn;
    } else if (typeof value === "string") {
      location[key] = value;
    }
  }
  return location;
}

export function parseDnsRecords(raw: unknown): DnsRecord[] {
  if (raw === undefined || raw === null) return [];
  if (Array.isArray(raw)) {
    return raw.flatMap(parseDnsRecords);
  }
  if (typeof raw === "object") {
    const record = raw as Record<string, unknown>;
    const address = record.ip ?? record.IP ?? record.host ?? record.value;
    const location = readIpLocation(record);
    return parseDnsRecords(address).map((answer) => ({ ...location, ...answer }));
  }
  const text = String(raw).trim();
  if (!text) return [];
  if (text.startsWith("[") && text.endsWith("]")) {
    try {
      const parsed = JSON.parse(text);
      return parseDnsRecords(parsed);
    } catch {
      // Older logs can contain plain comma-separated answers.
    }
  }
  return text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((address) => ({ address }));
}
