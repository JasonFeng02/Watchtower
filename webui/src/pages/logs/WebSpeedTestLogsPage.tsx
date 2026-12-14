import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import {
  buildErrorColumns,
  buildIpLocationColumns,
  LogsPage,
  type LogColumn,
  renderInt,
  renderLongText,
  renderMetric,
  renderMonoText,
  renderFloat,
  renderRate,
  renderStatus,
} from "./shared";

export function WebSpeedTestLogsPage() {
  const { t } = useTranslation();
  const columns: LogColumn[] = [
    {
      key: "timestamp",
      label: "时间",
      widthClass: "min-w-[160px]",
      render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm:ss"),
    },
    { key: "__taskName", label: "任务名称", widthClass: "min-w-[180px]", render: (v: string) => v || "-" },
    { key: "__probeName", label: "探针", widthClass: "min-w-[150px]", render: (v: string) => v || "-" },
    { key: "__targetAddress", label: "目标地址", widthClass: "min-w-[200px]", render: renderLongText },
    { key: "targetIp", label: t("alert.fields.targetIp"), widthClass: "min-w-[160px]", render: renderMonoText },
    ...buildIpLocationColumns(t),
    { key: "resultCode", label: "状态", widthClass: "min-w-[96px]", render: renderStatus },
    ...buildErrorColumns(true),

    { key: "taskId", label: "taskId", render: renderInt },
    { key: "probeId", label: "probeId", render: renderInt },
    { key: "dispatchId", label: "dispatchId", render: (v: any) => (Number(v) ? renderInt(v) : "-") },
    { key: "url", label: "url", widthClass: "min-w-[220px]", render: renderLongText },
    { key: "browserType", label: "browserType", render: renderMonoText },

    { key: "dnsTime", label: "dnsTime(ms)", render: (v: any) => renderMetric(v) },
    { key: "connectTime", label: "connectTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "sslTime", label: "sslTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "responseTime", label: "responseTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "firstByteTime", label: "firstByteTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "downloadTime", label: "downloadTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "downloadSize", label: "downloadSize(Byte)", render: renderInt },
    { key: "downloadSpeed", label: "downloadSpeed(KB/s|MB/s)", render: (v: any) => renderRate(v) },
    { key: "lastByteTime", label: "lastByteTime(ms)", render: (v: any) => renderMetric(v) },

    { key: "pingRtt", label: "pingRtt(ms)", render: (v: any) => renderFloat(v) },
    { key: "mtu", label: "mtu", render: renderInt },
    { key: "firstPaintTime", label: "firstPaintTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "firstScreenTime", label: "firstScreenTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "domReadyTime", label: "domReadyTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "domCompleteTime", label: "domCompleteTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "onLoadTime", label: "onLoadTime(ms)", render: (v: any) => renderFloat(v) },

    { key: "baseDnsTime", label: "baseDnsTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "baseConnectTime", label: "baseConnectTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "baseSSLTime", label: "baseSSLTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "baseRequestTime", label: "baseRequestTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "baseWaitTime", label: "baseWaitTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "baseDownloadTime", label: "baseDownloadTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "baseBytesDownload", label: "baseBytesDownload(Byte)", render: renderInt },
    { key: "baseDownloadSpeed", label: "baseDownloadSpeed(KB/s|MB/s)", render: (v: any) => renderRate(v) },
    { key: "downSpeed", label: "downSpeed(KB/s|MB/s)", render: (v: any) => renderRate(v) },
    { key: "renderSpeed", label: "renderSpeed(KB/s|MB/s)", render: (v: any) => renderRate(v) },

    { key: "roundTrips", label: "roundTrips", render: renderInt },
    { key: "dnsLookUps", label: "dnsLookUps", render: renderInt },
    { key: "tcpConnects", label: "tcpConnects", render: renderInt },
    { key: "bytesDownload", label: "bytesDownload(Byte)", render: renderInt },
    { key: "resourceNum", label: "resourceNum", render: renderInt },
    { key: "resourceRightNum", label: "resourceRightNum", render: renderInt },
    { key: "resourceErrorNum", label: "resourceErrorNum", render: renderInt },
    { key: "resourceTimeoutNum", label: "resourceTimeoutNum", render: renderInt },
    { key: "resourceDnsNum", label: "resourceDnsNum", render: renderInt },
    { key: "resourceConnectNum", label: "resourceConnectNum", render: renderInt },
    { key: "resourceSslNum", label: "resourceSslNum", render: renderInt },
    { key: "resourceRequestNum", label: "resourceRequestNum", render: renderInt },
    { key: "resourceRedirectNum", label: "resourceRedirectNum", render: renderInt },

    { key: "resourceAvgDnsTime", label: "resourceAvgDnsTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "resourceAvgConnectTime", label: "resourceAvgConnectTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "resourceAvgSslTime", label: "resourceAvgSslTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "resourceAvgRequestTime", label: "resourceAvgRequestTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "resourceAvgRedirectTime", label: "resourceAvgRedirectTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "resourceAvgWaitTime", label: "resourceAvgWaitTime(ms)", render: (v: any) => renderFloat(v) },
    { key: "resourceAvgDownloadTime", label: "resourceAvgDownloadTime(ms)", render: (v: any) => renderFloat(v) },
  ];

  return (
    <LogsPage
      title={t("nav.logsWebSpeedTest") || "WebSpeedTest 日志"}
      endpoint="/stats/webspeedtest"
      taskTypes={["webspeedtest"]}
      customFilters={[
        {
          key: "browserType",
          label: "浏览器类型",
          type: "text",
          options: [
            { value: "chrome", label: "Chrome" },
            { value: "chromium", label: "Chromium" },
            { value: "firefox", label: "Firefox" },
            { value: "edge", label: "Edge" },
            { value: "safari", label: "Safari" },
          ],
        },
        { key: "lastByteTime", label: "加载耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "responseTime", label: "响应耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "dnsTime", label: "DNS耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "connectTime", label: "TCP耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "sslTime", label: "TLS耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "firstByteTime", label: "首字节耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "downloadTime", label: "下载耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
      ]}
      columns={columns}
    />
  );
}
