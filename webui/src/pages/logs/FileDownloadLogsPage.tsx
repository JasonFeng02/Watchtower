import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { buildErrorColumns, buildIpLocationColumns, LogsPage, renderMonoText, renderStatus } from "./shared";
import { formatByteRate } from "@/lib/rate";

export function FileDownloadLogsPage() {
  const { t } = useTranslation();
  return (
    <LogsPage
      title={t("nav.logsFileDownload") || "FileDownload 日志"}
      endpoint="/stats/filedownload"
      taskTypes={["filedownload"]}
      customFilters={[
        {
          key: "responseCode",
          label: "HTTP状态码",
          type: "text",
          options: [
            { value: "200-299", label: "2xx (200-299)" },
            { value: "300-399", label: "3xx (300-399)" },
            { value: "400-499", label: "4xx (400-499)" },
            { value: "500-599", label: "5xx (500-599)" },
          ],
          allowCustom: true,
          customPlaceholder: "输入精确状态码，如 204",
        },
        {
          key: "ipAddrType",
          label: "IP类型",
          type: "text",
          options: [
            { value: "IPv4", label: "IPv4" },
            { value: "IPv6", label: "IPv6" },
          ],
        },
        { key: "lastByteTime", label: "下载完成耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "firstByteTime", label: "首字节耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "responseTime", label: "总耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "dnsTime", label: "DNS耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "connectTime", label: "TCP耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "sslTime", label: "TLS耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "downloadTime", label: "下载阶段耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
      ]}
      columns={[
        {
          key: "timestamp",
          label: "时间",
          render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm:ss"),
        },
        { key: "__taskName", label: "任务名称", render: (v: string) => v || "-" },
        { key: "__probeName", label: "探针", render: (v: string) => v || "-" },
        { key: "__targetAddress", label: "目标地址" },
        { key: "targetIp", label: t("alert.fields.targetIp"), widthClass: "min-w-[160px]", render: renderMonoText },
        ...buildIpLocationColumns(t),
        {
          key: "resultCode",
          label: "状态",
          render: renderStatus,
        },
        ...buildErrorColumns(),
        {
          key: "firstByteTime",
          label: "首字节耗时 (ms)",
          render: (v: number) => <span className="font-mono text-xs text-muted-foreground">{v?.toFixed(3)}</span>,
        },
        {
          key: "lastByteTime",
          label: "下载完成耗时 (ms)",
          render: (v: number) => <span className="text-orange-600 font-mono text-xs">{v?.toFixed(3)} ms</span>,
        },
        {
          key: "downloadSize",
          label: "下载字节数 (Byte)",
          render: (v: number) => <span className="font-mono text-xs">{Number.isFinite(v) ? v : "-"}</span>,
        },
        {
          key: "downloadSpeed",
          label: "下载速度 (KB/s|MB/s)",
          render: (v: number) => <span className="font-mono text-xs">{formatByteRate(v)}</span>,
        },
        { key: "ipAddrType", label: "IP类型", render: (v: string) => v || "-" },
      ]}
    />
  );
}
