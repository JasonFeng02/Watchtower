import type { TFunction } from "i18next";

export type ActionKind = "channel" | "executor";

export type ActionTypeOption = {
  value: string;
  label: string;
  kind: ActionKind;
};

export const ACTION_TYPE_OPTIONS: ActionTypeOption[] = [
  { value: "TelegramAction", label: "Telegram", kind: "channel" },
  { value: "WeComAction", label: "企业微信", kind: "channel" },
  { value: "FeishuAction", label: "飞书", kind: "channel" },
  { value: "DingtalkAction", label: "钉钉", kind: "channel" },
  { value: "SyslogAction", label: "Syslog", kind: "channel" },
  { value: "WebhookAction", label: "Webhook", kind: "channel" },
  {
    value: "DispatchOneTimeTaskAction",
    label: "下发单次任务",
    kind: "executor",
  },
];

export const POLICY_TYPE_OPTIONS = [
  { value: "TaskAlertPolicy", label: "任务告警策略" },
  { value: "UptimeAlertPolicy", label: "探针离线告警策略" },
  { value: "IPAMAssetOfflineAlertPolicy", label: "IPAM资产离线告警策略" },
];

export const ALERT_TASK_TYPE_ALL = "all";

export const TASK_TYPE_OPTIONS = [
  { value: ALERT_TASK_TYPE_ALL, label: "全部任务" },
  { value: "ping", label: "Ping" },
  { value: "http", label: "HTTP" },
  { value: "websocket", label: "WebSocket" },
  { value: "dns", label: "DNS" },
  { value: "filedownload", label: "文件下载" },
  { value: "webspeedtest", label: "网页测速" },
  { value: "cert", label: "证书探测" },
  { value: "sql", label: "SQL" },
  { value: "mtr", label: "MTR" },
];

export const OPERATOR_OPTIONS = [
  { value: ">", label: ">" },
  { value: ">=", label: ">=" },
  { value: "<", label: "<" },
  { value: "<=", label: "<=" },
  { value: "=", label: "=" },
  { value: "!=", label: "!=" },
];

export const SEVERITY_OPTIONS = [
  { value: "critical", label: "critical" },
  { value: "warning", label: "warning" },
  { value: "info", label: "info" },
];

