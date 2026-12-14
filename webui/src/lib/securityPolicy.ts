export type SecurityForm = {
  apiCidrAllow: string;
  apiCidrDeny: string;
  targetAccessEnabled: boolean;
  targetCidrAllow: string;
  targetCidrDeny: string;
  targetAllowPrivate: boolean;
  secretProviderEnabled: boolean;
  secretProviderMode: string;
  secretFileBaseDir: string;
  secretRefStrict: boolean;
  probePlugins: string;
  telemetryExportPolicy: string;
};

const pretty = (value: unknown) => JSON.stringify(value ?? null, null, 2);

export function buildSecurityForm(data: any): SecurityForm {
  const target = data?.targetAccess || {};
  const secretRefs = data?.secretRefs || {};
  return {
    apiCidrAllow: data?.apiCidrAllow || "",
    apiCidrDeny: data?.apiCidrDeny || "",
    targetAccessEnabled: target?.enabled !== false,
    targetCidrAllow: target?.cidrAllow || "",
    targetCidrDeny: target?.cidrDeny || "",
    targetAllowPrivate: !!target?.allowPrivate,
    secretProviderEnabled: !!secretRefs?.enabled,
    secretProviderMode: secretRefs?.mode || "permissive",
    secretFileBaseDir: secretRefs?.fileBaseDir || "",
    secretRefStrict: !!secretRefs?.strict,
    probePlugins: pretty(data?.probePlugins?.manifests || data?.probePlugins || []),
    telemetryExportPolicy: pretty(data?.telemetryExport?.policy || data?.telemetryExport || {}),
  };
}

export type SecurityFieldErrors = Partial<Record<"probePlugins" | "telemetryExportPolicy", string>>;

function parseJSONField(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (err: any) {
    return { ok: false, error: `JSON 格式错误：${err?.message || "无法解析"}` };
  }
}

export function validateSecurityForm(form: SecurityForm): SecurityFieldErrors {
  const errors: SecurityFieldErrors = {};
  const plugins = parseJSONField(form.probePlugins);
  if (!plugins.ok) errors.probePlugins = plugins.error;
  else if (!Array.isArray(plugins.value)) errors.probePlugins = "插件清单必须是 JSON 数组";
  const telemetry = parseJSONField(form.telemetryExportPolicy);
  if (!telemetry.ok) errors.telemetryExportPolicy = telemetry.error;
  else if (!telemetry.value || typeof telemetry.value !== "object" || Array.isArray(telemetry.value)) {
    errors.telemetryExportPolicy = "遥测导出策略必须是 JSON 对象";
  }
  return errors;
}

const SIMPLE_FIELDS = [
  "apiCidrAllow",
  "apiCidrDeny",
  "targetAccessEnabled",
  "targetCidrAllow",
  "targetCidrDeny",
  "targetAllowPrivate",
  "secretProviderEnabled",
  "secretProviderMode",
  "secretFileBaseDir",
  "secretRefStrict",
] as const;

// Builds a partial-update payload containing only fields that differ from the
// server baseline. Throws when a JSON field is invalid so nothing is sent.
export function buildSecurityPatch(form: SecurityForm, baseline: SecurityForm): Record<string, unknown> {
  const errors = validateSecurityForm(form);
  const first = Object.values(errors)[0];
  if (first) throw new Error(first);
  const patch: Record<string, unknown> = {};
  for (const key of SIMPLE_FIELDS) {
    if (form[key] !== baseline[key]) patch[key] = form[key];
  }
  for (const key of ["probePlugins", "telemetryExportPolicy"] as const) {
    const next = JSON.parse(form[key]);
    let prev: unknown;
    try {
      prev = JSON.parse(baseline[key]);
    } catch {
      prev = undefined;
    }
    if (JSON.stringify(next) !== JSON.stringify(prev)) {
      patch[key === "probePlugins" ? "probePlugins" : "telemetryExportPolicy"] = next;
    }
  }
  return patch;
}
