import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { buildErrorColumns, buildIpLocationColumns, LogsPage, renderLongText, renderStatus } from "./shared";

export function PingLogsPage() {
  const { t } = useTranslation();
  return (
    <LogsPage
      title={t("nav.logsPing") || "Ping 日志查询"}
      endpoint="/stats/raw/ping"
      taskTypes={["ping"]}
      customFilters={[
        {
          key: "protocol",
          label: "协议",
          type: "text",
          options: [
            { value: "ICMP", label: "ICMP" },
            { value: "TCP", label: "TCP" },
            { value: "UDP", label: "UDP" },
          ],
        },
        { key: "port", label: "端口", placeholder: "仅 TCP/UDP 生效", type: "number" },
        { key: "icmpTime", label: "平均RTT阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "rttMin", label: "最小RTT阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "rttMax", label: "最大RTT阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "icmpLossRate", label: "丢包率阈值 (%)", placeholder: "大于此值", type: "number" },
      ]}
      columns={[
        {
          key: "timestamp",
          label: t("common.createdAt") || "时间",
          render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm:ss"),
        },
        { key: "__taskName", label: "任务名称", render: (v: string) => v || "-" },
        { key: "__probeName", label: "探针", render: (v: string) => v || "-" },
        {
          key: "__targetAddress",
          label: "目标地址",
          widthClass: "min-w-[220px]",
          render: renderLongText,
        },
        ...buildIpLocationColumns(t),
        {
          key: "resultCode",
          label: "状态",
          render: renderStatus,
        },
        ...buildErrorColumns(),
        { key: "protocol", label: "协议", render: (v: string) => v || "ICMP" },
        {
          key: "icmpTime",
          label: "平均RTT (ms)",
          render: (v: number) => <span className="text-orange-600 font-mono text-xs">{v?.toFixed(2)} ms</span>,
        },
        { key: "rttMin", label: "最小RTT (ms)", render: (v: number) => <span className="font-mono text-xs text-muted-foreground">{v?.toFixed(2)}</span> },
        { key: "rttMax", label: "最大RTT (ms)", render: (v: number) => <span className="font-mono text-xs text-muted-foreground">{v?.toFixed(2)}</span> },
        { key: "icmpBagCount", label: "发包数", render: (v: number) => <span className="font-mono text-xs">{v}</span> },
        { key: "icmpBagLossCount", label: "丢包数", render: (v: number) => <span className="font-mono text-xs">{v}</span> },
        { key: "icmpLossRate", label: "丢包率 (%)", render: (v: number) => v > 0 ? <span className="text-destructive font-mono text-xs">{v}%</span> : "-" },
      ]}
    />
  );
}