export const TASK_TYPE_FIELDS: Record<string, { value: string; label: string }[]> = {
  [ALERT_TASK_TYPE_ALL]: [
    { value: "succeed", label: "是否成功 (succeed)" },
  ],
  ping: [
    { value: "succeed", label: "是否成功 (succeed)" },
    { value: "url", label: "目标地址 (url)" },
    { value: "targetIp", label: "目标 IP (targetIp)" },
    { value: "protocol", label: "协议 (protocol)" },
    { value: "port", label: "端口 (port)" },
    { value: "icmpLossRate", label: "丢包率 (icmpLossRate)" },
    { value: "icmpTime", label: "延迟 (icmpTime)" },
    { value: "icmpBagCount", label: "发包数 (icmpBagCount)" },
    { value: "icmpBagLossCount", label: "丢包数 (icmpBagLossCount)" },
    { value: "tcpTime", label: "TCP 平均耗时 (tcpTime)" },
    { value: "tcpMaxTime", label: "TCP最大延迟 (tcpMaxTime)" },
    { value: "tcpMinTime", label: "TCP 最小耗时 (tcpMinTime)" },
    { value: "tcpCount", label: "TCP 连接次数 (tcpCount)" },
    { value: "tcpFailedCount", label: "TCP 失败次数 (tcpFailedCount)" },
    { value: "tcpSuccessRate", label: "TCP 成功率 (tcpSuccessRate)" },
  ],
  http: [
    { value: "succeed", label: "是否成功 (succeed)" },
    { value: "url", label: "目标地址 (url)" },
    { value: "targetIp", label: "目标 IP (targetIp)" },
    { value: "responseTime", label: "总耗时 (responseTime)" },
    { value: "responseCode", label: "状态码 (responseCode)" },
    { value: "dnsTime", label: "DNS耗时 (dnsTime)" },
    { value: "connectTime", label: "连接耗时 (connectTime)" },
    { value: "sslTime", label: "TLS 耗时 (sslTime)" },
    { value: "requestTime", label: "请求发送耗时 (requestTime)" },
    { value: "waitTime", label: "等待耗时 (waitTime)" },
    { value: "downloadTime", label: "下载耗时 (downloadTime)" },
    { value: "requestMethod", label: "请求方法 (requestMethod)" },
    { value: "httpVersion", label: "HTTP 版本 (httpVersion)" },
    { value: "responseSize", label: "响应大小 (responseSize)" },
  ],
  websocket: [
    { value: "succeed", label: "是否成功 (succeed)" },
    { value: "url", label: "目标地址 (url)" },
    { value: "targetIp", label: "目标 IP (targetIp)" },
    { value: "mode", label: "检测模式 (mode)" },
    { value: "responseTime", label: "总耗时 (responseTime)" },
    { value: "handshakeTime", label: "握手耗时 (handshakeTime)" },
    { value: "pingTime", label: "Ping/Pong 耗时 (pingTime)" },
    { value: "messageTime", label: "业务消息耗时 (messageTime)" },
    { value: "dnsTime", label: "DNS 耗时 (dnsTime)" },
    { value: "connectTime", label: "TCP 耗时 (connectTime)" },
    { value: "sslTime", label: "TLS 耗时 (sslTime)" },
    { value: "responseCode", label: "握手 HTTP 状态码 (responseCode)" },
    { value: "responseSize", label: "响应字节数 (responseSize)" },
    { value: "subprotocol", label: "协商子协议 (subprotocol)" },
  ],
  dns: [
    { value: "succeed", label: "是否成功 (succeed)" },
    { value: "url", label: "域名 (url)" },
    { value: "dnsTime", label: "DNS耗时 (dnsTime)" },
    { value: "isHijacked", label: "是否劫持 (isHijacked)" },
  ],
  filedownload: [
    { value: "succeed", label: "是否成功 (succeed)" },
    { value: "url", label: "目标地址 (url)" },
    { value: "targetIp", label: "目标 IP (targetIp)" },
    { value: "responseCode", label: "状态码 (responseCode)" },
    { value: "dnsTime", label: "DNS耗时 (dnsTime)" },
    { value: "connectTime", label: "连接耗时 (connectTime)" },
    { value: "sslTime", label: "TLS 耗时 (sslTime)" },
    { value: "requestTime", label: "请求发送耗时 (requestTime)" },
    { value: "waitTime", label: "等待耗时 (waitTime)" },
    { value: "downloadTime", label: "下载耗时 (downloadTime)" },
    { value: "downloadSpeed", label: "下载速度 (downloadSpeed)" },
    { value: "responseTime", label: "响应耗时 (responseTime)" },
    { value: "firstByteTime", label: "首包耗时 (firstByteTime)" },
    { value: "ipAddrType", label: "IP 地址类型 (ipAddrType)" },
  ],
  webspeedtest: [
    { value: "succeed", label: "是否成功 (succeed)" },
    { value: "url", label: "目标地址 (url)" },
    { value: "targetIp", label: "目标 IP (targetIp)" },
    { value: "browserType", label: "浏览器类型 (browserType)" },
    { value: "responseTime", label: "响应耗时 (responseTime)" },
    { value: "lastByteTime", label: "整体耗时 (lastByteTime)" },
    { value: "firstByteTime", label: "首包耗时 (firstByteTime)" },
    { value: "downloadTime", label: "下载耗时 (downloadTime)" },
    { value: "downloadSpeed", label: "下载速度 (downloadSpeed)" },
    { value: "dnsTime", label: "DNS耗时 (dnsTime)" },
    { value: "connectTime", label: "连接耗时 (connectTime)" },
    { value: "sslTime", label: "TLS 耗时 (sslTime)" },
    { value: "firstPaintTime", label: "首绘时间 (firstPaintTime)" },
    { value: "firstScreenTime", label: "首屏时间 (firstScreenTime)" },
    { value: "domReadyTime", label: "DOM Ready 时间 (domReadyTime)" },
    { value: "domCompleteTime", label: "DOM Complete 时间 (domCompleteTime)" },
    { value: "onLoadTime", label: "OnLoad时间 (onLoadTime)" },
    { value: "downSpeed", label: "整体下载速度 (downSpeed)" },
    { value: "renderSpeed", label: "渲染速度 (renderSpeed)" },
    { value: "bytesDownload", label: "下载字节数 (bytesDownload)" },
    { value: "resourceNum", label: "资源总数 (resourceNum)" },
    { value: "resourceRightNum", label: "资源成功数 (resourceRightNum)" },
    { value: "resourceErrorNum", label: "资源错误数 (resourceErrorNum)" },
    { value: "roundTrips", label: "网络往返次数 (roundTrips)" },
    { value: "dnsLookUps", label: "DNS 查询次数 (dnsLookUps)" },
    { value: "tcpConnects", label: "TCP 连接次数 (tcpConnects)" },
  ],
  cert: [
    { value: "succeed", label: "是否成功 (succeed)" },
    { value: "url", label: "目标地址 (url)" },
    { value: "targetIp", label: "目标 IP (targetIp)" },
    { value: "responseCode", label: "状态码 (responseCode)" },
    { value: "dnsTime", label: "DNS耗时 (dnsTime)" },
    { value: "connectTime", label: "连接耗时 (connectTime)" },
    { value: "sslTime", label: "TLS 耗时 (sslTime)" },
    { value: "requestTime", label: "请求发送耗时 (requestTime)" },
    { value: "waitTime", label: "等待耗时 (waitTime)" },
    { value: "downloadTime", label: "下载耗时 (downloadTime)" },
    { value: "responseTime", label: "响应耗时 (responseTime)" },
    { value: "certValid", label: "证书有效 (certValid)" },
    { value: "certExpiryDay", label: "证书剩余天数 (certExpiryDay)" },
    { value: "sslTime", label: "TLS耗时 (sslTime)" },
    { value: "ipAddrType", label: "IP 地址类型 (ipAddrType)" },
    { value: "certIssuer", label: "证书签发者 (certIssuer)" },
    { value: "certSubject", label: "证书主题 (certSubject)" },
    { value: "certEncryptAlgorithm", label: "加密算法 (certEncryptAlgorithm)" },
    { value: "certVersion", label: "证书版本 (certVersion)" },
  ],
  sql: [
    { value: "succeed", label: "是否成功 (succeed)" },
    { value: "databaseType", label: "数据库类型 (databaseType)" },
    { value: "host", label: "主机地址 (host)" },
    { value: "port", label: "端口 (port)" },
    { value: "database", label: "数据库名 (database)" },
    { value: "connectionTime", label: "连接耗时 (connectionTime)" },
    { value: "queryTime", label: "查询耗时 (queryTime)" },
    { value: "connectionSuccess", label: "连接成功 (connectionSuccess)" },
    { value: "querySuccess", label: "查询成功 (querySuccess)" },
  ],
  mtr: [
    { value: "succeed", label: "是否成功 (succeed)" },
    { value: "url", label: "目标地址 (url)" },
    { value: "tracertTime", label: "追踪耗时 (tracertTime)" },
    { value: "hopCount", label: "跳数 (hopCount)" },
    { value: "maxHops", label: "最大跳数 (maxHops)" },
    { value: "timeout", label: "超时时间 (timeout)" },
    { value: "packetCount", label: "发包数 (packetCount)" },
    { value: "targetReached", label: "是否到达终点 (targetReached)" },
  ],
};

