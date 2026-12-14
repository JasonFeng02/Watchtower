import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useId, type ReactNode } from "react";

export const ipRegex =
  /^(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
export const ipv6Regex =
  /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
export const urlRegex =
  /^(https?:\/\/)?((([a-zA-Z0-9][-a-zA-Z0-9]*[a-zA-Z0-9]|[a-zA-Z0-9])\.)+([-a-zA-Z0-9]+\.)*[a-zA-Z][a-zA-Z0-9-]{0,22}[a-zA-Z]|((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)(\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)){3}))(?::\d{1,5})?(?:\/[-a-zA-Z0-9()@:%_\+.~#?&//=]*)?$/;
export const domainRegex =
  /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;

function stripIPv6Brackets(value: string) {
  const text = value.trim();
  if (text.startsWith("[") && text.endsWith("]")) {
    return text.slice(1, -1);
  }
  return text;
}

function isIPv6(value: string) {
  return ipv6Regex.test(stripIPv6Brackets(value));
}

function isIPv4(value: string) {
  return ipRegex.test(value.trim());
}

function isIP(value: string) {
  return isIPv4(value) || isIPv6(value);
}

function isValidURL(value: string) {
  const text = value.trim();
  if (!text) return false;
  // 兼容无 scheme 的输入（例如 example.com / [2400:3200::1]:80）。
  const candidate = text.includes("://") ? text : `http://${text}`;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidHost(value: string) {
  const text = value.trim();
  if (!text) return false;
  return isIP(text) || domainRegex.test(text);
}

function parseHTTPHeaders(
  raw: unknown,
): { ok: true; value: Record<string, string> } | { ok: false; error: string } {
  if (raw == null || raw === "") {
    return { ok: true, value: {} };
  }

  let parsed: unknown = raw;
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!text) {
      return { ok: true, value: {} };
    }
    try {
      parsed = JSON.parse(text);
    } catch (e: any) {
      return { ok: false, error: `请求头 JSON 解析失败: ${e?.message || "格式错误"}` };
    }
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "请求头必须是 JSON 对象，例如 {\"Authorization\":\"Bearer xxx\"}" };
  }

  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    const key = String(k || "").trim();
    if (!key) {
      return { ok: false, error: "请求头存在空 key" };
    }
    out[key] = v == null ? "" : String(v);
  }

  return { ok: true, value: out };
}

export const defaultParams: Record<string, any> = {
  ping: {
    url: "",
    protocol: "ICMP",
    port: null,
    sizeBytes: 56,
    timeout: 5,
    thresholdLossA: 10,
    thresholdLossB: 25,
    thresholdLossC: 50,
    thresholdRttA: 150,
    thresholdRttB: 200,
    thresholdRttC: 300,
  },
  http: {
    method: "GET",
    url: "",
    headers: {},
    sslVerify: true,
    timeout: 5,
    successCondition: "none",
    expectedStatusMin: 200,
    expectedStatusMax: 299,
    expectedStatusCode: 200,
    expectedStatusClass: "2xx",
    expectedBody: "",
    thresholdLatA: 150,
    thresholdLatB: 200,
    thresholdLatC: 300,
  },
  websocket: {
    url: "",
    mode: "handshake",
    headers: {},
    sslVerify: true,
    subprotocols: [],
    message: "",
    matchType: "none",
    expectedResponse: "",
    timeoutMs: 10000,
  },
  dns: {
    domainName: "",
    dnsServers: [],
    expectedIps: [],
    protocol: "UDP",
    timeout: 5,
  },
  filedownload: {
    url: "",
    sslVerify: true,
    timeout: 5,
  },
  webspeedtest: {
    url: "",
    sslVerify: true,
    browserType: "chrome",
    timeout: 5,
    thresholdDurA: 3000,
    thresholdDurB: 8000,
    thresholdDurC: 15000,
  },
  cert: {
    url: "",
    sslVerify: true,
    timeout: 5,
  },
  sql: {
    databaseType: "MySQL",
    tls: true,
    host: "",
    port: 3306,
    database: "",
    user: "",
    password: "",
    query: "",
    connectionTimeoutMs: 5000,
    thresholdConnectionTimeA: 100,
    thresholdConnectionTimeB: 300,
    thresholdConnectionTimeC: 500,
    thresholdQueryTimeA: 200,
    thresholdQueryTimeB: 500,
    thresholdQueryTimeC: 1000,
  },
  mtr: {
    target: "",
    maxHops: 30,
    timeout: 5,
    packetCount: 10,
  },
};

function isPluginTaskType(taskType: string) {
  return /^plugin:[a-z0-9._-]+$/.test(String(taskType || "").trim().toLowerCase());
}

export function initialTaskParams(taskType: string, saved?: Record<string, unknown>) {
  const defaults = { ...defaultParams[taskType] };
  if (saved) {
    // Missing thresholds on a saved task are disabled. Defaults apply only to new tasks.
    for (const field of Object.keys(defaults)) {
      if (field.startsWith("threshold") && !(field in saved)) delete defaults[field];
    }
  }
  return structuredClone({ ...defaults, ...saved });
}

