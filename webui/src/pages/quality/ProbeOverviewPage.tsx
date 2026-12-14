import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import {
  Activity,
  Cpu,
  Database,
  Download,
  Globe,
  Loader2,
  Monitor,
  RefreshCw,
  Route,
  Search,
  Search as DnsIcon,
  Shield,
  Wifi,
} from "lucide-react";

import { TenantFilter } from "@/components/TenantFilter";
import { useWorkspaceProbes } from "@/hooks/use-workspace-probes";
import { useWorkspaceTasks } from "@/hooks/use-workspace-tasks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useWorkspace } from "@/lib/workspace";
import { getProbeName, getTaskTarget, normalizeList, pickText } from "@/lib/data-utils";
import { TaskSparklineCard, useTaskSparklines, useVisibleIds } from "@/components/quality/TaskSparkline";
import { getTaskTypeLabel, normalizeTaskType } from "@/lib/taskType";
import { useThemeStore } from "@/stores";

const AUTO_REFRESH_MS = 30_000;

function getTimeRangeHours(range: "1h" | "6h" | "24h") {
  if (range === "1h") return 1;
  if (range === "6h") return 6;
  return 24;
}

const TASK_TYPE_ORDER = [
  "ping",
  "http",
  "websocket",
  "dns",
  "filedownload",
  "webspeedtest",
  "cert",
  "sql",
  "mtr",
] as const;

const TASK_TYPE_META: Record<
  string,
  { label: string; icon: any; color: string }
> = {
  ping: { label: "Ping", icon: Wifi, color: "#2563eb" },
  http: { label: "HTTP", icon: Globe, color: "#059669" },
  websocket: { label: "WebSocket", icon: Globe, color: "#0d9488" },
  dns: { label: "DNS", icon: DnsIcon, color: "#d97706" },
  filedownload: { label: "FileDownload", icon: Download, color: "#ea580c" },
  webspeedtest: { label: "WebSpeedTest", icon: Monitor, color: "#0891b2" },
  cert: { label: "Cert", icon: Shield, color: "#64748b" },
  sql: { label: "SQL", icon: Database, color: "#4338ca" },
  mtr: { label: "MTR", icon: Route, color: "#0f766e" },
};

function getTypeBadge(type: string) {
  const normalized = normalizeTaskType(type);
  const meta = TASK_TYPE_META[normalized];
  if (!meta) {
    return (
      <Badge variant="outline" className="gap-1 font-normal">
        {getTaskTypeLabel(type)}
      </Badge>
    );
  }
  const Icon = meta.icon;
  return (
    <Badge variant="outline" className="gap-1 font-normal">
      <Icon className="h-3 w-3" /> {meta.label}
    </Badge>
  );
}