export type PolicyConditionRow = {
  id: string;
  field: string;
  operator: string;
  value: string;
  nextOp?: "and" | "or";
};

export function inferActionKind(item: any): ActionKind {
  if (item?.kind === "executor") return "executor";
  if (item?.kind === "channel") return "channel";
  if (item?.actionType === "DispatchOneTimeTaskAction") return "executor";
  return "channel";
}

export function csvToArray(input: string): string[] {
  return input
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

export function arrayToCsv(input?: string[] | null): string {
  if (!input || !input.length) return "";
  return input.join(", ");
}

export function safeParseJSON(raw: string): { ok: boolean; value?: any; error?: string } {
  const text = raw.trim();
  if (!text) return { ok: true, value: null };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e: any) {
    return { ok: false, error: e?.message || "JSON 解析失败" };
  }
}

export function pickActionTypeByKind(kind: ActionKind): string {
  return (
    ACTION_TYPE_OPTIONS.find((x) => x.kind === kind)?.value ||
    ACTION_TYPE_OPTIONS[0].value
  );
}

export function mergeLegacyActionConfig(item: any): any {
  const base =
    item?.config && typeof item.config === "object"
      ? { ...item.config }
      : safeParseJSON(typeof item?.config === "string" ? item.config : "").value || {};

  if (item?.webhook && base.webhook === undefined) base.webhook = item.webhook;
  if (item?.secret && base.secret === undefined) base.secret = item.secret;
  if (item?.method && base.method === undefined) base.method = item.method;
  if (item?.actionType === "SyslogAction" && item?.webhook && base.address === undefined) {
    base.address = item.webhook;
  }
  return base;
}

