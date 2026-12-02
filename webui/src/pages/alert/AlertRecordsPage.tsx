import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Info,
  Loader2,
  RotateCw,
  Search,
} from "lucide-react";

import { apiGet } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { TablePagination } from "@/components/common/TablePagination";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { alertTypeLabel as formatAlertTypeLabel } from "./shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

function severityBadge(level: string) {
  if (level === "critical" || level === "high") {
    return (
      <Badge variant="destructive" className="font-medium">
        <AlertTriangle className="mr-1 h-3 w-3" /> {level.toUpperCase()}
      </Badge>
    );
  }
  if (level === "medium" || level === "warning") {
    return (
      <Badge
        variant="outline"
        className="border-amber-500/30 bg-amber-500/10 font-medium text-amber-600"
      >
        <AlertTriangle className="mr-1 h-3 w-3" /> {level.toUpperCase()}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="font-medium">
      <Info className="mr-1 h-3 w-3" /> {(level || "info").toUpperCase()}
    </Badge>
  );
}

function isTaskRelatedAlert(alert: any) {
  return (
    alert?.objectType === "task" ||
    (Number(alert?.taskId) > 0 &&
      String(alert?.measurement || "").toLowerCase() !== "uptime")
  );
}

function isIPAMAlert(alert: any) {
  return (
    alert?.objectType === "ipamAsset" ||
    String(alert?.measurement || "").toLowerCase() === "ipam"
  );
}

function getAlertObjectName(
  alert: any,
  taskNameMap: Record<number, string>,
  probeNameMap: Record<number, string>,
) {
  if (alert?.objectName) return alert.objectName;
  if (isIPAMAlert(alert)) {
    return alert?.ipamAssetInfo
      ? `${alert.ipamAssetInfo} (${alert?.ipamIp || "-"})`
      : alert?.ipamIp || "IPAM资产";
  }
  if (isTaskRelatedAlert(alert)) {
    return (
      taskNameMap[Number(alert.taskId)] ||
      alert.taskName ||
      `任务#${alert.taskId ?? "-"}`
    );
  }
  return (
    probeNameMap[Number(alert?.probeId)] ||
    alert?.probeName ||
    `探针#${alert?.probeId ?? "-"}`
  );
}

function DataIDBubble({
  measurement,
  taskId,
  taskProbeId,
  probeId,
  timestamp,
  dataId,
}: {
  measurement?: string;
  taskId?: string | number;
  taskProbeId?: string | number;
  probeId?: string | number;
  timestamp?: string | number;
  dataId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rawData, setRawData] = useState<any>(null);
  const [error, setError] = useState("");

  const loadRawData = async () => {
    if (!dataId) {
      return;
    }
    setLoading(true);
    setError("");
    try {
      const params: Record<string, string | number> = { dataId };
      if (measurement) params.measurement = measurement;
      if (
        taskId !== undefined &&
        taskId !== null &&
        String(taskId).trim() !== ""
      ) {
        params.taskId = Number(taskId);
      }
      if (
        taskProbeId !== undefined &&
        taskProbeId !== null &&
        String(taskProbeId).trim() !== ""
      ) {
        params.taskProbeId = Number(taskProbeId);
      }
      if (
        probeId !== undefined &&
        probeId !== null &&
        String(probeId).trim() !== ""
      ) {
        params.probeId = Number(probeId);
      }
      if (
        timestamp !== undefined &&
        timestamp !== null &&
        String(timestamp).trim() !== ""
      ) {
        const ts = dayjs(timestamp);
        if (ts.isValid()) {
          params.timestamp = ts.valueOf();
        }
      }
      const data = await apiGet("/alerts/raw", params);
      setRawData(data);
    } catch (err: any) {
      setError(err?.message || "原始数据加载失败");
    } finally {
      setLoading(false);
    }
  };

  const onOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen && !loading && !rawData && !error) {
      void loadRawData();
    }
  };

  if (!dataId) {
    return <span className="text-muted-foreground">-</span>;
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 max-w-[220px] justify-start font-mono text-xs"
        >
          <span className="truncate">{dataId}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[620px]">
        <div className="space-y-2">
          <div className="text-sm font-medium">原始数据</div>
          {loading ? (
            <div className="flex items-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              加载中...
            </div>
          ) : error ? (
            <div className="text-sm text-destructive">{error}</div>
          ) : (
            <pre className="max-h-[360px] overflow-auto rounded-md bg-muted p-3 font-mono text-xs">
              {JSON.stringify(rawData || {}, null, 2)}
            </pre>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function AlertRecordsPage() {
  const { t } = useTranslation();
  const { isTenant } = useWorkspace();
  const [searchQuery, setSearchQuery] = useState("");
  const [dimensionFilter, setDimensionFilter] = useState("all");

  const {
    data: alerts = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["alerts", isTenant ? "tenant" : "admin", dimensionFilter],
    queryFn: () =>
      apiGet(
        isTenant ? "/tenant/ops/alert-records" : "/alerts",
        !isTenant && dimensionFilter !== "all"
          ? { dimensionId: Number(dimensionFilter) }
          : undefined,
      ),
  });

  const { data: tasks = [] } = useQuery({
    queryKey: ["alert-records-tasks", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/tasks" : "/tasks"),
  });
  const { data: probes = [] } = useQuery({
    queryKey: ["alert-records-probes", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/probes" : "/prober"),
  });
  const { data: dimensions = [] } = useQuery({
    queryKey: ["dimensions", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/dimensions" : "/dimensions"),
  });
  const { data: adminTaskDimensions = [] } = useQuery({
    queryKey: ["task-dimensions"],
    queryFn: () => apiGet("/relation/task-dimension"),
    enabled: !isTenant,
  });
  const taskDimensions = useMemo(() => {
    if (!isTenant) return adminTaskDimensions;
    return (Array.isArray(dimensions) ? dimensions : []).flatMap((dim: any) =>
      (Array.isArray(dim?.taskIds) ? dim.taskIds : []).map((taskId: any) => ({
        dimensionId: dim.id,
        taskId,
      })),
    );
  }, [adminTaskDimensions, dimensions, isTenant]);

  const taskNameMap = useMemo(() => {
    const map: Record<number, string> = {};
    (Array.isArray(tasks) ? tasks : []).forEach((task: any) => {
      map[Number(task.id)] = task.name || `任务#${task.id}`;
    });
    return map;
  }, [tasks]);

  const probeNameMap = useMemo(() => {
    const map: Record<number, string> = {};
    (Array.isArray(probes) ? probes : []).forEach((probe: any) => {
      map[Number(probe.id)] = probe.name || `探针#${probe.id}`;
    });
    return map;
  }, [probes]);

  const dimensionNameMap = useMemo(() => {
    const map: Record<number, string> = {};
    (Array.isArray(dimensions) ? dimensions : []).forEach((dim: any) => {
      map[Number(dim.id)] = dim.name || `维度#${dim.id}`;
    });
    return map;
  }, [dimensions]);

  const taskDimensionNamesMap = useMemo(() => {
    const map: Record<number, string[]> = {};
    (Array.isArray(taskDimensions) ? taskDimensions : []).forEach(
      (rel: any) => {
        const taskID = Number(rel.taskId);
        const dimID = Number(rel.dimensionId);
        if (!taskID || !dimID) return;
        if (!map[taskID]) map[taskID] = [];
        const name = dimensionNameMap[dimID] || `维度#${dimID}`;
        if (!map[taskID].includes(name)) map[taskID].push(name);
      },
    );
    return map;
  }, [taskDimensions, dimensionNameMap]);

  const filteredAlerts = (Array.isArray(alerts) ? alerts : []).filter(
    (a: any) => {
      if (isTenant && dimensionFilter !== "all") {
        const matchDim = (Array.isArray(taskDimensions) ? taskDimensions : []).some(
          (rel: any) =>
            Number(rel.taskId) === Number(a.taskId) &&
            Number(rel.dimensionId) === Number(dimensionFilter),
        );
        if (!matchDim) return false;
      }
      const keyword = searchQuery.toLowerCase();
      const objectName = getAlertObjectName(a, taskNameMap, probeNameMap);
      const probeName =
        probeNameMap[Number(a.probeId)] ||
        a.probeName ||
        `探针#${a.probeId ?? "-"}`;
      const alertTypeText = formatAlertTypeLabel(
        a.alertType || "",
        t,
      ).toLowerCase();
      const dimensionNames = Array.isArray(a.dimensionNames)
        ? a.dimensionNames
        : taskDimensionNamesMap[Number(a.taskId)] || [];
      const dimensionText = dimensionNames.join(",");
      return (
        objectName.toLowerCase().includes(keyword) ||
        probeName.toLowerCase().includes(keyword) ||
        dimensionText.toLowerCase().includes(keyword) ||
        alertTypeText.includes(keyword) ||
        (a.name || "").toLowerCase().includes(keyword) ||
        (a.alertType || "").toLowerCase().includes(keyword) ||
        (a.alertRule || "").toLowerCase().includes(keyword) ||
        (a.level || "").toLowerCase().includes(keyword) ||
        (a.dataId || "").toLowerCase().includes(keyword)
      );
    },
  );

  const {
    page,
    pageSize,
    total,
    totalPages,
    pagedItems: pagedAlerts,
    setPage,
    setPageSize,
  } = useTablePagination(filteredAlerts);

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">{t("alert.records")}</h2>
        </div>
        <div className="flex items-center space-x-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="搜索告警记录..."
              className="w-72 pl-8"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <Select value={dimensionFilter} onValueChange={setDimensionFilter}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="筛选维度" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部维度</SelectItem>
              {(Array.isArray(dimensions) ? dimensions : []).map((dim: any) => (
                <SelectItem key={dim.id} value={String(dim.id)}>
                  {dim.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="icon" onClick={() => refetch()}>
                <RotateCw className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>刷新</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex-1">
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <Table className="min-w-[1220px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[180px]">时间</TableHead>
                  <TableHead>关联对象</TableHead>
                  <TableHead>策略ID</TableHead>
                  <TableHead>探针</TableHead>
                  <TableHead>维度</TableHead>
                  <TableHead>任务探针</TableHead>
                  <TableHead>规则</TableHead>
                  <TableHead>级别</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>DataID</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell
                      colSpan={10}
                      className="h-32 text-center text-muted-foreground"
                    >
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : filteredAlerts.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={10}
                      className="h-32 text-center text-muted-foreground"
                    >
                      {t("common.noData")}
                    </TableCell>
                  </TableRow>
                ) : (
                  pagedAlerts.map((a: any, index: number) => (
                    <TableRow key={a.id || a.dataId || index}>
                      <TableCell className="text-sm text-muted-foreground">
                        {dayjs(a.updatedAt || a.createdAt || a.timestamp).format("YYYY-MM-DD HH:mm:ss")}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Bell className="h-4 w-4 text-muted-foreground" />
                          <div className="flex flex-col">
                            <span className="font-medium">
                              {getAlertObjectName(a, taskNameMap, probeNameMap)}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {isIPAMAlert(a)
                                ? a.ipamSubnetName
                                  ? `子网: ${a.ipamSubnetName}`
                                  : "IPAM资产"
                                : isTaskRelatedAlert(a)
                                ? `任务 ID: ${a.taskId}`
                                : Number(a.probeId) > 0
                                  ? `探针 ID: ${a.probeId}`
                                  : "系统事件"}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {a.policyId || (Number(a.alertPolicyId) > 0 ? a.alertPolicyId : "-")}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium">
                            {probeNameMap[Number(a.probeId)] ||
                              a.probeName ||
                              `探针#${a.probeId ?? "-"}`}
                          </span>
                          <span className="font-mono text-xs text-muted-foreground">
                            probeId:{" "}
                            {isIPAMAlert(a)
                              ? Number(a.probeId) > 0
                                ? a.probeId
                                : "-"
                              : Number(a.probeId) > 0
                                ? a.probeId
                                : "-"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[160px] truncate text-xs text-muted-foreground">
                        {(Array.isArray(a.dimensionNames)
                          ? a.dimensionNames
                          : taskDimensionNamesMap[Number(a.taskId)] || []
                        ).join(", ") || "-"}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {isTaskRelatedAlert(a) ? (a.taskProbeId ?? "-") : "-"}
                      </TableCell>
                      <TableCell>
                        {isTenant ? (
                          <div className="flex flex-col">
                            <span className="text-sm font-medium">{a.name || "-"}</span>
                            {a.note && <span className="text-xs text-muted-foreground">{a.note}</span>}
                          </div>
                        ) : (
                          <div className="flex flex-col">
                            <span className="text-sm font-medium">
                              {formatAlertTypeLabel(a.alertType || "", t)}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {a.alertRule} (Value:{" "}
                              {Number(a.alertValue || 0).toFixed(2)})
                            </span>
                          </div>
                        )}
                      </TableCell>
                      <TableCell>{severityBadge(a.level)}</TableCell>
                      <TableCell>
                        {a.status === "resolved" || a.status === "recovered" ? (
                          <span className="flex items-center text-sm font-medium">
                            <CheckCircle2 className="mr-1.5 h-4 w-4" /> {isTenant ? "已恢复" : "Resolved"}
                          </span>
                        ) : a.status === "acknowledged" ? (
                          <span className="flex items-center text-sm font-medium text-muted-foreground">
                            <CheckCircle2 className="mr-1.5 h-4 w-4" /> 已确认
                          </span>
                        ) : (
                          <span className="flex items-center text-sm font-medium text-destructive">
                            <AlertTriangle className="mr-1.5 h-4 w-4" /> {isTenant ? "告警中" : "Firing"}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {isTenant ? (
                          <span className="text-xs text-muted-foreground">
                            {a.note || "-"}
                          </span>
                        ) : a.systemAlert ||
                          a.measurement === "license" ||
                          a.measurement === "uptime" ||
                          a.measurement === "ipam" ? (
                          <span className="text-xs text-muted-foreground">
                            {a.measurement === "uptime"
                              ? "探针状态告警"
                              : a.measurement === "ipam"
                                ? "IPAM资产告警"
                              : "系统告警"}
                          </span>
                        ) : (
                          <DataIDBubble
                            measurement={a.measurement}
                            taskId={a.taskId}
                            taskProbeId={a.taskProbeId}
                            probeId={a.probeId}
                            timestamp={a.timestamp}
                            dataId={a.dataId}
                          />
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
        <TablePagination
          className="px-4 py-3"
          page={page}
          pageSize={pageSize}
          total={total}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>
    </div>
  );
}
