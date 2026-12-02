export function normalizeRoleType(roleType: unknown): string {
  return String(roleType || "").trim().toLowerCase();
}

export function isAdminRole(roleType: unknown): boolean {
  const role = normalizeRoleType(roleType).replace(/[-_]/g, "");
  return role === "admin";
}

export function isReadOnlyUser(roleType: unknown): boolean {
  const role = normalizeRoleType(roleType).replace(/[-_]/g, "");
  return role === "auditor" || role === "readonly" || role === "readonlyauditor";
}

// Each entry maps one platform sidebar item to its implementation in the tenant workspace.
export const tenantFeatures = {
  overview: "quality", "task-overview": "quality", "probe-overview": "quality",
  dimension: "catalog", "task-scheduled": "tasks", "task-onetime": "tasks", "status-pages": "catalog",
  "logs/ping": "logs", "logs/http": "logs", "logs/websocket": "logs", "logs/dns": "logs",
  "logs/sql": "logs", "logs/mtr": "logs", "logs/filedownload": "logs", "logs/webspeedtest": "logs", "logs/cert": "logs",
  "alert-active": "ops", "alert-records": "ops", "alert-policy": "ops", "alert-method": "ops", "alert-action": "ops",
  user: "settings", tenants: "settings", "security-policies": "settings",
  "api-tokens": "settings", retention: "settings", "operation-logs": "settings",
} as const;

export function isTenantFeature(feature: string): feature is keyof typeof tenantFeatures {
  return Object.prototype.hasOwnProperty.call(tenantFeatures, feature);
}

export function homeForRole(roleType: unknown) {
  return isAdminRole(roleType) ? "/overview" : "/tenant/overview";
}

export function canVisitWorkspacePath(roleType: unknown, pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "");
  if (path === "/account") return true;
  if (isAdminRole(roleType)) return !path.startsWith("/tenant/");
  return path === "/tenant/tasks" || (path.startsWith("/tenant/") && isTenantFeature(path.slice("/tenant/".length)));
}

export function getStoredRoleType(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = localStorage.getItem("wt-auth");
    if (!raw) return "";
    const parsed = JSON.parse(raw);
    return String(parsed?.state?.user?.roleType || "");
  } catch {
    return "";
  }
}
