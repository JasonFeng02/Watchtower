import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { buildErrorColumns, LogsPage, renderDnsList, renderStatus } from "./shared";

export function DnsLogsPage() {
  const { t } = useTranslation();
  return (
    <LogsPage
      title={t("nav.logsDns") || "DNS 日志查询"}
      endpoint="/stats/dns"
      taskTypes={["dns"]}
      customFilters={[
        { key: "dnsTime", label: "解析耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "isHijacked", label: "是否被劫持", placeholder: "全部/是/否", type: "boolean" },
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
        { key: "aAdress", label: "解析A记录", render: renderDnsList },
        { key: "cnameAdress", label: "解析CNAME", render: renderDnsList },
        {
          key: "resultCode",
          label: "状态",
          render: renderStatus,
        },
        ...buildErrorColumns(),
        {
          key: "dnsTime",
          label: "解析耗时 (ms)",
          render: (v: number) => <span className="text-orange-600 font-mono text-xs">{v?.toFixed(2)} ms</span>,
        },
        {
          key: "isHijacked",
          label: "是否被劫持",
          render: (v: boolean) => v ? <span className="text-destructive font-bold">是</span> : "否",
        },
      ]}
    />
  );
}
