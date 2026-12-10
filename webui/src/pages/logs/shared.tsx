import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Search,
  RotateCw,
  Download,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { TenantFilter } from "@/components/TenantFilter";
import { useWorkspaceProbes } from "@/hooks/use-workspace-probes";
import { useWorkspaceTasks } from "@/hooks/use-workspace-tasks";
import { useWorkspace } from "@/lib/workspace";
import { normalizeTaskType } from "@/lib/taskType";
import { formatByteRate } from "@/lib/rate";
import { PerformanceECharts } from "@/components/common/PerformanceECharts";
import dayjs from "dayjs";
import { IP_LOCATION_KEYS, parseDnsRecords, readAsn, readIpLocation, type IpLocation } from "./ipLocation";

export interface FilterField {
  key: string;
  label: string;
  type: "number" | "text" | "boolean";
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  allowCustom?: boolean;
  customPlaceholder?: string;
}

export interface LogColumn {
  key: string;
  label: string;
  render?: (v: any, row: any) => React.ReactNode;
  widthClass?: string;
}

export function buildIpLocationColumns(t: TFunction, firstDnsAnswer = false): LogColumn[] {
  return IP_LOCATION_KEYS.map((key) => {
    const field = t(`logs.${key}`);
    return {
      key,
      label: firstDnsAnswer ? t("logs.dnsFirstAnswerField", { field }) : field,
      widthClass: key === "ipIsp" ? "min-w-[160px]" : "min-w-[100px]",
      render: (value: string | number | undefined) => {
        const text = key === "ipAsn" ? readAsn(value) : value;
        return text ? <span className="block truncate" title={String(text)}>{text}</span> : "-";
      },
    };
  });
}

