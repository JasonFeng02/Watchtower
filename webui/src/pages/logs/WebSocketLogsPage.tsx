import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { buildErrorColumns, buildIpLocationColumns, LogsPage, renderLongText, renderMonoText, renderStatus } from "./shared";

const MODE_LABELS: Record<string, string> = {
  handshake: "握手",
  ping: "Ping/Pong",
  message: "业务消息",
};

const timingFields = [
  ["responseTime", "总耗时"],
  ["dnsTime", "DNS耗时"],
  ["connectTime", "TCP耗时"],
  ["sslTime", "TLS耗时"],
  ["handshakeTime", "握手耗时"],
  ["pingTime", "Ping/Pong耗时"],
  ["messageTime", "业务消息耗时"],
] as const;

export function WebSocketLogsPage() {
  const { t } = useTranslation();
  return (
    <LogsPage
      title={t("nav.logsWebsocket")}
      endpoint="/stats/websocket"
      taskTypes={["websocket"]}
      customFilters={[
        {
          key: "mode", label: "检测模式", type: "text",
          options: Object.entries(MODE_LABELS).map(([value, label]) => ({ value, label })),
        },
        { key: "responseCode", label: "握手 HTTP 状态码", type: "number", placeholder: "例如 101" },
        ...timingFields.map(([key, label]) => ({ key, label: `${label}阈值 (ms)`, placeholder: "大于此值", type: "number" as const })),
      ]}
      columns={[
        { key: "timestamp", label: "时间", render: (value: string) => dayjs(value).format("YYYY-MM-DD HH:mm:ss") },
        { key: "__taskName", label: "任务名称", render: (value: string) => value || "-" },
        { key: "__probeName", label: "探针", render: (value: string) => value || "-" },
        { key: "__targetAddress", label: "目标地址", widthClass: "min-w-[260px]", render: renderLongText },
        { key: "targetIp", label: t("alert.fields.targetIp"), widthClass: "min-w-[160px]", render: renderMonoText },
        ...buildIpLocationColumns(t),
        { key: "mode", label: "检测模式", render: (value: string) => MODE_LABELS[value] || value || "-" },
        { key: "resultCode", label: "状态", render: renderStatus },
        ...buildErrorColumns(),
        { key: "responseCode", label: "握手 HTTP 状态码", render: (value: number) => value || "-" },
        ...timingFields.map(([key, label]) => ({
          key, label: `${label} (ms)`,
          render: (value: number) => <span className="font-mono text-xs">{Number.isFinite(value) ? value.toFixed(2) : "-"}</span>,
        })),
        { key: "responseSize", label: "响应字节数", render: (value: number) => Number.isFinite(value) ? value : "-" },
        { key: "subprotocol", label: "协商子协议", render: renderMonoText },
        { key: "responseMessage", label: "响应消息（预览）", widthClass: "min-w-[240px]", render: renderLongText },
      ]}
    />
  );
}