export function ProbeOverviewPage() {
  const { t } = useTranslation(undefined, { lng: "en-US" });
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as any;
  const { isAdmin, isTenant, routePrefix } = useWorkspace();

  const [tenantId, setTenantId] = useState("");
  const [searchText, setSearchText] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [timeRange, setTimeRange] = useState<"1h" | "6h" | "24h">("1h");

  const { theme } = useThemeStore();
  const isDark = theme === "dark";
  const deferredSearchText = useDeferredValue(searchText.trim().toLowerCase());
  const refetchIntervalMs = AUTO_REFRESH_MS;

  const { data: tasksData, isLoading: tasksLoading, refetch: refetchTasks } =
    useWorkspaceTasks(isTenant, tenantId, refetchIntervalMs);
  const { data: probesData, isLoading: probesLoading, refetch: refetchProbes } =
    useWorkspaceProbes(isTenant, tenantId, refetchIntervalMs);
  const probeList = useMemo(() => {
    return [...normalizeList(probesData)].sort((a: any, b: any) => {
      return getProbeName(a, String(a?.id ?? "")).localeCompare(
        getProbeName(b, String(b?.id ?? "")),
        "zh-CN",
      );
    });
  }, [probesData]);

  const probeMap = useMemo(() => {
    const map = new Map<string, any>();
    probeList.forEach((probe: any) => {
      if (probe?.id !== undefined && probe?.id !== null) {
        map.set(String(probe.id), probe);
      }
    });
    return map;
  }, [probeList]);

  const taskList = useMemo(() => {
    return normalizeList(tasksData);
  }, [tasksData]);

  const requestedProbeId = pickText(search.probeId);
  const fallbackProbeId = probeList.length > 0 ? String(probeList[0].id) : "";
  const selectedProbeId =
    requestedProbeId && probeMap.has(requestedProbeId)
      ? requestedProbeId
      : fallbackProbeId;

  useEffect(() => {
    if (!selectedProbeId) return;
    if (requestedProbeId === selectedProbeId) return;
    navigate({
      to: `${routePrefix}/probe-overview` as any,
      search: { probeId: selectedProbeId } as any,
      replace: true,
    });
  }, [navigate, requestedProbeId, routePrefix, selectedProbeId]);


  // Bindings live on the task (task.probeIds); no relation-table lookup.
  const relatedTaskIds = useMemo(() => {
    const set = new Set<string>();
    taskList.forEach((task: any) => {
      if ((Array.isArray(task?.probeIds) ? task.probeIds : []).some((id: any) => String(id) === selectedProbeId)) {
        set.add(String(task.id));
      }
    });
    return set;
  }, [taskList, selectedProbeId]);

  const probeTasks = useMemo(() => {
    return taskList
      .filter((task: any) => relatedTaskIds.has(String(task?.id)))
      .sort((a: any, b: any) => {
        const typeA = normalizeTaskType(a?.taskType);
        const typeB = normalizeTaskType(b?.taskType);
        const orderA = TASK_TYPE_ORDER.indexOf(typeA as any);
        const orderB = TASK_TYPE_ORDER.indexOf(typeB as any);
        const normalizedOrderA = orderA === -1 ? Number.MAX_SAFE_INTEGER : orderA;
        const normalizedOrderB = orderB === -1 ? Number.MAX_SAFE_INTEGER : orderB;
        if (normalizedOrderA !== normalizedOrderB) {
          return normalizedOrderA - normalizedOrderB;
        }
        return String(a?.name || "").localeCompare(String(b?.name || ""), "zh-CN");
      });
  }, [relatedTaskIds, taskList]);

  const taskTypeOptions = useMemo(() => {
    const set = new Set<string>();
    probeTasks.forEach((task: any) => {
      const type = normalizeTaskType(task?.taskType);
      if (type) set.add(type);
    });
    const ordered = TASK_TYPE_ORDER.filter((type) => set.has(type));
    const extra = Array.from(set)
      .filter((type) => !TASK_TYPE_ORDER.includes(type as any))
      .sort();
    return [...ordered, ...extra];
  }, [probeTasks]);

  const isLoading = tasksLoading || probesLoading;
  useEffect(() => {
    if (!isLoading && typeFilter !== "all" && !taskTypeOptions.includes(typeFilter)) {
      setTypeFilter("all");
    }
  }, [isLoading, taskTypeOptions, typeFilter]);

  const filteredTasks = useMemo(() => {
    return probeTasks.filter((task: any) => {
      const taskName = String(task?.name || "").toLowerCase();
      const target = String(getTaskTarget(task) || "").toLowerCase();
      const matchesSearch =
        !deferredSearchText ||
        taskName.includes(deferredSearchText) ||
        target.includes(deferredSearchText);
      const matchesType =
        typeFilter === "all" || normalizeTaskType(task?.taskType) === typeFilter;
      return matchesSearch && matchesType;
    });
  }, [deferredSearchText, probeTasks, typeFilter]);

  const { visible, register } = useVisibleIds();
  const sparklines = useTaskSparklines(visible, {
    scope: isTenant ? "tenant" : "admin",
    isTenant,
    hours: getTimeRangeHours(timeRange),
    probeId: selectedProbeId || undefined,
  });
  const openTask = useCallback(
    (taskId: number) => navigate({ to: `${routePrefix}/task-detail` as any, search: { id: taskId } as any }),
    [navigate, routePrefix],
  );

  const handleRefresh = async () => {
    await Promise.all([refetchTasks(), refetchProbes(), sparklines.refetch()]);
  };

  return (
    <div className="page-shell overflow-hidden">
      <div className="page-header shrink-0 gap-3">
        <h2 className="page-title shrink-0 leading-9">{t("probeOverview.title")}</h2>

        <div className="page-toolbar min-w-0 flex-1 justify-end gap-3">
          {isAdmin && <TenantFilter language="en-US" value={tenantId} onChange={setTenantId} />}
          <Select
            value={selectedProbeId}
            onValueChange={(value) =>
              navigate({
                to: `${routePrefix}/probe-overview` as any,
                search: { probeId: value } as any,
              })
            }
            disabled={probeList.length === 0}
          >
            <SelectTrigger className="h-9 w-[240px]">
              <SelectValue placeholder={t("probeOverview.selectProbe")} />
            </SelectTrigger>
            <SelectContent>
              {probeList.map((probe: any) => {
                const probeId = String(probe?.id ?? "");
                return (
                  <SelectItem key={probeId} value={probeId}>
                    {getProbeName(probe, probeId)}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>

          <div className="relative min-w-[200px] flex-1 md:max-w-[280px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={t("probeOverview.searchTask")}
              className="h-9 pl-9"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="h-9 w-[140px]">
              <SelectValue placeholder={t("probeOverview.typeFilter")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("probeOverview.allTypes")}</SelectItem>
              {taskTypeOptions.map((type) => (
                <SelectItem key={type} value={type}>
                  {getTaskTypeLabel(type)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={timeRange}
            onValueChange={(value: "1h" | "6h" | "24h") => setTimeRange(value)}
          >
            <SelectTrigger className="h-9 w-[120px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1h">{t("probeOverview.1h")}</SelectItem>
              <SelectItem value="6h">{t("probeOverview.6h")}</SelectItem>
              <SelectItem value="24h">{t("probeOverview.24h")}</SelectItem>
            </SelectContent>
          </Select>

          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 px-3"
            onClick={handleRefresh}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("probeOverview.refresh")}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <ScrollArea className="h-full pr-4">
          {isLoading ? (
            <div className="flex h-64 items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : !selectedProbeId ? (
            <Card className="flex h-64 flex-col items-center justify-center border-dashed p-8 text-center">
              <Cpu className="mb-4 h-10 w-10 text-muted-foreground" />
              <h3 className="text-lg font-medium text-foreground">
                {t("probeOverview.noProbe")}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("probeOverview.noProbeDesc")}
              </p>
            </Card>
          ) : filteredTasks.length === 0 ? (
            <Card className="flex h-64 flex-col items-center justify-center border-dashed p-8 text-center">
              <Activity className="mb-4 h-10 w-10 text-muted-foreground" />
              <h3 className="text-lg font-medium text-foreground">
                {t("probeOverview.noTask")}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("probeOverview.noTaskDesc")}
              </p>
            </Card>
          ) : (
            <div className="grid auto-rows-max grid-cols-1 gap-4 pb-6 md:grid-cols-2 xl:grid-cols-3">
              {filteredTasks.map((task: any) => (
                <TaskSparklineCard
                  language="en-US"
                  key={task.id}
                  id={String(task.id)}
                  register={register}
                  title={task?.name || "-"}
                  badge={getTypeBadge(task?.taskType)}
                  points={sparklines.series[String(task.id)]}
                  isError={sparklines.isError}
                  hoursLabel={timeRange}
                  color={TASK_TYPE_META[normalizeTaskType(task?.taskType)]?.color}
                  isDark={isDark}
                  onOpen={() => openTask(task.id)}
                />
              ))}
            </div>
          )}
        </ScrollArea>
      </div>
    </div>
  );
}