function SuggestionInput({
  value,
  placeholder,
  type,
  step,
  options,
  onChange,
}: {
  value: string;
  placeholder?: string;
  type: "number" | "text";
  step?: string;
  options: Array<{ value: string; label: string }>;
  onChange: (next: string) => void;
}) {
  const [open, setOpen] = useState(false);

  const filteredOptions = useMemo(() => {
    const keyword = value.trim().toLowerCase();
    if (!keyword) return options;
    return options.filter((opt) => {
      const label = opt.label.toLowerCase();
      const optionValue = opt.value.toLowerCase();
      return label.includes(keyword) || optionValue.includes(keyword);
    });
  }, [options, value]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="relative">
          <Input
            type={type}
            step={step}
            placeholder={placeholder || "输入精确值"}
            value={value}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              onChange(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") setOpen(true);
              if (e.key === "Escape") setOpen(false);
            }}
            className="pr-9"
          />
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            className="absolute inset-y-0 right-0 inline-flex w-9 items-center justify-center text-muted-foreground hover:text-foreground"
            aria-label="展开区间选项"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] p-1"
      >
        <div className="max-h-60 overflow-y-auto">
          {filteredOptions.length === 0 ? (
            <div className="px-2 py-2 text-xs text-muted-foreground">
              无匹配区间
            </div>
          ) : (
            filteredOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className="flex w-full items-center rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground"
              >
                <span>{opt.label}</span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function pickDefined<T = any>(...values: T[]) {
  return values.find((v) => v !== undefined && v !== null && v !== "") as
    | T
    | undefined;
}

function pickText(...values: any[]) {
  const value = pickDefined(...values);
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text.length > 0 ? text : undefined;
}

function pickNumber(...values: any[]) {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

export function renderDnsList(value: any) {
  const items = parseDnsRecords(value).map((record) => record.address);
  if (items.length === 0) return "-";

  const shown = items.slice(0, 2);
  const hidden = items.slice(2);
  return (
    <TooltipProvider delayDuration={120}>
      <div className="flex items-center gap-1 flex-wrap">
        {shown.map((item, idx) => (
          <span
            key={`${item}-${idx}`}
            className="inline-flex items-center rounded border bg-muted/40 px-1.5 py-0.5 font-mono text-xs leading-none"
          >
            {item}
          </span>
        ))}
        {hidden.length > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex cursor-help items-center rounded border px-1.5 py-0.5 text-xs font-medium">
                +{hidden.length}
              </span>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-[460px]">
              <div className="flex max-w-[420px] flex-wrap gap-1">
                {hidden.map((item, idx) => (
                  <span
                    key={`${item}-hidden-${idx}`}
                    className="inline-flex items-center rounded border bg-background px-1.5 py-0.5 font-mono text-xs leading-none"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    </TooltipProvider>
  );
}

interface MtrHopRecord extends IpLocation {
  number: number;
  tracertHost: string;
  tracertTime: number;
  packetLoss: number;
}

function parseMtrHopRecords(raw: any): MtrHopRecord[] {
  if (raw === undefined || raw === null || raw === "") return [];

  let source = raw;
  if (typeof raw === "string") {
    try {
      source = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(source)) return [];

  return source
    .map((item: any, idx: number) => {
      const number = Number(
        pickDefined(item?.number, item?.hop, item?.index, idx + 1),
      );
      const tracertHost = String(
        pickDefined(item?.tracertHost, item?.host, item?.targetIp, "*"),
      );
      const tracertTime = Number(
        pickDefined(item?.tracertTime, item?.latency, item?.avg, 0),
      );
      const packetLoss = Number(
        pickDefined(item?.packetLoss, item?.loss, item?.lossRate, 0),
      );
      return {
        ...readIpLocation(item ?? {}),
        number: Number.isFinite(number) ? number : idx + 1,
        tracertHost,
        tracertTime: Number.isFinite(tracertTime) ? tracertTime : 0,
        packetLoss: Number.isFinite(packetLoss) ? packetLoss : 0,
      };
    })
    .sort((a, b) => a.number - b.number);
}

export function MtrDetailDialog({
  row,
  onOpenChange,
}: {
  row: any;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const hops = useMemo(() => parseMtrHopRecords(row?.tracertList), [row]);

  const combinedOption = useMemo(
    () => ({
      grid: { left: 52, right: 48, top: 28, bottom: 72 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
      },
      xAxis: {
        type: "category",
        data: hops.map((hop) => `#${hop.number} ${hop.tracertHost || "*"}`),
        axisTick: { alignWithLabel: true },
        axisLabel: {
          interval: 0,
          rotate: 28,
          fontSize: 11,
        },
      },
      yAxis: [
        {
          type: "value",
          name: "时延(ms)",
        },
        {
          type: "value",
          name: "丢包(%)",
          min: 0,
          max: 100,
        },
      ],
      legend: {
        right: 0,
        top: 0,
      },
      series: [
        {
          name: "时延",
          type: "bar",
          itemStyle: { color: "#f97316" },
          yAxisIndex: 0,
          data: hops.map((hop) => Number(hop.tracertTime.toFixed(2))),
        },
        {
          name: "丢包率",
          type: "line",
          smooth: true,
          symbol: "circle",
          yAxisIndex: 1,
          lineStyle: { width: 2, color: "#ef4444" },
          itemStyle: { color: "#ef4444" },
          data: hops.map((hop) => Number(hop.packetLoss.toFixed(2))),
        },
      ],
    }),
    [hops],
  );

  return (
    <Dialog open={!!row} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            MTR 逐跳明细 - {row?.__targetAddress || row?.url || "-"}
          </DialogTitle>
        </DialogHeader>

        {row && (
          <div className="min-w-0 space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <div className="rounded border px-3 py-2">
                <div className="text-muted-foreground">总跳数</div>
                <div className="font-mono">{row?.tracertHops ?? 0}</div>
              </div>
              <div className="rounded border px-3 py-2">
                <div className="text-muted-foreground">总耗时</div>
                <div className="font-mono">
                  {Number(row?.tracertTime ?? 0).toFixed(2)} ms
                </div>
              </div>
              <div className="rounded border px-3 py-2">
                <div className="text-muted-foreground">目标到达</div>
                <div className="font-mono">
                  {row?.targetReached ? "是" : "否"}
                </div>
              </div>
              <div className="rounded border px-3 py-2">
                <div className="text-muted-foreground">发包数/跳</div>
                <div className="font-mono">{row?.packetCount ?? "-"}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4">
              <Card>
                <CardContent className="p-4">
                  <div className="mb-2 text-sm font-medium">
                    每跳时延与丢包率
                  </div>
                  {hops.length > 0 ? (
                    <PerformanceECharts
                      option={combinedOption}
                      style={{ height: 340 }}
                    />
                  ) : (
                    <div className="py-10 text-sm text-muted-foreground text-center">
                      暂无逐跳数据
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>跳数</TableHead>
                      <TableHead>节点</TableHead>
                      {IP_LOCATION_KEYS.map((key) => (
                        <TableHead key={key} className="whitespace-nowrap">{t(`logs.${key}`)}</TableHead>
                      ))}
                      <TableHead>时延 (ms)</TableHead>
                      <TableHead>丢包率 (%)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {hops.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={4 + IP_LOCATION_KEYS.length}
                          className="text-center text-muted-foreground py-6"
                        >
                          暂无逐跳记录
                        </TableCell>
                      </TableRow>
                    ) : (
                      hops.map((hop) => (
                        <TableRow key={`${hop.number}-${hop.tracertHost}`}>
                          <TableCell className="font-mono text-xs">
                            {hop.number}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {hop.tracertHost || "*"}
                          </TableCell>
                          {IP_LOCATION_KEYS.map((key) => (
                            <TableCell key={key} className="text-xs">{hop[key] || "-"}</TableCell>
                          ))}
                          <TableCell className="font-mono text-xs">
                            {hop.tracertTime.toFixed(2)}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {hop.packetLoss.toFixed(2)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function normalizeList(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];
  const candidate = pickDefined(
    data.items,
    data.list,
    data.records,
    data.rows,
    data.data,
    data.result,
  );
  return Array.isArray(candidate) ? candidate : [];
}

function getRowTaskId(row: any) {
  const value = pickDefined(
    row?.taskId,
    row?.task_id,
    row?.taskID,
    row?.taskid,
    row?.task?.id,
    row?.task?.taskId,
  );
  return value !== undefined ? String(value) : undefined;
}

function getRowTaskProbeId(row: any) {
  const value = pickDefined(
    row?.taskProbeId,
    row?.task_probe_id,
    row?.taskProbeID,
    row?.taskprobeid,
    row?.task_probe_relation_id,
  );
  return value !== undefined ? String(value) : undefined;
}

function getRowProbeId(row: any) {
  const value = pickDefined(
    row?.probeId,
    row?.probe_id,
    row?.probeID,
    row?.probeid,
    row?.probe?.id,
    row?.proberId,
    row?.prober_id,
  );
  return value !== undefined ? String(value) : undefined;
}

function parseTaskParams(task: any) {
  const rawParams = task?.params;
  return typeof rawParams === "string"
    ? (() => {
        try {
          return JSON.parse(rawParams);
        } catch {
          return {};
        }
      })()
    : rawParams || {};
}

function resolveLogTaskType(task: any, row: any, fallbackTaskType?: string) {
  return normalizeTaskType(
    pickText(
      task?.taskType,
      task?.type,
      row?.taskType,
      row?.task_type,
      row?.measurement,
      fallbackTaskType,
    ),
  );
}

function getTaskTarget(task: any, row: any, fallbackTaskType?: string) {
  const params = parseTaskParams(task);
  const taskType = resolveLogTaskType(task, row, fallbackTaskType);
  const targetIP = pickText(row?.targetIp, row?.target_ip);

  if (taskType === "dns") {
    return (
      pickDefined(
        params?.domainName,
        params?.domain,
        params?.domain_name,
        row?.url,
        row?.domainName,
        row?.domain_name,
      ) || "-"
    );
  }

  if (taskType === "sql") {
    const host = pickDefined(
      params?.host,
      row?.host,
      row?.targetIp,
      row?.target_ip,
    );
    const port = pickDefined(params?.port, row?.port);
    const database = pickDefined(params?.database, row?.database);
    if (host) {
      const p = port ? `:${port}` : "";
      const db = database ? `/${database}` : "";
      return `${host}${p}${db}`;
    }
    return "-";
  }

  if (taskType === "mtr") {
    return pickDefined(params?.target, row?.url, row?.target) || "-";
  }

  if (taskType === "ping") {
    return (
      pickDefined(
        targetIP,
        params?.url,
        row?.url,
        params?.target,
        row?.target,
      ) || "-"
    );
  }

  if (taskType === "http") {
    return pickDefined(params?.url, row?.url, targetIP) || "-";
  }

  if (taskType === "webspeedtest") {
    return (
      pickDefined(params?.url, row?.url, row?.targetIp, row?.target_ip) || "-"
    );
  }

  return (
    pickDefined(params?.url, row?.url, row?.targetIp, row?.target_ip, task?.target) || "-"
  );
}

function getTaskName(task: any, taskId?: string) {
  return (
    pickText(task?.name, task?.taskName, task?.task_name, task?.title) ||
    (taskId ? `任务-${taskId}` : "-")
  );
}

function getProbeName(probe: any, probeId?: string) {
  return (
    pickText(
      probe?.name,
      probe?.probeName,
      probe?.probe_name,
      probe?.displayName,
      probe?.display_name,
    ) || (probeId ? `探针-${probeId}` : "-")
  );
}

export function LogsPage({
  title,
  endpoint,
  columns: logColumns,
  customFilters = [],
  taskTypes = [],
}: {
  title: string;
  endpoint: string;
  columns: LogColumn[];
  customFilters?: FilterField[];
  taskTypes?: string[];
}) {
  const { t } = useTranslation();
  const search = useSearch({ strict: false }) as any;
  const qc = useQueryClient();
  const { isAdmin, isTenant } = useWorkspace();
  const columns = isTenant ? logColumns.filter((col) => col.key !== "targetIp") : logColumns;
  const measurement = normalizeTaskType((Array.isArray(taskTypes) && taskTypes[0]) || "");

  const initialTenantId = isAdmin ? String(search?.tenantId || "") : "";
  const [filterTenant, setFilterTenant] = useState(initialTenantId);
  const { data: tasksData = [] } = useWorkspaceTasks(isTenant, "");
  const { data: probesData = [] } = useWorkspaceProbes(isTenant, "");
  const { data: selectableProbes } = useWorkspaceProbes(isTenant, filterTenant);
  const { data: probeTasksData = [] } = useQuery({
    queryKey: ["probe-tasks"],
    queryFn: () => apiGet("/relation/prober-task"),
    enabled: !isTenant,
  });

  const initialTaskId = String(search?.taskId || search?.task_id || "all");
  const initialStart =
    search?.startTime && dayjs(search.startTime).isValid()
      ? dayjs(search.startTime).format("YYYY-MM-DDTHH:mm")
      : dayjs().subtract(24, "hour").format("YYYY-MM-DDTHH:mm");
  const initialEnd =
    search?.endTime && dayjs(search.endTime).isValid()
      ? dayjs(search.endTime).format("YYYY-MM-DDTHH:mm")
      : dayjs().format("YYYY-MM-DDTHH:mm");

  const [filterTask, setFilterTask] = useState<string>(initialTaskId);
  const [filterProbe, setFilterProbe] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [startDate, setStartDate] = useState(initialStart);
  const [endDate, setEndDate] = useState(initialEnd);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState("50");
  const [pageInput, setPageInput] = useState("1");
  const numericPageSize = useMemo(() => {
    const parsed = Number.parseInt(pageSize, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return 50;
    }
    return Math.min(500, parsed);
  }, [pageSize]);

  const taskList = useMemo(() => normalizeList(tasksData), [tasksData]);
  const selectableTaskList = useMemo(() => {
    const allowed = new Set(taskTypes.map((x) => normalizeTaskType(x)));
    return taskList.filter((task: any) =>
      (!filterTenant || String(task.tenantId) === filterTenant) &&
      (allowed.size === 0 || allowed.has(normalizeTaskType(task?.taskType))),
    );
  }, [taskList, taskTypes, filterTenant]);
  const probeList = useMemo(() => normalizeList(probesData), [probesData]);
  const probeTaskList = useMemo(
    () => normalizeList(probeTasksData),
    [probeTasksData],
  );

  const [appliedFilters, setAppliedFilters] = useState({
    tenantId: filterTenant,
    taskId: filterTask,
    probeId: filterProbe,
    status: filterStatus,
    customValues: { ...customValues },
    start: dayjs(startDate).valueOf(),
    end: dayjs(endDate).valueOf(),
  });

  useEffect(() => {
    const nextTask = String(search?.taskId || search?.task_id || "all");
    const nextStart =
      search?.startTime && dayjs(search.startTime).isValid()
        ? dayjs(search.startTime).format("YYYY-MM-DDTHH:mm")
        : "";
    const nextEnd =
      search?.endTime && dayjs(search.endTime).isValid()
        ? dayjs(search.endTime).format("YYYY-MM-DDTHH:mm")
        : "";
    setFilterTenant(initialTenantId);
    setFilterTask(nextTask);
    if (nextStart) setStartDate(nextStart);
    if (nextEnd) setEndDate(nextEnd);
    setAppliedFilters((prev) => ({
      ...prev,
      tenantId: initialTenantId,
      taskId: nextTask,
      start: nextStart ? dayjs(nextStart).valueOf() : prev.start,
      end: nextEnd ? dayjs(nextEnd).valueOf() : prev.end,
    }));
    setPage(1);
  }, [initialTenantId, search?.taskId, search?.task_id, search?.startTime, search?.endTime]);

  const handleSearch = () => {
    setAppliedFilters({
      tenantId: filterTenant,
      taskId: filterTask,
      probeId: filterProbe,
      status: filterStatus,
      customValues: { ...customValues },
      start: dayjs(startDate).valueOf(),
      end: dayjs(endDate).valueOf(),
    });
    setPage(1);
  };

  const handleReset = () => {
    setFilterTenant("");
    setFilterTask("all");
    setFilterProbe("all");
    setFilterStatus("all");
    setCustomValues({});
    const start = dayjs().subtract(24, "hour").format("YYYY-MM-DDTHH:mm");
    const end = dayjs().format("YYYY-MM-DDTHH:mm");
    setStartDate(start);
    setEndDate(end);
    setAppliedFilters({
      tenantId: "",
      taskId: "all",
      probeId: "all",
      status: "all",
      customValues: {},
      start: dayjs().subtract(24, "hour").valueOf(),
      end: dayjs().valueOf(),
    });
    setPage(1);
  };

  const fetchParams = useMemo(() => {
    const params: Record<string, string | number> = isTenant ? {} : { ...search };
    delete params.tenantId;
    delete params.taskId;
    delete params.task_id;
    if (isAdmin && appliedFilters.tenantId) params.tenantId = appliedFilters.tenantId;
    if (appliedFilters.taskId !== "all") params.taskId = appliedFilters.taskId;
    if (appliedFilters.probeId !== "all")
      params.probeId = appliedFilters.probeId;
    if (appliedFilters.status !== "all") params.status = appliedFilters.status;
    params.start = appliedFilters.start;
    params.end = appliedFilters.end;
    params.page = page;
    params.pageSize = numericPageSize;

    for (const filter of customFilters) {
      const raw = appliedFilters.customValues[filter.key];
      if (!raw || raw === "all") continue;

      if (filter.type === "number") {
        const parsed = Number.parseFloat(raw);
        if (Number.isFinite(parsed)) {
          params[filter.key] = parsed;
        }
        continue;
      }

      if (filter.type === "boolean") {
        const text = raw.trim().toLowerCase();
        if (
          text === "true" ||
          text === "false" ||
          text === "1" ||
          text === "0"
        ) {
          params[filter.key] = text;
        }
        continue;
      }

      const text = raw.trim();
      if (text !== "") {
        params[filter.key] = text;
      }
    }
    return params;
  }, [search, appliedFilters, page, numericPageSize, customFilters, isTenant, isAdmin]);

  const effectiveEndpoint =
    isTenant && measurement ? `/tenant/observability/logs/${measurement}` : endpoint;

  const {
    data: logsData,
    isFetching,
    isError,
    error,
  } = useQuery({
    queryKey: ["logs", isTenant ? "tenant" : "admin", effectiveEndpoint, fetchParams],
    queryFn: () => apiGet(effectiveEndpoint, fetchParams),
  });
  const logs = useMemo(
    () => normalizeList((logsData as any)?.items ?? logsData),
    [logsData],
  );

  const taskMap = useMemo(() => {
    const map = new Map<string, any>();
    taskList.forEach((task: any) => {
      if (task?.id !== undefined && task?.id !== null) {
        map.set(String(task.id), task);
      }
    });
    return map;
  }, [taskList]);

  const probeMap = useMemo(() => {
    const map = new Map<string, any>();
    probeList.forEach((probe: any) => {
      if (probe?.id !== undefined && probe?.id !== null) {
        map.set(String(probe.id), probe);
      }
    });
    return map;
  }, [probeList]);

  const probeTaskMap = useMemo(() => {
    const map = new Map<string, any>();
    probeTaskList.forEach((rel: any) => {
      if (rel?.id !== undefined && rel?.id !== null) {
        map.set(String(rel.id), rel);
      }
    });
    return map;
  }, [probeTaskList]);

  const normalizedLogs = useMemo(() => {
    const fallbackTaskType =
      Array.isArray(taskTypes) && taskTypes.length === 1
        ? taskTypes[0]
        : undefined;
    return logs.map((row: any) => {
      const taskProbeId = getRowTaskProbeId(row);
      const rel = taskProbeId ? probeTaskMap.get(taskProbeId) : undefined;
      const directTaskId = getRowTaskId(row);
      const directProbeId = getRowProbeId(row);
      const taskId = pickText(directTaskId, rel?.taskId, rel?.task_id);
      const probeId = pickText(directProbeId, rel?.probeId, rel?.probe_id);
      const task = taskId ? taskMap.get(taskId) : undefined;
      const probe = probeId ? probeMap.get(probeId) : undefined;
      const taskNameFromRow = pickText(
        row?.taskName,
        row?.task_name,
        row?.task_title,
      );
      const probeNameFromRow = pickText(
        row?.probeName,
        row?.probe_name,
        row?.proberName,
        row?.prober_name,
      );
      return {
        ...row,
        __taskId: taskId || "-",
        __probeId: probeId || "-",
        __taskProbeId: taskProbeId || "-",
        __taskName: getTaskName(task, taskId) || taskNameFromRow || "-",
        __probeName: getProbeName(probe, probeId) || probeNameFromRow || "-",
        __targetAddress: getTaskTarget(task, row, fallbackTaskType),
      };
    });
  }, [logs, probeMap, taskMap, probeTaskMap, taskTypes]);

  const totalCount = useMemo(() => {
    const total = pickNumber(
      (logsData as any)?.total,
      (logsData as any)?.totalCount,
      (logsData as any)?.count,
    );
    if (total === undefined || total < 0) {
      return normalizedLogs.length;
    }
    return total;
  }, [logsData, normalizedLogs.length]);
  const totalPages = Math.max(1, Math.ceil(totalCount / numericPageSize));
  const currentPage = Math.min(page, totalPages);

  useEffect(() => {
    if (logsData && page !== currentPage) {
      setPage(currentPage);
    }
  }, [logsData, page, currentPage]);

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  const handlePageJump = () => {
    const next = Number.parseInt(pageInput, 10);
    if (!Number.isFinite(next)) {
      setPageInput(String(currentPage));
      return;
    }
    const safe = Math.max(1, Math.min(totalPages, next));
    setPage(safe);
    setPageInput(String(safe));
  };

  return (
    <div className="page-shell min-w-0 w-full max-w-full overflow-hidden [&>*]:max-w-full [&>*]:min-w-0">
      <div className="page-header">
        <div>
          <h2 className="page-title">{title}</h2>
        </div>
        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => qc.invalidateQueries({ queryKey: ["logs"] })}
          >
            <RotateCw className="h-4 w-4 mr-2" /> 刷新
          </Button>
          <Button variant="outline" size="sm">
            <Download className="h-4 w-4 mr-2" /> 导出
          </Button>
        </div>
      </div>

      <Card className="min-w-0 w-full bg-card shadow-sm">
        <CardContent className="p-3">
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-5 xl:grid-cols-6 [&>*]:min-w-0">
            {isAdmin && (
              <TenantFilter
                value={filterTenant}
                label={t("logs.tenantOwnership")}
                className="grid gap-1 [&>button]:w-full"
                onChange={(value) => {
                  setFilterTenant(value);
                  if (value) {
                    setFilterTask("all");
                    setFilterProbe("all");
                  }
                }}
              />
            )}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                任务
              </Label>
              <Select value={filterTask} onValueChange={setFilterTask}>
                <SelectTrigger>
                  <SelectValue placeholder="选择任务" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">选择任务 / 全部任务</SelectItem>
                  {selectableTaskList.map((t: any) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {getTaskName(t, String(t?.id ?? ""))}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                探针
              </Label>
              <Select value={filterProbe} onValueChange={setFilterProbe}>
                <SelectTrigger>
                  <SelectValue placeholder="选择探针" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">选择探针 / 全部探针</SelectItem>
                  {normalizeList(selectableProbes).map((p: any) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {getProbeName(p, String(p?.id ?? ""))}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                执行状态
              </Label>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger>
                  <SelectValue placeholder="全部状态" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部状态</SelectItem>
                  <SelectItem value="success">成功</SelectItem>
                  <SelectItem value="failed">失败</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {customFilters.map((filter) => (
              <div key={filter.key} className="space-y-1">
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  {filter.label}
                </Label>
                {filter.type === "boolean" ? (
                  <Select
                    value={customValues[filter.key] || "all"}
                    onValueChange={(value) =>
                      setCustomValues((prev) => ({
                        ...prev,
                        [filter.key]: value,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={filter.placeholder || "全部"} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">全部</SelectItem>
                      <SelectItem value="true">是</SelectItem>
                      <SelectItem value="false">否</SelectItem>
                    </SelectContent>
                  </Select>
                ) : filter.options && filter.options.length > 0 ? (
                  filter.allowCustom ? (
                    (() => {
                      const currentRaw = customValues[filter.key] || "";

                      return (
                        <SuggestionInput
                          type={filter.type}
                          step={filter.type === "number" ? "any" : undefined}
                          placeholder={
                            filter.customPlaceholder ||
                            filter.placeholder ||
                            "输入精确值"
                          }
                          value={currentRaw}
                          options={filter.options!}
                          onChange={(next) =>
                            setCustomValues((prev) => ({
                              ...prev,
                              [filter.key]: next,
                            }))
                          }
                        />
                      );
                    })()
                  ) : (
                    <Select
                      value={customValues[filter.key] || "all"}
                      onValueChange={(value) =>
                        setCustomValues((prev) => ({
                          ...prev,
                          [filter.key]: value,
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue
                          placeholder={filter.placeholder || "全部"}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">全部</SelectItem>
                        {filter.options!.map((opt) => (
                          <SelectItem
                            key={`${filter.key}-${opt.value}`}
                            value={opt.value}
                          >
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )
                ) : (
                  <Input
                    type={filter.type === "number" ? "number" : "text"}
                    step={filter.type === "number" ? "any" : undefined}
                    placeholder={filter.placeholder}
                    value={customValues[filter.key] || ""}
                    onChange={(e) =>
                      setCustomValues((prev) => ({
                        ...prev,
                        [filter.key]: e.target.value,
                      }))
                    }
                  />
                )}
              </div>
            ))}

            <div className="space-y-1 lg:col-span-2 xl:col-span-2">
              <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center">
                <Clock className="w-3.5 h-3.5 mr-1" /> 时间范围
              </Label>
              <div className="flex items-center gap-1.5 w-full min-w-0">
                <div className="flex-1 min-w-0">
                  <DateTimePicker value={startDate} onChange={setStartDate} />
                </div>
                <span className="text-muted-foreground text-sm font-medium">
                  →
                </span>
                <div className="flex-1 min-w-0">
                  <DateTimePicker value={endDate} onChange={setEndDate} />
                </div>
              </div>
            </div>

            <div className="flex items-end gap-2 md:justify-end lg:col-start-5 lg:justify-self-end xl:col-start-6">
              <Button onClick={handleSearch} className="w-24">
                <Search className="w-4 h-4 mr-1.5" /> 查询
              </Button>
              <Button variant="outline" onClick={handleReset} className="w-20">
                重置
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="min-w-0 w-full overflow-hidden">
        <div className="w-full min-w-0 max-w-full overflow-x-auto overscroll-x-contain">
          <Table
            className="w-max min-w-full"
            style={{ minWidth: `${Math.max(columns.length * 150, 920)}px` }}
          >
            <TableHeader>
              <TableRow>
                {columns.map((col) => (
                  <TableHead
                    key={col.key}
                    className={`${col.widthClass || "min-w-[140px]"} whitespace-nowrap px-3`}
                  >
                    {col.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isFetching ? (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="text-center text-muted-foreground py-8"
                  >
                    <RotateCw className="mx-auto h-5 w-5 animate-spin" />
                  </TableCell>
                </TableRow>
              ) : (
                normalizedLogs.map((row: any, i: number) => (
                  <TableRow key={i}>
                    {columns.map((col) => (
                      <TableCell
                        key={col.key}
                        className={`${col.widthClass || "min-w-[140px]"} max-w-[340px] overflow-hidden text-ellipsis whitespace-nowrap px-3`}
                      >
                        {col.render
                          ? col.render(row[col.key], row)
                          : (row[col.key] ?? "-")}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
              {!isFetching && isError && (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="text-center text-destructive py-8"
                  >
                    数据加载失败：{(error as Error)?.message || "未知错误"}
                  </TableCell>
                </TableRow>
              )}
              {!isFetching && !isError && normalizedLogs.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="text-center text-muted-foreground py-8"
                  >
                    {t("common.noData")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="text-sm text-muted-foreground">
          共 <span className="font-medium text-foreground">{totalCount}</span>{" "}
          条符合条件的数据
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">每页</span>
          <Select
            value={pageSize}
            onValueChange={(v) => {
              setPageSize(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[90px] h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="50">50 条</SelectItem>
              <SelectItem value="100">100 条</SelectItem>
              <SelectItem value="200">200 条</SelectItem>
              <SelectItem value="500">500 条</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
          >
            上一页
          </Button>
          <span className="text-sm text-muted-foreground min-w-[78px] text-center">
            第 {currentPage} / {totalPages} 页
          </span>
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={1}
              max={totalPages}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handlePageJump();
              }}
              className="h-9 w-[90px]"
            />
            <Button variant="outline" size="sm" onClick={handlePageJump}>
              跳转
            </Button>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage >= totalPages}
          >
            下一页
          </Button>
        </div>
      </div>
    </div>
  );
}

export const renderStatus = (code: number, row: any) => {
  const statusCode = Number(code ?? row?.resultCode);
  return statusCode === 2400 ? (
    <div className="flex items-center text-emerald-600 bg-emerald-500/10 w-fit px-2 py-0.5 rounded text-xs font-medium border border-emerald-500/20">
      <CheckCircle2 className="h-3 w-3 mr-1" /> 成功
    </div>
  ) : (
    <div
      className="flex items-center text-destructive bg-destructive/10 w-fit px-2 py-0.5 rounded text-xs font-medium border border-destructive/20"
      title={row?.errName || row?.errMsg || ""}
    >
      <AlertTriangle className="h-3 w-3 mr-1" /> 失败
    </div>
  );
};

export function renderErrorCode(_: any, row: any) {
  return renderInt(row?.resultCode);
}

export function renderErrorMessage(value: any, row: any) {
  return renderLongText(pickText(value, row?.errName));
}

export function buildErrorColumns(includeErrName = false): LogColumn[] {
  const columns: LogColumn[] = [
    {
      key: "__errorCode",
      label: "错误码",
      widthClass: "min-w-[110px]",
      render: renderErrorCode,
    },
    {
      key: "errMsg",
      label: "错误信息",
      widthClass: "min-w-[260px]",
      render: renderErrorMessage,
    },
  ];

  if (includeErrName) {
    columns.push({
      key: "errName",
      label: "错误名称",
      widthClass: "min-w-[160px]",
      render: renderLongText,
    });
  }

  return columns;
}

export function renderMonoText(value: any) {
  const text = pickText(value);
  return <span className="font-mono text-xs">{text || "-"}</span>;
}

export function renderLongText(value: any) {
  const text = pickText(value);
  if (!text) return "-";
  if (text.length <= 36)
    return <span className="font-mono text-xs">{text}</span>;
  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="font-mono text-xs cursor-help">
            {text.slice(0, 36)}...
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-[520px] break-all">
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function renderFloat(value: any, digits = 3, suffix = "") {
  const num = Number(value);
  if (!Number.isFinite(num)) return "-";
  return (
    <span className="font-mono text-xs">
      {num.toFixed(digits)}
      {suffix}
    </span>
  );
}

export function renderMetric(value: any, digits = 3, suffix = " ms") {
  const num = Number(value);
  if (!Number.isFinite(num)) return "-";
  return (
    <span className="text-orange-600 font-mono text-xs">
      {num.toFixed(digits)}
      {suffix}
    </span>
  );
}

export function renderRate(value: any, digits = 3) {
  const formatted = formatByteRate(value, digits);
  if (formatted === "-") return "-";
  return <span className="font-mono text-xs">{formatted}</span>;
}

export function renderInt(value: any) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "-";
  return <span className="font-mono text-xs">{Math.trunc(num)}</span>;
}