export function actionTypeLabel(actionType: string): string {
  return (
    ACTION_TYPE_OPTIONS.find((x) => x.value === actionType)?.label || actionType
  );
}

export function normalizeTaskType(value: string): string {
  return (value || "").toLowerCase().trim();
}

export function isPluginTaskType(value: string): boolean {
  return /^plugin:[a-z0-9._-]+$/.test(normalizeTaskType(value));
}

export function isAllTaskType(value: string): boolean {
  return normalizeTaskType(value) === ALERT_TASK_TYPE_ALL;
}

export function fieldsForTaskType(taskType: string): { value: string; label: string }[] {
  const normalized = normalizeTaskType(taskType);
  if (isPluginTaskType(normalized)) {
    return [
      { value: "succeed", label: "是否成功 (succeed)" },
      { value: "resultCode", label: "结果码 (resultCode)" },
      { value: "responseTime", label: "耗时 (responseTime)" },
      { value: "target", label: "目标 (target)" },
      { value: "pluginName", label: "插件名 (pluginName)" },
      { value: "error", label: "错误信息 (error)" },
      { value: "value", label: "通用数值 (value)" },
    ];
  }
  return TASK_TYPE_FIELDS[normalized] || [];
}

export function autoAlertType(taskType: string, field: string, operator: string): string {
  const normalizedTaskType = normalizeTaskType(taskType);
  const normalizedField = (field || "").trim();
  void operator;

  if (normalizedTaskType === ALERT_TASK_TYPE_ALL) {
    return "TaskExecutionStatus";
  }
  if (normalizedTaskType === "ping") {
    if (normalizedField === "icmpLossRate") return "PingLossHigh";
    if (normalizedField === "icmpTime" || normalizedField === "tcpMaxTime") {
      return "PingLatencyHigh";
    }
    return "PingError";
  }
  if (normalizedTaskType === "http") {
    if (normalizedField === "succeed" || normalizedField === "responseCode") {
      return "HTTPError";
    }
    return "HTTPThreshold";
  }
  if (normalizedTaskType === "websocket") {
    return normalizedField === "succeed" || normalizedField === "responseCode"
      ? "WebSocketError" : "WebSocketThreshold";
  }
  if (normalizedTaskType === "dns") {
    if (normalizedField === "isHijacked") return "DNSHijack";
    if (normalizedField === "succeed") return "DNSError";
    return "DNSTimeHigh";
  }
  if (normalizedTaskType === "filedownload") {
    if (normalizedField === "succeed") return "FileDownloadError";
    return "FileDownloadSlow";
  }
  if (normalizedTaskType === "webspeedtest") {
    if (normalizedField === "succeed") return "WebSpeedTestError";
    return "WebSpeedSlow";
  }
  if (normalizedTaskType === "cert") {
    if (normalizedField === "certExpiryDay") return "CertExpirySoon";
    return "CertError";
  }
  if (normalizedTaskType === "sql") {
    if (normalizedField === "succeed" || normalizedField === "querySuccess") {
      return "SQLError";
    }
    return "SQLQuerySlow";
  }
  if (normalizedTaskType === "mtr") {
    if (normalizedField === "succeed" || normalizedField === "targetReached") {
      return "MTRError";
    }
    return "MTRPathAbnormal";
  }
  return "TaskExecutionStatus";
}

