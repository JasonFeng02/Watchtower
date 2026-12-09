export const IP_LOCATION_KEYS = ["ipCountry", "ipRegion", "ipCity", "ipIsp"] as const;

export type IpLocation = Partial<Record<(typeof IP_LOCATION_KEYS)[number], string>>;

interface DnsRecord extends IpLocation {
  address: string;
}

export function readIpLocation(record: Record<string, unknown>): IpLocation {
  const location: IpLocation = {};
  for (const key of IP_LOCATION_KEYS) {
    const value = record[key];
    if (typeof value === "string") location[key] = value;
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