export function validateTaskParams(taskType: string, params: any) {
  const errors: string[] = [];
  try {
    if (isPluginTaskType(taskType)) {
      if (!params || typeof params !== "object" || Array.isArray(params)) {
        errors.push("插件任务参数必须是 JSON 对象");
      }
    } else if (taskType === "ping") {
      if (!params.url) errors.push("请输入目标地址");
      else if (!isIP(params.url) && !isValidURL(params.url))
        errors.push("请输入有效的IP地址或域名");
      if (
        (params.protocol === "TCP" || params.protocol === "UDP") &&
        !params.port
      )
        errors.push("TCP/UDP协议需要指定端口号");
      if (!params.sizeBytes || params.sizeBytes < 1 || params.sizeBytes > 65507)
        errors.push("请输入正确的包大小(1-65507)");
      if (!params.timeout || params.timeout < 1 || params.timeout > 60)
        errors.push("请输入正确的超时时间(1-60s)");
    } else if (taskType === "http") {
      if (!params.url) errors.push("请输入URL");
      else if (!isValidURL(params.url))
        errors.push("请输入有效的URL (例如: https://example.com)");
      if (!params.method) errors.push("请选择请求方法");
      if (!params.timeout || params.timeout < 1 || params.timeout > 60)
        errors.push("请输入正确的超时时间(1-60s)");
      const parsedHeaders = parseHTTPHeaders(params.headers);
      if (!parsedHeaders.ok) {
        errors.push(parsedHeaders.error);
      }
      const successCondition = params.successCondition || "none";
      if (successCondition === "statusRange") {
        const min = Number(params.expectedStatusMin);
        const max = Number(params.expectedStatusMax);
        if (!Number.isInteger(min) || min < 100 || min > 599) {
          errors.push("状态码最小值必须在 100-599 之间");
        }
        if (!Number.isInteger(max) || max < 100 || max > 599) {
          errors.push("状态码最大值必须在 100-599 之间");
        }
        if (Number.isInteger(min) && Number.isInteger(max) && min > max) {
          errors.push("状态码范围最小值不能大于最大值");
        }
      } else if (successCondition === "statusCode") {
        const code = Number(params.expectedStatusCode);
        if (!Number.isInteger(code) || code < 100 || code > 599) {
          errors.push("精确状态码必须在 100-599 之间");
        }
      } else if (successCondition === "statusClass") {
        const statusClass = String(params.expectedStatusClass || "").trim();
        if (!["2xx", "3xx", "4xx", "5xx"].includes(statusClass)) {
          errors.push("状态码分类仅支持 2xx/3xx/4xx/5xx");
        }
      } else if (
        successCondition === "bodyContains" ||
        successCondition === "bodyExact" ||
        successCondition === "bodyRegex"
      ) {
        const expectedBody = String(params.expectedBody || "");
        if (!expectedBody.trim()) {
          errors.push("请填写响应体匹配值");
        } else if (successCondition === "bodyRegex") {
          try {
            new RegExp(expectedBody);
          } catch {
            errors.push("响应体正则表达式无效");
          }
        }
      }
    } else if (taskType === "websocket") {
      try {
        const url = new URL(String(params.url || ""));
        if (!["ws:", "wss:"].includes(url.protocol) || !url.hostname || url.username || url.password || url.hash) {
          errors.push("WebSocket URL 须使用 ws:// 或 wss://，且不能包含用户名、密码或片段");
        }
      } catch {
        errors.push("请输入有效的 WebSocket URL（例如 wss://example.com/ws）");
      }
      if (!["handshake", "ping", "message"].includes(params.mode || "handshake")) {
        errors.push("请选择有效的 WebSocket 检测模式");
      }
      const timeoutMs = Number(params.timeoutMs ?? 10000);
      if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) {
        errors.push("WebSocket 超时时间必须为 1-120000 毫秒");
      }
      const parsedHeaders = parseHTTPHeaders(params.headers);
      if (!parsedHeaders.ok) {
        errors.push(parsedHeaders.error);
      } else {
        for (const [key, value] of Object.entries(parsedHeaders.value)) {
          if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key) || /[\r\n]/.test(value)) {
            errors.push("请求头名称或值无效");
            break;
          }
          if (["connection", "upgrade", "sec-websocket-key", "sec-websocket-version", "sec-websocket-extensions", "sec-websocket-protocol"].includes(key.toLowerCase())) {
            errors.push("WebSocket 握手头由探针生成；子协议请在子协议字段配置");
            break;
          }
        }
      }
      const subprotocols = typeof params.subprotocols === "string"
        ? params.subprotocols.split(",").map((value: string) => value.trim()).filter(Boolean)
        : params.subprotocols;
      if (subprotocols != null && (!Array.isArray(subprotocols) || subprotocols.some((value: unknown) => typeof value !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(value)))) {
        errors.push("子协议须为有效的协议名称，使用逗号分隔");
      }
      if ((params.mode || "handshake") === "message") {
        if (new TextEncoder().encode(String(params.message ?? "")).length > 1024 * 1024) {
          errors.push("发送消息不能超过 1 MiB");
        }
        const matchType = params.matchType || "none";
        if (!["none", "contains", "exact", "regex"].includes(matchType)) {
          errors.push("请选择有效的响应消息匹配规则");
        }
        // Regex syntax is validated by the server's Go/RE2 engine. JavaScript
        // rejects valid Go expressions such as (?i), so do not validate it here.
      } else if ((params.matchType || "none") !== "none") {
        errors.push("响应消息匹配仅适用于业务消息模式");
      }
    } else if (taskType === "dns") {
      if (!params.domainName) errors.push("请输入域名");
      else if (!domainRegex.test(params.domainName))
        errors.push("请输入有效的域名格式");
      if (!params.dnsServers || params.dnsServers.length === 0) {
        errors.push("请输入至少一个DNS服务器地址");
      } else {
        for (const ip of params.dnsServers) {
          if (!isIP(ip))
            errors.push(`DNS服务器 ${ip} 不是有效的IP地址`);
        }
      }
      if (params.expectedIps && params.expectedIps.length > 0) {
        for (const ip of params.expectedIps) {
          if (!isIP(ip)) errors.push(`期望IP ${ip} 不是有效的IP地址`);
        }
      }
      if (!params.timeout || params.timeout < 1 || params.timeout > 60)
        errors.push("请输入正确的超时时间(1-60s)");
    } else if (taskType === "filedownload") {
      if (!params.url) errors.push("请输入下载URL");
      else if (
        !params.url.startsWith("http://") &&
        !params.url.startsWith("https://")
      )
        errors.push("FileDownload URL必须以http://或https://开头");
      if (!params.timeout || params.timeout < 1 || params.timeout > 60)
        errors.push("请输入正确的超时时间(1-60s)");
    } else if (taskType === "webspeedtest") {
      if (!params.url) errors.push("请输入URL");
      else if (
        !params.url.startsWith("http://") &&
        !params.url.startsWith("https://")
      )
        errors.push("WebSpeedTest URL必须以http://或https://开头");
      if (!params.timeout || params.timeout < 1 || params.timeout > 60)
        errors.push("请输入正确的超时时间(1-60s)");
    } else if (taskType === "cert") {
      if (!params.url) errors.push("请输入URL");
      else if (
        !params.url.startsWith("http://") &&
        !params.url.startsWith("https://")
      )
        errors.push("证书探测 URL必须以http://或https://开头");
      if (!params.timeout || params.timeout < 1 || params.timeout > 60)
        errors.push("请输入正确的超时时间(1-60s)");
    } else if (taskType === "sql") {
      if (!params.host) errors.push("请输入主机地址");
      else if (!isValidHost(params.host))
        errors.push("请输入有效的主机IP地址或域名");
      if (!params.port) errors.push("请输入端口号");
      if (!params.database) errors.push("请输入数据库名");
      if (!params.user) errors.push("请输入用户名");
      if (!params.password && !params.passwordRef?.trim() && !params.password_ref?.trim()) {
        errors.push("请输入密码或密码引用");
      }
      if (!params.connectionTimeoutMs || params.connectionTimeoutMs < 100)
        errors.push("连接超时时间至少为100ms");
    } else if (taskType === "mtr") {
      if (!params.target) errors.push("请输入目标地址");
      else if (!isValidHost(params.target))
        errors.push("请输入有效的目标IP地址或域名");
      if (!params.maxHops || params.maxHops < 1 || params.maxHops > 255)
        errors.push("请输入正确的最大跳数");
      if (
        !params.packetCount ||
        params.packetCount < 1 ||
        params.packetCount > 100
      )
        errors.push("请输入每跳发包数(1-100)");
      if (!params.timeout || params.timeout < 1 || params.timeout > 60)
        errors.push("请输入正确的超时时间(1-60s)");
    }
  } catch (e) {
    errors.push("参数验证系统出错");
  }
  return errors;
}

