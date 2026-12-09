import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { IP_LOCATION_KEYS, parseDnsRecords } from "./ipLocation";
import { buildErrorColumns, buildIpLocationColumns, LogsPage, renderDnsList, renderStatus } from "./shared";

function DnsAnswers({ value }: { value: unknown }) {
  const { t } = useTranslation();
  const answers = parseDnsRecords(value);
  if (!answers.length) return "-";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("logs.dnsAnswerDetails")}
          title={t("logs.dnsAnswerDetails")}
          className="inline-flex max-w-full items-center gap-1.5 rounded border bg-muted/40 px-2 py-1 text-left hover:bg-accent"
        >
          <span className="truncate font-mono text-xs">{answers.slice(0, 2).map((answer) => answer.address).join(", ")}</span>
          {answers.length > 2 && <span className="text-xs">+{answers.length - 2}</span>}
          <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t("logs.dnsAnswerDetails")}
        className="max-h-[min(24rem,var(--radix-popover-content-available-height))] w-[min(46rem,calc(100vw-2rem))] overflow-auto p-0"
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>IP</TableHead>
              {IP_LOCATION_KEYS.map((key) => (
                <TableHead key={key} className="whitespace-nowrap">{t(`logs.${key}`)}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {answers.map((answer, idx) => (
              <TableRow key={`${answer.address}-${idx}`}>
                <TableCell className="font-mono text-xs">{answer.address}</TableCell>
                {IP_LOCATION_KEYS.map((key) => (
                  <TableCell key={key} className="text-xs">{answer[key] || "-"}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </PopoverContent>
    </Popover>
  );
}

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
        { key: "aAdress", label: t("logs.dnsAnswers"), render: (value) => <DnsAnswers value={value} /> },
        ...buildIpLocationColumns(t, true),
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
