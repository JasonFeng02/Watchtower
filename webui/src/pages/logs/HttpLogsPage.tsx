import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { buildErrorColumns, buildIpLocationColumns, LogsPage, renderLongText, renderMonoText, renderStatus } from "./shared";

export function HttpLogsPage() {
  const { t } = useTranslation();
  return (
    <LogsPage
      title={t("nav.logsHttp") || "HTTP(S) 日志查询"}
      endpoint="/stats/http"
      taskTypes={["http"]}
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
          key: "requestMethod",
          label: "请求方法",
          type: "text",
          options: [
            { value: "GET", label: "GET" },
            { value: "POST", label: "POST" },
            { value: "PUT", label: "PUT" },
            { value: "PATCH", label: "PATCH" },
            { value: "DELETE", label: "DELETE" },
            { value: "HEAD", label: "HEAD" },
            { value: "OPTIONS", label: "OPTIONS" },
          ],
        },
        {
          key: "httpVersion",
          label: "HTTP版本",
          type: "text",
          options: [
            { value: "HTTP/1.0", label: "HTTP/1.0" },
            { value: "HTTP/1.1", label: "HTTP/1.1" },
            { value: "HTTP/2", label: "HTTP/2" },
            { value: "HTTP/3", label: "HTTP/3" },
          ],
        },
        { key: "responseTime", label: "总耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "dnsTime", label: "DNS耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "connectTime", label: "TCP耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "sslTime", label: "TLS耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "requestTime", label: "请求耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "waitTime", label: "首包耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "downloadTime", label: "下载耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
      ]}
      columns={[
        {
          key: "timestamp",
          label: "时间",
          render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm:ss"),
        },
        { key: "__taskName", label: "任务名称", render: (v: string) => v || "-" },
        { key: "__probeName", label: "探针", render: (v: string) => v || "-" },
        {
          key: "__targetAddress",
          label: "目标地址",
          widthClass: "min-w-[260px]",
          render: renderLongText,
        },
        {
          key: "targetIp",
          label: t("alert.fields.targetIp"),
          widthClass: "min-w-[160px]",
          render: renderMonoText,
        },
        ...buildIpLocationColumns(t),
        {
          key: "resultCode",
          label: "状态",
          render: renderStatus,
        },
        ...buildErrorColumns(),
        { key: "responseCode", label: "HTTP状态码", render: (v: number) => <span className="font-mono text-xs">{v}</span> },
        { key: "httpVersion", label: "HTTP版本", render: (v: string) => <span className="font-mono text-xs text-muted-foreground">{v || "-"}</span> },
        { key: "requestMethod", label: "请求方法", render: (v: string) => <span className="font-mono text-xs text-muted-foreground">{v || "-"}</span> },
        {
          key: "responseTime",
          label: "总耗时 (ms)",
          render: (v: number) => <span className="text-orange-600 font-mono text-xs">{v?.toFixed(2)} ms</span>,
        },
        {
          key: "dnsTime",
          label: "DNS耗时",
          render: (v: number) => <span className="font-mono text-xs text-muted-foreground">{v?.toFixed(2)}</span>,
        },
        {
          key: "connectTime",
          label: "TCP耗时",
          render: (v: number) => <span className="font-mono text-xs text-muted-foreground">{v?.toFixed(2)}</span>,
        },
        {
          key: "sslTime",
          label: "TLS耗时",
          render: (v: number) => <span className="font-mono text-xs text-muted-foreground">{v?.toFixed(2)}</span>,
        },
        {
          key: "requestTime",
          label: "请求耗时",
          render: (v: number) => <span className="font-mono text-xs text-muted-foreground">{v?.toFixed(2)}</span>,
        },
        {
          key: "waitTime",
          label: "首包耗时",
          render: (v: number) => <span className="font-mono text-xs text-muted-foreground">{v?.toFixed(2)}</span>,
        },
        {
          key: "downloadTime",
          label: "下载耗时",
          render: (v: number) => <span className="font-mono text-xs text-muted-foreground">{v?.toFixed(2)}</span>,
        },
      ]}
    />
  );
}
