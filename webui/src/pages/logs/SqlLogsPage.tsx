import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { buildErrorColumns, buildIpLocationColumns, LogsPage, renderMonoText, renderStatus } from "./shared";

export function SqlLogsPage() {
  const { t } = useTranslation();
  return (
    <LogsPage
      title={t("nav.logsSql") || "SQL 日志查询"}
      endpoint="/stats/sql"
      taskTypes={["sql"]}
      customFilters={[
        {
          key: "databaseType",
          label: "数据库类型",
          type: "text",
          options: [
            { value: "MySQL", label: "MySQL" },
            { value: "PostgreSQL", label: "PostgreSQL" },
            { value: "ClickHouse", label: "ClickHouse" },
          ],
        },
        { key: "connectionSuccess", label: "连接成功", placeholder: "全部/是/否", type: "boolean" },
        { key: "querySuccess", label: "查询成功", placeholder: "全部/是/否", type: "boolean" },
        { key: "connectionTime", label: "连通耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
        { key: "queryTime", label: "查询耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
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
        { key: "databaseType", label: "数据库类型" },
        { key: "host", label: "主机" },
        { key: "port", label: "端口", render: (v: number) => <span className="font-mono text-xs">{v}</span> },
        { key: "database", label: "数据库名" },
        {
          key: "resultCode",
          label: "状态",
          render: renderStatus,
        },
        ...buildErrorColumns(),
        {
          key: "connectionSuccess",
          label: "连接成功",
          render: (v: boolean) => v ? <span className="text-emerald-500">是</span> : <span className="text-destructive">否</span>,
        },
        {
          key: "querySuccess",
          label: "查询成功",
          render: (v: boolean) => v ? <span className="text-emerald-500">是</span> : <span className="text-destructive">否</span>,
        },
        {
          key: "connectionTime",
          label: "连接耗时 (ms)",
          render: (v: number) => <span className="text-orange-600 font-mono text-xs">{v?.toFixed(2)} ms</span>,
        },
        {
          key: "queryTime",
          label: "查询耗时 (ms)",
          render: (v: number) => <span className="text-orange-600 font-mono text-xs">{v?.toFixed(2)} ms</span>,
        },
      ]}
    />
  );
}
