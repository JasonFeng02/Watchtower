import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import dayjs from "dayjs";
import { Activity, ArrowLeft, Loader2, RefreshCw, Server } from "lucide-react";
import { toast } from "sonner";

import { apiGet, apiPost } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function ProbeDiagnosticsPage() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as any;
  const probeId = Number(search?.probeId || 0);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["probe-diagnostics", probeId],
    queryFn: () => apiGet(`/prober/${probeId}/diagnostics`),
    enabled: probeId > 0,
    refetchInterval: 10000,
  });

  const notifyMut = useMutation({
    mutationFn: () => apiPost(`/prober/${probeId}/notify`, { type: "notifySyncTasks" }),
    onSuccess: () => toast.success("同步通知已发送"),
    onError: (err: any) => toast.error(err?.message || "通知失败"),
  });

  const probe = (data as any)?.probe || {};
  const status = (data as any)?.status || {};
  const taskSync = (data as any)?.taskSync || {};
  const tasks = Array.isArray(taskSync.tasks) ? taskSync.tasks : [];
  const nats = (data as any)?.nats || {};

  if (!probeId) {
    return (
      <div className="page-shell">
        <Card className="flex h-40 flex-col items-center justify-center gap-3 text-muted-foreground">
          <div>请从探针管理页进入诊断详情</div>
          <Button variant="outline" onClick={() => navigate({ to: "/prober" })}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            返回探针管理
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="page-shell">
      <div className="page-header">
        <div className="flex min-w-0 items-start gap-3">
          <Button variant="outline" size="icon" onClick={() => navigate({ to: "/prober" })}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <h2 className="page-title">探针诊断</h2>
            <p className="text-sm text-muted-foreground">
              {probe.name || `探针#${probeId}`} 的心跳、任务同步和 OTA 状态
            </p>
          </div>
        </div>
        <div className="page-toolbar">
          <Button variant="outline" onClick={() => notifyMut.mutate()} disabled={notifyMut.isPending}>
            <RefreshCw className="mr-2 h-4 w-4" />
            通知同步
          </Button>
          <Button variant="outline" size="icon" onClick={() => refetch()}>
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Card className="flex h-40 items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">在线状态</CardTitle>
              </CardHeader>
              <CardContent>
                <Badge variant={status.state === "online" ? "default" : "destructive"}>
                  {status.state === "online" ? "在线" : "离线"}
                </Badge>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">最后心跳</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                {status.latestSeenAt ? dayjs(status.latestSeenAt).format("YYYY-MM-DD HH:mm:ss") : "-"}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">NATS</CardTitle>
              </CardHeader>
              <CardContent>
                <Badge variant={nats.connected ? "default" : "destructive"}>
                  {nats.connected ? "已连接" : "未连接"}
                </Badge>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">任务数</CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-semibold">{taskSync.scheduledTaskCount || 0}</CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Server className="h-4 w-4" /> 基础信息
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between gap-4"><span className="text-muted-foreground">版本</span><span>{probe.version || "-"}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted-foreground">IP</span><span className="font-mono">{probe.customIp || probe.ip || "-"}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted-foreground">离线阈值</span><span>{status.offlineThresholdSecond || 180}s</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted-foreground">配置版本</span><span className="truncate text-right">{taskSync.expectedConfigVersion || "-"}</span></div>
              </CardContent>
            </Card>

            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>任务</TableHead>
                    <TableHead>类型</TableHead>
                    <TableHead>模式</TableHead>
                    <TableHead>启用</TableHead>
                    <TableHead>更新</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tasks.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                        暂无关联任务
                      </TableCell>
                    </TableRow>
                  ) : (
                    tasks.map((task: any) => (
                      <TableRow key={task.relationId}>
                        <TableCell className="font-medium">{task.name}</TableCell>
                        <TableCell><Badge variant="outline">{task.taskType}</Badge></TableCell>
                        <TableCell>{task.mode}</TableCell>
                        <TableCell>{task.enabled ? "是" : "否"}</TableCell>
                        <TableCell>{dayjs(task.updatedAt).format("YYYY-MM-DD HH:mm:ss")}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4" /> 心跳元数据
              </CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs">
                {JSON.stringify(status.heartbeatMeta || {}, null, 2)}
              </pre>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