// Keep the API payload structured while allowing the same JSON header editor as HTTP.
export function normalizeTaskParams(taskType: string, params: any) {
  if (taskType === "http" && typeof params.headers === "string") {
    const headers = parseHTTPHeaders(params.headers);
    if (headers.ok) return { ...params, headers: headers.value };
  }
  if (taskType !== "websocket") return params;
  const headers = parseHTTPHeaders(params.headers);
  const subprotocols = typeof params.subprotocols === "string"
    ? params.subprotocols.split(",").map((value: string) => value.trim()).filter(Boolean)
    : params.subprotocols;
  const normalized = { ...params, headers: headers.ok ? headers.value : params.headers, subprotocols };
  if ((params.mode || "handshake") !== "message") {
    normalized.matchType = "none";
    delete normalized.message;
    delete normalized.expectedResponse;
  }
  return normalized;
}

function WebSocketParamsForm({
  params,
  setParams,
  step,
}: {
  params: any;
  setParams: (p: any) => void;
  step: 1 | 2;
}) {
  const set = (key: string, value: any) =>
    setParams((previous: any) => ({ ...previous, [key]: value }));
  const mode = params.mode || "handshake";
  const headersText = typeof params.headers === "string"
    ? params.headers
    : Object.keys(params.headers || {}).length
      ? JSON.stringify(params.headers, null, 2)
      : "";
  const setMode = (value: string) => setParams((previous: any) =>
    value === "message"
      ? { ...previous, mode: value }
      : { ...previous, mode: value, matchType: "none", message: "", expectedResponse: "" },
  );

  if (step === 2) {
    return (
      <div className="p-4 bg-muted/30 border rounded-md text-sm text-muted-foreground text-center">
        握手模式校验协议升级；Ping/Pong 模式等待对应 Pong；业务消息模式发送文本消息并校验响应。
        可在告警策略中配置可用性与耗时阈值。
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <ParamField label="WebSocket URL" value={params.url}
          onChange={(value) => set("url", value)} placeholder="wss://example.com/ws" />
      </div>
      <div>
        <ParamSelect
          label="检测模式"
          value={mode} onValueChange={setMode}
        >
          <option value="handshake">握手</option>
          <option value="ping">Ping/Pong</option>
          <option value="message">业务消息</option>
        </ParamSelect>
      </div>
      <ParamField label="超时时间（毫秒）" value={params.timeoutMs ?? 10000}
        onChange={(value) => set("timeoutMs", value)} type="number" />
      <div className="sm:col-span-2 flex items-center gap-2">
        <Switch id="websocketSslVerify" checked={params.sslVerify !== false}
          onCheckedChange={(value) => set("sslVerify", !!value)} />
        <Label htmlFor="websocketSslVerify" className="text-xs font-normal">验证 TLS 证书（wss）</Label>
      </div>
      <div className="sm:col-span-2">
        <ParamField label="子协议（逗号分隔，可选）"
          value={Array.isArray(params.subprotocols) ? params.subprotocols.join(",") : params.subprotocols || ""}
          onChange={(value: string) => set("subprotocols", value)} placeholder="graphql-transport-ws" />
      </div>
      <div className="sm:col-span-2 space-y-1">
        <Label className="text-xs text-muted-foreground">请求头（JSON，可选）</Label>
        <Textarea value={headersText} onChange={(event) => set("headers", event.target.value)}
          placeholder={'{"Authorization":"Bearer token"}'} className="min-h-[90px] text-xs font-mono" />
      </div>
      {mode === "message" && (
        <>
          <div className="sm:col-span-2 space-y-1">
            <Label className="text-xs text-muted-foreground">发送文本消息</Label>
            <Textarea value={params.message ?? ""} onChange={(event) => set("message", event.target.value)}
              placeholder={'{"action":"ping"}'} className="min-h-[90px] text-xs font-mono" />
          </div>
          <div className="sm:col-span-2">
            <ParamSelect
              label="响应消息匹配"
              value={params.matchType || "none"} onValueChange={(value) => set("matchType", value)}
            >
              <option value="none">收到消息即成功</option>
              <option value="contains">包含匹配</option>
              <option value="exact">完全匹配</option>
              <option value="regex">正则匹配</option>
            </ParamSelect>
          </div>
          {(params.matchType || "none") !== "none" && (
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-xs text-muted-foreground">期望响应消息</Label>
              <Textarea value={params.expectedResponse ?? ""}
                onChange={(event) => set("expectedResponse", event.target.value)} className="text-xs font-mono" />
              {params.matchType === "regex" && (
                <p className="text-xs text-muted-foreground">使用 Go / RE2 兼容正则；不支持反向引用和前后查找。</p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PluginParamsForm({
  params,
  setParams,
  step,
}: {
  params: any;
  setParams: (p: any) => void;
  step: 1 | 2;
}) {
  const text =
    typeof params === "string"
      ? params
      : params && typeof params === "object" && !Array.isArray(params)
        ? JSON.stringify(params, null, 2)
        : "{}";

  if (step === 2) {
    return (
      <div className="rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground">
        插件任务的指标字段由插件输出定义；如需告警，可在告警策略中按插件输出字段配置规则。
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Label className="text-xs text-muted-foreground">插件参数 JSON</Label>
      <Textarea
        value={text}
        onChange={(e) => {
          try {
            const next = JSON.parse(e.target.value || "{}");
            setParams(next && typeof next === "object" && !Array.isArray(next) ? next : {});
          } catch {
            setParams(e.target.value);
          }
        }}
        placeholder='{"target":"https://example.com","timeout":10}'
        className="min-h-[180px] font-mono text-xs"
      />
    </div>
  );
}

function ParamSelect({ label, value, onValueChange, children }: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        className="h-9 w-full appearance-none rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-ring"
      >
        {children}
      </select>
    </div>
  );
}

function ParamField({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: any;
  onChange: (v: any) => void;
  type?: string;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <Input
        id={id}
        type={type}
        value={value ?? ""}
        onChange={(e) =>
          onChange(type === "number" ? Number(e.target.value) : e.target.value)
        }
        placeholder={placeholder}
        className="h-9 text-sm"
      />
    </div>
  );
}

function PingParamsForm({
  params,
  setParams,
  step,
}: {
  params: any;
  setParams: (p: any) => void;
  step: 1 | 2;
}) {
  const set = (k: string, v: any) =>
    setParams((prev: any) => ({ ...prev, [k]: v }));

  if (step === 2) {
    return (
      <div className="space-y-4">
        <div className="text-sm font-medium border-b pb-2">
          丢包率告警阈值 (%)
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <ParamField
            label="阈值 A (警告)"
            value={params.thresholdLossA}
            onChange={(v) => set("thresholdLossA", v)}
            type="number"
          />
          <ParamField
            label="阈值 B (错误)"
            value={params.thresholdLossB}
            onChange={(v) => set("thresholdLossB", v)}
            type="number"
          />
          <ParamField
            label="阈值 C (严重)"
            value={params.thresholdLossC}
            onChange={(v) => set("thresholdLossC", v)}
            type="number"
          />
        </div>
        <div className="text-sm font-medium border-b pb-2 pt-2">
          RTT 延迟告警阈值 (ms)
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <ParamField
            label="阈值 A (警告)"
            value={params.thresholdRttA}
            onChange={(v) => set("thresholdRttA", v)}
            type="number"
          />
          <ParamField
            label="阈值 B (错误)"
            value={params.thresholdRttB}
            onChange={(v) => set("thresholdRttB", v)}
            type="number"
          />
          <ParamField
            label="阈值 C (严重)"
            value={params.thresholdRttC}
            onChange={(v) => set("thresholdRttC", v)}
            type="number"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <ParamField
          label="目标地址 (URL/IP/域名)"
          value={params.url}
          onChange={(v) => set("url", v)}
          placeholder="例如: 8.8.8.8 或 2400:3200::1"
        />
      </div>
      <div>
        <ParamSelect
          label="协议"
          value={params.protocol ?? "ICMP"}
          onValueChange={(value) => {
            set("protocol", value);
            if (value === "ICMP") set("port", undefined);
            else if (!params.port) set("port", 80);
          }}
        >
          <option value="ICMP">ICMP</option>
          <option value="TCP">TCP</option>
          <option value="UDP">UDP</option>
        </ParamSelect>
      </div>
      {(params.protocol === "TCP" || params.protocol === "UDP") && (
        <ParamField
          label="目标端口"
          value={params.port}
          onChange={(v) => set("port", v)}
          type="number"
        />
      )}
      <ParamField
        label="包大小 (bytes)"
        value={params.sizeBytes}
        onChange={(v) => set("sizeBytes", v)}
        type="number"
      />
      <ParamField
        label="超时时间 (秒)"
        value={params.timeout}
        onChange={(v) => set("timeout", v)}
        type="number"
      />
    </div>
  );
}

function HttpParamsForm({
  params,
  setParams,
  step,
}: {
  params: any;
  setParams: (p: any) => void;
  step: 1 | 2;
}) {
  const set = (k: string, v: any) =>
    setParams((prev: any) => ({ ...prev, [k]: v }));

  const headersText =
    typeof params.headers === "string"
      ? params.headers
      : params.headers && typeof params.headers === "object"
        ? JSON.stringify(params.headers, null, 2)
        : "";

  const successCondition = params.successCondition ?? "none";

  if (step === 2) {
    return (
      <div className="space-y-4">
        <div className="text-sm font-medium border-b pb-2">
          延迟告警阈值 (ms)
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <ParamField
            label="阈值 A (警告)"
            value={params.thresholdLatA}
            onChange={(v) => set("thresholdLatA", v)}
            type="number"
          />
          <ParamField
            label="阈值 B (错误)"
            value={params.thresholdLatB}
            onChange={(v) => set("thresholdLatB", v)}
            type="number"
          />
          <ParamField
            label="阈值 C (严重)"
            value={params.thresholdLatC}
            onChange={(v) => set("thresholdLatC", v)}
            type="number"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <ParamField
          label="检查 URL"
          value={params.url}
          onChange={(v) => set("url", v)}
          placeholder="https://example.com"
        />
      </div>
      <div>
        <ParamSelect
          label="请求方法"
          value={params.method ?? "GET"}
          onValueChange={(value) => set("method", value)}
        >
          {["GET", "POST", "PUT", "DELETE", "HEAD"].map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </ParamSelect>
      </div>
      <div className="flex flex-col justify-end pb-1">
        <div className="flex items-center gap-2">
          <Switch
            id="sslVerify"
            checked={params.sslVerify}
            onCheckedChange={(v) => set("sslVerify", !!v)}
          />
          <Label htmlFor="sslVerify" className="text-xs font-normal">
            强制 SSL 验证
          </Label>
        </div>
      </div>
      <ParamField
        label="超时时间 (秒)"
        value={params.timeout}
        onChange={(v) => set("timeout", v)}
        type="number"
      />
      <div className="sm:col-span-2 space-y-1">
        <Label className="text-xs text-muted-foreground">
          请求头 (JSON，可选)
        </Label>
        <Textarea
          value={headersText}
          onChange={(e) => set("headers", e.target.value)}
          placeholder='{"Authorization":"Bearer token","X-Env":"prod"}'
          className="min-h-[90px] text-xs font-mono"
        />
      </div>
      <div className="sm:col-span-2">
        <ParamSelect
          label="成功判定规则"
          value={successCondition}
          onValueChange={(value) => set("successCondition", value)}
        >
          <option value="none">默认（无网络错误即成功）</option>
          <option value="statusRange">状态码范围匹配</option>
          <option value="statusCode">状态码精确匹配</option>
          <option value="statusClass">状态码分类匹配（2xx/3xx...）</option>
          <option value="bodyContains">响应体包含匹配</option>
          <option value="bodyExact">响应体完全匹配</option>
          <option value="bodyRegex">响应体正则匹配</option>
        </ParamSelect>
      </div>
      {successCondition === "statusRange" && (
        <>
          <ParamField
            label="状态码最小值"
            value={params.expectedStatusMin}
            onChange={(v) => set("expectedStatusMin", v)}
            type="number"
          />
          <ParamField
            label="状态码最大值"
            value={params.expectedStatusMax}
            onChange={(v) => set("expectedStatusMax", v)}
            type="number"
          />
        </>
      )}
      {successCondition === "statusCode" && (
        <div className="sm:col-span-2">
          <ParamField
            label="期望状态码"
            value={params.expectedStatusCode}
            onChange={(v) => set("expectedStatusCode", v)}
            type="number"
          />
        </div>
      )}
      {successCondition === "statusClass" && (
        <div className="sm:col-span-2">
          <ParamSelect
            label="状态码分类"
            value={params.expectedStatusClass ?? "2xx"}
            onValueChange={(value) => set("expectedStatusClass", value)}
          >
            <option value="2xx">2xx</option>
            <option value="3xx">3xx</option>
            <option value="4xx">4xx</option>
            <option value="5xx">5xx</option>
          </ParamSelect>
        </div>
      )}
      {(successCondition === "bodyContains" ||
        successCondition === "bodyExact" ||
        successCondition === "bodyRegex") && (
        <div className="sm:col-span-2">
          <ParamField
            label="期望响应体匹配值"
            value={params.expectedBody}
            onChange={(v) => set("expectedBody", v)}
            placeholder={
              successCondition === "bodyRegex"
                ? "例如: \"status\"\\s*:\\s*\"ok\""
                : "例如: success"
            }
          />
        </div>
      )}
    </div>
  );
}

function DnsParamsForm({
  params,
  setParams,
  step,
}: {
  params: any;
  setParams: (p: any) => void;
  step: 1 | 2;
}) {
  const set = (k: string, v: any) =>
    setParams((prev: any) => ({ ...prev, [k]: v }));

  if (step === 2) {
    return (
      <div className="p-4 bg-muted/30 border rounded-md text-sm text-muted-foreground text-center">
        DNS 拨测任务通过比对解析结果与期望 IP
        是否匹配来判断失败，无需设置延迟/百分比数值阈值。
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <ParamField
          label="被解析域名"
          value={params.domainName}
          onChange={(v) => set("domainName", v)}
          placeholder="example.com"
        />
      </div>
      <div className="sm:col-span-2">
        <ParamField
          label="DNS 服务器 (逗号分隔)"
          value={
            Array.isArray(params.dnsServers)
              ? params.dnsServers.join(",")
              : params.dnsServers
          }
          onChange={(v: string) =>
            set(
              "dnsServers",
              v
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            )
          }
          placeholder="8.8.8.8,2001:4860:4860::8888"
        />
      </div>
      <div className="sm:col-span-2">
        <ParamField
          label="期望返回的 IP (逗号分隔)"
          value={
            Array.isArray(params.expectedIps)
              ? params.expectedIps.join(",")
              : params.expectedIps
          }
          onChange={(v: string) =>
            set(
              "expectedIps",
              v
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            )
          }
          placeholder="1.2.3.4,2400:3200::1 (选填)"
        />
      </div>
      <div>
        <ParamSelect
          label="查询协议"
          value={params.protocol ?? "UDP"}
          onValueChange={(value) => set("protocol", value)}
        >
          <option value="UDP">UDP</option>
          <option value="TCP">TCP</option>
        </ParamSelect>
      </div>
      <ParamField
        label="超时时间 (秒)"
        value={params.timeout}
        onChange={(v) => set("timeout", v)}
        type="number"
      />
    </div>
  );
}

function WebSpeedTestParamsForm({
	params,
	setParams,
	step,
}: {
  params: any;
  setParams: (p: any) => void;
  step: 1 | 2;
}) {
  const set = (k: string, v: any) =>
    setParams((prev: any) => ({ ...prev, [k]: v }));

  if (step === 2) {
    return (
      <div className="space-y-4">
        <div className="text-sm font-medium border-b pb-2">
          网页加载渲染时长告警阈值 (ms)
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <ParamField
            label="阈值 A (警告)"
            value={params.thresholdDurA}
            onChange={(v) => set("thresholdDurA", v)}
            type="number"
          />
          <ParamField
            label="阈值 B (错误)"
            value={params.thresholdDurB}
            onChange={(v) => set("thresholdDurB", v)}
            type="number"
          />
          <ParamField
            label="阈值 C (严重)"
            value={params.thresholdDurC}
            onChange={(v) => set("thresholdDurC", v)}
            type="number"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <ParamField
          label="监控网页 URL"
          value={params.url}
          onChange={(v) => set("url", v)}
          placeholder="https://example.com"
        />
      </div>
      <div>
        <ParamSelect
          label="浏览器类型"
          value={params.browserType ?? "chrome"}
          onValueChange={(value) => set("browserType", value)}
        >
          <option value="chrome">chrome</option>
          <option value="firefox">firefox</option>
          <option value="safari">safari</option>
        </ParamSelect>
      </div>
      <div className="flex flex-col justify-end pb-1">
        <div className="flex items-center gap-2">
          <Switch
            id="wsSslVerify"
            checked={params.sslVerify}
            onCheckedChange={(v) => set("sslVerify", !!v)}
          />
          <Label htmlFor="wsSslVerify" className="text-xs font-normal">
            强制 SSL 验证
          </Label>
        </div>
      </div>
      <ParamField
        label="超时打断时间 (秒)"
        value={params.timeout}
        onChange={(v) => set("timeout", v)}
        type="number"
      />
    </div>
  );
}

function FileDownloadParamsForm({
	params,
	setParams,
}: {
	params: any;
	setParams: (p: any) => void;
}) {
	const set = (k: string, v: any) =>
		setParams((prev: any) => ({ ...prev, [k]: v }));
	return (
		<div className="grid gap-4 sm:grid-cols-2">
			<div className="sm:col-span-2">
				<ParamField
					label="下载文件 URL"
					value={params.url}
					onChange={(v) => set("url", v)}
					placeholder="https://example.com/file.zip"
				/>
			</div>
			<div className="flex flex-col justify-end pb-1">
				<div className="flex items-center gap-2">
					<Switch
						id="fdSslVerify"
						checked={params.sslVerify}
						onCheckedChange={(v) => set("sslVerify", !!v)}
					/>
					<Label htmlFor="fdSslVerify" className="text-xs font-normal">
						强制 SSL 验证
					</Label>
				</div>
			</div>
			<ParamField
				label="超时打断时间 (秒)"
				value={params.timeout}
				onChange={(v) => set("timeout", v)}
				type="number"
			/>
		</div>
	);
}

function CertParamsForm({
	params,
	setParams,
}: {
	params: any;
	setParams: (p: any) => void;
}) {
	const set = (k: string, v: any) =>
		setParams((prev: any) => ({ ...prev, [k]: v }));
	return (
		<div className="grid gap-4 sm:grid-cols-2">
			<div className="sm:col-span-2">
				<ParamField
					label="证书探测 URL"
					value={params.url}
					onChange={(v) => set("url", v)}
					placeholder="https://example.com"
				/>
			</div>
			<div className="flex flex-col justify-end pb-1">
				<div className="flex items-center gap-2">
					<Switch
						id="certSslVerify"
						checked={params.sslVerify}
						onCheckedChange={(v) => set("sslVerify", !!v)}
					/>
					<Label htmlFor="certSslVerify" className="text-xs font-normal">
						强制 SSL 验证
					</Label>
				</div>
			</div>
			<ParamField
				label="超时打断时间 (秒)"
				value={params.timeout}
				onChange={(v) => set("timeout", v)}
				type="number"
			/>
		</div>
	);
}

function SqlParamsForm({
  params,
  setParams,
  step,
}: {
  params: any;
  setParams: (p: any) => void;
  step: 1 | 2;
}) {
  const set = (k: string, v: any) =>
    setParams((prev: any) => ({ ...prev, [k]: v }));
  const passwordField = "passwordRef" in params ? "passwordRef" : "password_ref" in params ? "password_ref" : "password";

  if (step === 2) {
    return (
      <div className="space-y-4">
        <div className="text-sm font-medium border-b pb-2">
          SQL建立连接耗时阈值 (ms)
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <ParamField
            label="阈值 A (警告)"
            value={params.thresholdConnectionTimeA}
            onChange={(v) => set("thresholdConnectionTimeA", v)}
            type="number"
          />
          <ParamField
            label="阈值 B (错误)"
            value={params.thresholdConnectionTimeB}
            onChange={(v) => set("thresholdConnectionTimeB", v)}
            type="number"
          />
          <ParamField
            label="阈值 C (严重)"
            value={params.thresholdConnectionTimeC}
            onChange={(v) => set("thresholdConnectionTimeC", v)}
            type="number"
          />
        </div>
        <div className="text-sm font-medium border-b pb-2 pt-2">
          SQL查询/鉴权执行耗时阈值 (ms)
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <ParamField
            label="阈值 A (警告)"
            value={params.thresholdQueryTimeA}
            onChange={(v) => set("thresholdQueryTimeA", v)}
            type="number"
          />
          <ParamField
            label="阈值 B (错误)"
            value={params.thresholdQueryTimeB}
            onChange={(v) => set("thresholdQueryTimeB", v)}
            type="number"
          />
          <ParamField
            label="阈值 C (严重)"
            value={params.thresholdQueryTimeC}
            onChange={(v) => set("thresholdQueryTimeC", v)}
            type="number"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <ParamSelect
          label="数据库类型"
          value={params.databaseType ?? "MySQL"}
          onValueChange={(value) => {
            set("databaseType", value);
            const defaultPorts: Record<string, number> = {
              MySQL: 3306,
              PostgreSQL: 5432,
              ClickHouse: params.tls === false ? 9000 : 9440,
            };
            if (!params.port || [3306, 5432, 9000, 9440].includes(params.port)) {
              set("port", defaultPorts[value] || 3306);
            }
          }}
        >
          <option value="MySQL">MySQL</option>
          <option value="PostgreSQL">PostgreSQL</option>
          <option value="ClickHouse">ClickHouse</option>
        </ParamSelect>
      </div>
      <ParamField
        label="主机名 (IP/Domain)"
        value={params.host}
        onChange={(v) => set("host", v)}
        placeholder="127.0.0.1 或 2400:3200::1"
      />
      <ParamField
        label="连接端口"
        value={params.port}
        onChange={(v) => set("port", v)}
        type="number"
      />
      <div className="flex items-center gap-2">
        <Switch id="sqlTls" checked={params.tls !== false} onCheckedChange={enabled => {
          set("tls", enabled);
          if (params.databaseType === "ClickHouse" && [9000, 9440].includes(params.port)) {
            set("port", enabled ? 9440 : 9000);
          }
        }} />
        <Label htmlFor="sqlTls">使用 TLS 并验证服务器证书</Label>
      </div>
      <ParamField
        label="数据库 Database 名称"
        value={params.database}
        onChange={(v) => set("database", v)}
      />
      <ParamField
        label="认证账号"
        value={params.user}
        onChange={(v) => set("user", v)}
      />
      <ParamField
        label={passwordField === "password" ? "认证密码" : "密码引用"}
        type={passwordField === "password" ? "password" : "text"}
        value={params[passwordField]}
        onChange={(v) => set(passwordField, v)}
      />
      <ParamField
        label="连接放弃超时 (ms)"
        value={params.connectionTimeoutMs}
        onChange={(v) => set("connectionTimeoutMs", v)}
        type="number"
      />
      <div className="sm:col-span-2">
        <ParamField
          label="测试 SELECT 查询（可选，留空仅检查连接）"
          value={params.query}
          onChange={(v) => set("query", v)}
          placeholder="SELECT 1"
        />
      </div>
    </div>
  );
}

function MtrParamsForm({
  params,
  setParams,
  step,
}: {
  params: any;
  setParams: (p: any) => void;
  step: 1 | 2;
}) {
  const set = (k: string, v: any) =>
    setParams((prev: any) => ({ ...prev, [k]: v }));

  if (step === 2) {
    return (
      <div className="p-4 bg-muted/30 border rounded-md text-sm text-muted-foreground text-center">
        MTR
        路由追踪任务通过检测网络骨干路径和连通性来判断失败，无需设置延迟级别的
        SLA 阈值。
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <ParamField
          label="追踪目标 IP/域名"
          value={params.target}
          onChange={(v) => set("target", v)}
          placeholder="例如: 8.8.8.8 或 2400:3200::1"
        />
      </div>
      <ParamField
        label="限制最大跳数"
        value={params.maxHops}
        onChange={(v) => set("maxHops", v)}
        type="number"
      />
      <ParamField
        label="每跳探测超时 (秒)"
        value={params.timeout}
        onChange={(v) => set("timeout", v)}
        type="number"
      />
      <ParamField
        label="每级路由发包数"
        value={params.packetCount}
        onChange={(v) => set("packetCount", v)}
        type="number"
      />
    </div>
  );
}

export function TaskParamsForm({
  taskType,
  params,
  setParams,
  step = 1,
}: {
  taskType: string;
  params: any;
  setParams: (p: any) => void;
  step?: 1 | 2;
}) {
  if (step === 2 && (taskType === "filedownload" || taskType === "cert")) {
    return <p className="rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground">
      {taskType === "cert" ? "证书探测" : "文件下载"}任务的阈值可在告警策略中配置。
    </p>;
  }
  if (isPluginTaskType(taskType)) {
    return <PluginParamsForm params={params} setParams={setParams} step={step} />;
  }

  switch (taskType) {
    case "ping":
      return (
        <PingParamsForm params={params} setParams={setParams} step={step} />
      );
    case "http":
      return (
        <HttpParamsForm params={params} setParams={setParams} step={step} />
      );
    case "websocket":
      return <WebSocketParamsForm params={params} setParams={setParams} step={step} />;
    case "dns":
      return (
        <DnsParamsForm params={params} setParams={setParams} step={step} />
      );
    case "filedownload":
      return (
        <FileDownloadParamsForm params={params} setParams={setParams} />
      );
    case "webspeedtest":
      return (
        <WebSpeedTestParamsForm params={params} setParams={setParams} step={step} />
      );
    case "cert":
      return (
        <CertParamsForm params={params} setParams={setParams} />
      );
    case "sql":
      return (
        <SqlParamsForm params={params} setParams={setParams} step={step} />
      );
    case "mtr":
      return (
        <MtrParamsForm params={params} setParams={setParams} step={step} />
      );
    default:
      return null;
  }
}
