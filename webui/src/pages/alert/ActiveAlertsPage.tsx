import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { AlertTriangle, CheckCircle2, Loader2, RotateCw } from "lucide-react";
import { toast } from "sonner";

import { apiGet, apiPut } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function statusBadge(status: string) {
  if (status === "ack" || status === "acknowledged") return <Badge variant="secondary">已确认</Badge>;
  return <Badge variant="destructive">触发中</Badge>;
}

function isTaskRelatedAlert(row: any) {
  return (
    row?.objectType === "task" ||
    (Number(row?.taskId) > 0 &&
      String(row?.measurement || "").toLowerCase() !== "uptime")
  );
}

function isIPAMAlert(row: any) {
  return (
    row?.objectType === "ipamAsset" ||
    String(row?.measurement || "").toLowerCase() === "ipam"
  );
}

function alertObjectName(row: any) {
  if (row?.objectName) return row.objectName;
  if (isIPAMAlert(row)) return row.ipamIp || "IPAM资产";
  if (isTaskRelatedAlert(row)) return row.taskName || `任务#${row.taskId}`;
  return row.probeName || `探针#${row.probeId || "-"}`;
}

export function ActiveAlertsPage() {
  const qc = useQueryClient();
  const { isTenant, canWrite } = useWorkspace();
  const showActions = !isTenant || canWrite;
  const {
    data = [],
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["alerts-active", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/ops/active-alerts" : "/alerts/active"),
    refetchInterval: 15000,
  });
  const { data: tenantTasks = [] } = useQuery({
    queryKey: ["tasks", "tenant"],
    queryFn: () => apiGet<any[]>("/tenant/tasks"),
    enabled: isTenant,
  });
  const { data: tenantProbes = [] } = useQuery({
    queryKey: ["probes", "tenant"],
    queryFn: () => apiGet<any[]>("/tenant/probes"),
    enabled: isTenant,
  });
  const taskNameMap = new Map((Array.isArray(tenantTasks) ? tenantTasks : []).map((t: any) => [Number(t.id), t.name]));
  const probeNameMap = new Map((Array.isArray(tenantProbes) ? tenantProbes : []).map((p: any) => [Number(p.id), p.name]));

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiPut(isTenant ? `/tenant/ops/alert-records/${id}` : `/alerts/${id}`, { status }),
    onSuccess: () => {
      toast.success("告警状态已更新");
      qc.invalidateQueries({ queryKey: ["alerts-active"] });
      qc.invalidateQueries({ queryKey: ["alerts"] });
    },
    onError: (err: any) => toast.error(err?.message || "状态更新失败"),
  });

  const rows = Array.isArray(data) ? data : [];

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">活跃告警</h2>
        </div>
        <Button variant="outline" size="icon" onClick={() => refetch()}>
          <RotateCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
        </Button>
      </div>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[190px]">最近触发</TableHead>
              <TableHead>规则</TableHead>
              <TableHead>关联对象</TableHead>
              <TableHead>探针</TableHead>
              <TableHead>级别</TableHead>
              <TableHead>状态</TableHead>
              <TableHead className="text-right">次数</TableHead>
              {showActions && <TableHead className="w-[180px] text-right">处理</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell
                  colSpan={showActions ? 8 : 7}
                  className="h-32 text-center text-muted-foreground"
                >
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={showActions ? 8 : 7}
                  className="h-32 text-center text-muted-foreground"
                >
                  暂无活跃告警
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row: any) => (
                <TableRow key={row.id || row.dataId}>
                  <TableCell className="text-muted-foreground">
                    {dayjs(row.updatedAt || row.createdAt || row.timestamp).format("YYYY-MM-DD HH:mm:ss")}
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{row.alertRule || row.name || "-"}</div>
                    <div className="text-xs text-muted-foreground">
                      {isTenant
                        ? row.note || (row.policyId ? `policy #${row.policyId}` : "连续失败告警")
                        : `${row.measurement || "-"} / policy #${row.alertPolicyId}`}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">
                      {isTenant
                        ? taskNameMap.get(Number(row.taskId)) || alertObjectName(row)
                        : alertObjectName(row)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {isIPAMAlert(row)
                        ? row.ipamSubnetName
                          ? `子网 ${row.ipamSubnetName}`
                          : "IPAM资产"
                        : isTaskRelatedAlert(row)
                        ? `任务 ID ${row.taskId}`
                        : Number(row.probeId) > 0
                          ? `探针 ID ${row.probeId}`
                          : "系统事件"}
                    </div>
                  </TableCell>
                  <TableCell>
                    {probeNameMap.get(Number(row.probeId)) || row.probeName || `探针#${row.probeId || "-"}`}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        row.level === "critical" ? "destructive" : "outline"
                      }
                    >
                      <AlertTriangle className="mr-1 h-3 w-3" />
                      {row.level || "warning"}
                    </Badge>
                  </TableCell>
                  <TableCell>{statusBadge(row.status)}</TableCell>
                  <TableCell className="text-right font-mono">
                    {row.eventCount || 1}
                  </TableCell>
                  {showActions && (
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        {(!isTenant || row.status === "firing") && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={updateStatus.isPending}
                            onClick={() =>
                              updateStatus.mutate({
                                id: row.id,
                                status: isTenant ? "acknowledged" : "ack",
                              })
                            }
                          >
                            确认
                          </Button>
                        )}
                        {(!isTenant || row.status !== "recovered") && (
                          <Button
                            size="sm"
                            disabled={updateStatus.isPending}
                            onClick={() =>
                              updateStatus.mutate({
                                id: row.id,
                                status: isTenant ? "recovered" : "resolved",
                              })
                            }
                          >
                            <CheckCircle2 className="mr-1 h-4 w-4" />
                            恢复
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
