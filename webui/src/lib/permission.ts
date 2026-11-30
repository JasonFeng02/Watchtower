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
