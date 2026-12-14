// Single query-key factory. Convention: the first element is always the
// resource, the second (optional) element is the scope ("admin", "tenant" or
// "tenants:<id>"). Invalidating `queryKeys.<resource>.all()` therefore
// refreshes every scope and every detail of that resource.
export type QueryScope = "admin" | "tenant" | `tenants:${string}`;

// Maps a tenant API base ("/tenant" or "/tenants/<id>") to its query scope.
export function scopeForBase(base: string): QueryScope {
  if (base === "/tenant") return "tenant";
  const match = /^\/tenants\/(.+)$/.exec(base);
  return match ? `tenants:${decodeURIComponent(match[1])}` : "admin";
}

function resource<R extends string>(name: R) {
  return {
    all: () => [name] as const,
    scope: (scope: QueryScope) => [name, scope] as const,
    detail: (scope: QueryScope, id: string | number) => [name, scope, "detail", String(id)] as const,
  };
}

export const queryKeys = {
  tasks: resource("tasks"),
  probes: resource("probes"),
  dimensions: resource("dimensions"),
  taskDimensions: resource("task-dimensions"),
  taskOptions: resource("task-options"),
  statusPages: resource("status-pages"),
  actions: resource("actions"),
  users: resource("users"),
  sites: resource("sites"),
  quality: {
    all: () => ["quality"] as const,
    taskSparklines: (scope: QueryScope, taskIds: number[], hours: number) =>
      ["quality", "task-sparklines", scope, hours, taskIds.join(",")] as const,
  },
  sys: {
    all: () => ["sys"] as const,
    info: () => ["sys", "info"] as const,
    monitor: () => ["sys", "monitor", "live"] as const,
    config: () => ["sys", "config"] as const,
    retention: () => ["sys", "retention"] as const,
    retentionStatus: () => ["sys", "retention", "status"] as const,
    securityPolicy: () => ["sys", "security-policy"] as const,
  },
  auth: {
    me: () => ["auth", "me"] as const,
  },
};