export function readPolicyActionIDs(item: any, key: "channel" | "executor"): number[] {
  if (key === "channel") {
    if (Array.isArray(item?.channelActionIds)) return item.channelActionIds;
    if (Array.isArray(item?.channelActionIDs)) return item.channelActionIDs;
    return [];
  }
  if (Array.isArray(item?.executeActionIds)) return item.executeActionIds;
  if (Array.isArray(item?.executeActionIDs)) return item.executeActionIDs;
  return [];
}

export function parseThresholdValue(raw: string): any {
  const text = (raw || "").trim();
  if (text === "") return "";
  if (text.toLowerCase() === "true") return true;
  if (text.toLowerCase() === "false") return false;
  const num = Number(text);
  if (!Number.isNaN(num)) return num;
  return text;
}

export function newPolicyConditionRow(taskType: string): PolicyConditionRow {
  if (isAllTaskType(taskType)) {
    return {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      field: "succeed",
      operator: "=",
      value: "false",
      nextOp: "and",
    };
  }
  const field = fieldsForTaskType(taskType)?.[0]?.value || "succeed";
  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    field,
    operator: ">",
    value: "",
    nextOp: "and",
  };
}

const ALERT_TYPE_TRANSLATION_KEYS: Record<string, string> = {
  TaskExecutionStatus: "alert.alertTypes.TaskExecutionStatus",
  PingError: "alert.alertTypes.PingError",
  PingLossHigh: "alert.alertTypes.PingLossHigh",
  PingLatencyHigh: "alert.alertTypes.PingLatencyHigh",
  HTTPError: "alert.alertTypes.HTTPError",
  HTTPThreshold: "alert.alertTypes.HTTPThreshold",
  WebSocketError: "alert.alertTypes.WebSocketError",
  WebSocketThreshold: "alert.alertTypes.WebSocketThreshold",
  DNSError: "alert.alertTypes.DNSError",
  DNSHijack: "alert.alertTypes.DNSHijack",
  DNSTimeHigh: "alert.alertTypes.DNSTimeHigh",
  FileDownloadError: "alert.alertTypes.FileDownloadError",
  FileDownloadSlow: "alert.alertTypes.FileDownloadSlow",
  WebSpeedTestError: "alert.alertTypes.WebSpeedTestError",
  WebSpeedSlow: "alert.alertTypes.WebSpeedSlow",
  CertError: "alert.alertTypes.CertError",
  CertExpirySoon: "alert.alertTypes.CertExpirySoon",
  SQLError: "alert.alertTypes.SQLError",
  SQLQuerySlow: "alert.alertTypes.SQLQuerySlow",
  MTRError: "alert.alertTypes.MTRError",
  MTRPathAbnormal: "alert.alertTypes.MTRPathAbnormal",
  ProbeOffline: "alert.alertTypes.ProbeOffline",
  IPAMAssetOffline: "alert.alertTypes.IPAMAssetOffline",
  LicenseExpirySoon: "alert.alertTypes.LicenseExpirySoon",
};

