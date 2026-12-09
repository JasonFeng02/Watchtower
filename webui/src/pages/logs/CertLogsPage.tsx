import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { buildErrorColumns, buildIpLocationColumns, LogsPage, renderMonoText, renderStatus } from "./shared";

export function CertLogsPage() {
  const { t } = useTranslation();
  return (
    <LogsPage
      title={t("nav.logsCert") || "证书探测日志"}
      endpoint="/stats/cert"
      taskTypes={["cert"]}
      customFilters={[
        { key: "sslTime", label: "TLS耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "certValid", label: "证书有效", placeholder: "全部/是/否", type: "boolean" },
        { key: "certExpiryDayMax", label: "证书剩余天数≤", placeholder: "小于等于此值", type: "number" },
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
          key: "sslTime",
          label: "TLS耗时 (ms)",
          render: (v: number) => <span className="text-orange-600 font-mono text-xs">{v?.toFixed(2)} ms</span>,
        },
        {
          key: "certExpiryDay",
          label: "证书剩余天数",
          render: (v: number) => <span className="font-mono text-xs">{Number.isFinite(v) ? v : "-"}</span>,
        },
        { key: "certIssuer", label: "证书颁发者", render: (v: string) => v || "-" },
        { key: "certSubject", label: "证书主题", render: (v: string) => v || "-" },
        {
          key: "certValid",
          label: "证书有效",
          render: (v: boolean) =>
            v ? <span className="text-emerald-500">是</span> : <span className="text-destructive">否</span>,
        },
        { key: "certValidTime", label: "证书有效期", render: (v: string) => v || "-" },
        { key: "certFingerprint", label: "证书指纹", render: (v: string) => v || "-" },
      ]}
    />
  );
}
