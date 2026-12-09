import { useState } from "react";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { Button } from "@/components/ui/button";
import { buildErrorColumns, buildIpLocationColumns, LogsPage, MtrDetailDialog, renderMonoText, renderStatus } from "./shared";

export function MtrLogsPage() {
  const { t } = useTranslation();
  const [activeRow, setActiveRow] = useState<any | null>(null);
  return (
    <>
      <LogsPage
        title={t("nav.logsMtr") || "MTR 日志查询"}
        endpoint="/stats/mtr"
        taskTypes={["mtr"]}
        customFilters={[
          { key: "targetReached", label: "目标到达", placeholder: "全部/是/否", type: "boolean" },
          { key: "tracertHops", label: "经过跳数阈值", placeholder: "大于此值", type: "number" },
          { key: "tracertTime", label: "追踪耗时阈值 (ms)", placeholder: "大于此值", type: "number" },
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
          { key: "targetIp", label: t("alert.fields.targetIp"), render: renderMonoText },
          ...buildIpLocationColumns(t),
          { key: "tracertHops", label: "经过跳数", render: (v: number) => <span className="font-mono text-xs">{v} 跳</span> },
          {
            key: "resultCode",
            label: "状态",
            render: renderStatus,
          },
          ...buildErrorColumns(),
          {
            key: "tracertTime",
            label: "追踪耗时 (ms)",
            render: (v: number) => <span className="text-orange-600 font-mono text-xs">{v?.toFixed(2)} ms</span>,
          },
          { key: "count", label: "Count" },
          {
            key: "__detail",
            label: "链路图表",
            render: (_: any, row: any) => row.tracertList?.length && row.tracertList !== "[]" ? (
              <Button size="sm" variant="outline" onClick={() => setActiveRow(row)}>
                查看图表
              </Button>
            ) : "-",
          },
        ]}
      />
      <MtrDetailDialog
        row={activeRow}
        onOpenChange={(open) => {
          if (!open) setActiveRow(null);
        }}
      />
    </>
  );
}