const ALERT_FIELD_TRANSLATION_KEYS: Record<string, string> = {
  succeed: "alert.fields.succeed",
  url: "alert.fields.url",
  targetIp: "alert.fields.targetIp",
  protocol: "alert.fields.protocol",
  port: "alert.fields.port",
  icmpLossRate: "alert.fields.icmpLossRate",
  icmpTime: "alert.fields.icmpTime",
  icmpBagCount: "alert.fields.icmpBagCount",
  icmpBagLossCount: "alert.fields.icmpBagLossCount",
  tcpTime: "alert.fields.tcpTime",
  tcpMaxTime: "alert.fields.tcpMaxTime",
  tcpMinTime: "alert.fields.tcpMinTime",
  tcpCount: "alert.fields.tcpCount",
  tcpFailedCount: "alert.fields.tcpFailedCount",
  tcpSuccessRate: "alert.fields.tcpSuccessRate",
  responseTime: "alert.fields.responseTime",
  responseCode: "alert.fields.responseCode",
  mode: "alert.fields.mode",
  handshakeTime: "alert.fields.handshakeTime",
  pingTime: "alert.fields.pingTime",
  messageTime: "alert.fields.messageTime",
  subprotocol: "alert.fields.subprotocol",
  dnsTime: "alert.fields.dnsTime",
  connectTime: "alert.fields.connectTime",
  requestTime: "alert.fields.requestTime",
  waitTime: "alert.fields.waitTime",
  requestMethod: "alert.fields.requestMethod",
  httpVersion: "alert.fields.httpVersion",
  responseSize: "alert.fields.responseSize",
  isHijacked: "alert.fields.isHijacked",
  downloadTime: "alert.fields.downloadTime",
  downloadSpeed: "alert.fields.downloadSpeed",
  browserType: "alert.fields.browserType",
  lastByteTime: "alert.fields.lastByteTime",
  firstByteTime: "alert.fields.firstByteTime",
  firstPaintTime: "alert.fields.firstPaintTime",
  firstScreenTime: "alert.fields.firstScreenTime",
  domReadyTime: "alert.fields.domReadyTime",
  domCompleteTime: "alert.fields.domCompleteTime",
  onLoadTime: "alert.fields.onLoadTime",
  downSpeed: "alert.fields.downSpeed",
  renderSpeed: "alert.fields.renderSpeed",
  bytesDownload: "alert.fields.bytesDownload",
  resourceNum: "alert.fields.resourceNum",
  resourceRightNum: "alert.fields.resourceRightNum",
  resourceErrorNum: "alert.fields.resourceErrorNum",
  roundTrips: "alert.fields.roundTrips",
  dnsLookUps: "alert.fields.dnsLookUps",
  tcpConnects: "alert.fields.tcpConnects",
  certValid: "alert.fields.certValid",
  certExpiryDay: "alert.fields.certExpiryDay",
  sslTime: "alert.fields.sslTime",
  ipAddrType: "alert.fields.ipAddrType",
  certIssuer: "alert.fields.certIssuer",
  certSubject: "alert.fields.certSubject",
  certEncryptAlgorithm: "alert.fields.certEncryptAlgorithm",
  certVersion: "alert.fields.certVersion",
  databaseType: "alert.fields.databaseType",
  host: "alert.fields.host",
  database: "alert.fields.database",
  connectionTime: "alert.fields.connectionTime",
  connectionSuccess: "alert.fields.connectionSuccess",
  queryTime: "alert.fields.queryTime",
  querySuccess: "alert.fields.querySuccess",
  tracertTime: "alert.fields.tracertTime",
  hopCount: "alert.fields.hopCount",
  maxHops: "alert.fields.maxHops",
  timeout: "alert.fields.timeout",
  packetCount: "alert.fields.packetCount",
  targetReached: "alert.fields.targetReached",
};

const DYNAMIC_ALERT_TYPE_PATTERN = /^([A-Z]+)_(.+)_(==|=|!=|>=|<=|>|<|eq|ne|gt|gte|lt|lte|in|contains|regex|exists)$/;

export function taskTypeLabel(taskType: string, t: TFunction): string {
  const normalized = normalizeTaskType(taskType);
  if (normalized === ALERT_TASK_TYPE_ALL) {
    return t("alert.taskTypes.all");
  }
  if (isPluginTaskType(normalized)) {
    return `Plugin: ${normalized.slice("plugin:".length)}`;
  }
  const translated = t(`task.types.${normalized}`, { defaultValue: "" });
  if (translated) {
    return translated;
  }
  return taskType || "-";
}

export function alertFieldLabel(field: string, t: TFunction): string {
  const normalized = (field || "").trim().replace(/_/g, ".");
  const key = ALERT_FIELD_TRANSLATION_KEYS[normalized] || ALERT_FIELD_TRANSLATION_KEYS[field];
  if (key) {
    return t(key);
  }
  return field || "-";
}

export function alertTypeLabel(alertType: string, t: TFunction): string {
  const normalized = (alertType || "").trim();
  if (!normalized) {
    return "-";
  }

  const translationKey = ALERT_TYPE_TRANSLATION_KEYS[normalized];
  if (translationKey) {
    const translated = t(translationKey);
    return translated === translationKey ? normalized : translated;
  }

  const dynamicMatch = normalized.match(DYNAMIC_ALERT_TYPE_PATTERN);
  if (dynamicMatch) {
    const [, taskTypeKey, fieldKey, operator] = dynamicMatch;
    return `${taskTypeLabel(taskTypeKey.toLowerCase(), t)} ${alertFieldLabel(fieldKey, t)} ${operator}`;
  }

  return normalized;
}
