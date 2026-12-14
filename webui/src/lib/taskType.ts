export const TASK_TYPES = [
  "ping",
  "http",
  "websocket",
  "dns",
  "filedownload",
  "webspeedtest",
  "cert",
  "sql",
  "mtr",
] as const;

export type BuiltinTaskType = (typeof TASK_TYPES)[number];
export type PluginTaskType = `plugin:${string}`;
export type TaskType = BuiltinTaskType | PluginTaskType;

const TASK_TYPE_SET = new Set<string>(TASK_TYPES);
const PLUGIN_TASK_TYPE_RE = /^plugin:[a-z0-9._-]+$/;

const TASK_TYPE_LABEL: Record<BuiltinTaskType, string> = {
  ping: "ping",
  http: "http",
  websocket: "WebSocket",
  dns: "dns",
  filedownload: "FileDownload",
  webspeedtest: "WebSpeedTest",
  cert: "Cert",
  sql: "sql",
  mtr: "mtr",
};

export function normalizeTaskType(taskType: unknown): TaskType | "" {
  const raw = String(taskType ?? "").trim().toLowerCase();
  if (TASK_TYPE_SET.has(raw)) return raw as BuiltinTaskType;
  if (PLUGIN_TASK_TYPE_RE.test(raw)) return raw as PluginTaskType;
  return "";
}

export function getTaskTypeLabel(taskType: unknown): string {
  const normalized = normalizeTaskType(taskType);
  if (!normalized) return "-";
  if (normalized.startsWith("plugin:")) {
    return `Plugin: ${normalized.slice("plugin:".length)}`;
  }
  return TASK_TYPE_LABEL[normalized as BuiltinTaskType];
}

export type TaskTypeOption = {
  value: string;
  label: string;
  description?: string;
};

export const BUILTIN_TASK_TYPE_OPTIONS: TaskTypeOption[] = [
  { value: "ping", label: "Ping" },
  { value: "http", label: "HTTP" },
  { value: "websocket", label: "WebSocket" },
  { value: "dns", label: "DNS" },
  { value: "filedownload", label: "FileDownload" },
  { value: "webspeedtest", label: "WebSpeedTest" },
  { value: "cert", label: "Cert" },
  { value: "sql", label: "SQL" },
  { value: "mtr", label: "MTR" },
];

export function pluginTaskOptions(policyData: any): TaskTypeOption[] {
  const pluginData = policyData?.probePlugins || {};
  const source = Array.isArray(pluginData.plugins)
    ? pluginData.plugins
    : Array.isArray(pluginData.manifests)
      ? pluginData.manifests
      : Array.isArray(pluginData)
        ? pluginData
        : [];

  const seen = new Set<string>();
  return source
    .map((item: any) => {
      const taskType = normalizeTaskType(
        item?.taskType || (item?.name ? `plugin:${item.name}` : ""),
      );
      if (!taskType || !taskType.startsWith("plugin:")) return null;
      if (item?.enabled === false) return null;
      if (seen.has(taskType)) return null;
      seen.add(taskType);
      const name = String(item?.name || taskType.slice("plugin:".length));
      return {
        value: taskType,
        label: `Plugin: ${name}`,
        description: item?.description || item?.version || "",
      };
    })
    .filter(Boolean) as TaskTypeOption[];
}

export function taskTypeOptions(policyData?: any): TaskTypeOption[] {
  return [...BUILTIN_TASK_TYPE_OPTIONS, ...pluginTaskOptions(policyData)];
}

export function usesBoundProbes(task: { tenantId?: number; schedulePolicy?: { mode?: string } }) {
  return Number(task.tenantId) > 0 || (task.schedulePolicy?.mode || "bound") === "bound";
}
