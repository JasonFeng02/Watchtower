import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Download,
  FileJson,
  Loader2,
  Play,
  Search,
  ServerCog,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { apiGet, apiPost } from "@/lib/api";
import { formatDateTime } from "@/lib/frontend-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const API_BASE = (import.meta as any).env.VITE_API_BASE || "/api/v1";

function statusBadge(status: string) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "pass" || normalized === "ok") {
    return <Badge className="bg-emerald-500/15 text-emerald-700">通过</Badge>;
  }
  if (normalized === "warning") {
    return <Badge className="bg-amber-500/15 text-amber-700">预警</Badge>;
  }
  if (normalized === "fail" || normalized === "error") {
    return <Badge variant="destructive">失败</Badge>;
  }
  return <Badge variant="secondary">{status || "-"}</Badge>;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function exportDiagnosticBundle(targetType: string, targetId: string) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = localStorage.getItem("wt_token");
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/diagnostics/export`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      targetType,
      id: targetType === "system" ? 0 : Number(targetId || 0),
      limit: 100,
    }),
  });
  if (!res.ok) {
    throw new Error((await res.text()) || `HTTP ${res.status}`);
  }
  const disposition = res.headers.get("Content-Disposition") || "";
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename =
    match?.[1] ||
    `diagnostic-${targetType}-${targetId || "system"}-${Date.now()}.json`;
  downloadBlob(await res.blob(), filename);
}

export function DiagnosticsPage() {
  const [targetType, setTargetType] = useState("system");
  const [targetId, setTargetId] = useState("");
  const [report, setReport] = useState<any>(null);
  const [taskType, setTaskType] = useState("ping");
  const [target, setTarget] = useState("");
  const [timeout, setTimeoutValue] = useState("10");
  const [selectedProbeIds, setSelectedProbeIds] = useState<number[]>([]);
  const [dispatchKey, setDispatchKey] = useState("");
  const [expectedResultCount, setExpectedResultCount] = useState(0);
  const [resultsComplete, setResultsComplete] = useState(false);

  const { data: probes = [] } = useQuery({
    queryKey: ["diagnostics-probes"],
    queryFn: () => apiGet("/prober"),
  });
  const { data: tasks = [] } = useQuery({
    queryKey: ["diagnostics-tasks"],
    queryFn: () => apiGet("/tasks"),
  });
  const { data: results = [], isFetching: resultsFetching } = useQuery({
    queryKey: ["diagnostics-results", dispatchKey],
    queryFn: () => apiGet(`/tasks/onetime/results/${dispatchKey}`),
    enabled: !!dispatchKey,
    refetchInterval: dispatchKey && !resultsComplete ? 3000 : false,
  });

  const runMut = useMutation({
    mutationFn: () =>
      targetType === "system"
        ? apiGet("/diagnostics/system")
        : apiPost("/diagnostics/run", {
            targetType,
            id: Number(targetId),
          }),
    onSuccess: (data) => {
      setReport(data);
      toast.success("诊断完成");
    },
    onError: (err: any) => toast.error(err?.message || "诊断失败"),
  });

  const exportMut = useMutation({
    mutationFn: () => exportDiagnosticBundle(targetType, targetId),
    onSuccess: () => toast.success("诊断包已导出"),
    onError: (err: any) => toast.error(err?.message || "导出失败"),
  });

  const dispatchMut = useMutation({
    mutationFn: () =>
      apiPost("/diagnostics/dispatch", {
        taskType,
        target,
        timeout: Number(timeout) || 10,
        probeIds: selectedProbeIds,
      }),
    onSuccess: (data: any) => {
      toast.success("诊断任务已下发");
      setDispatchKey(data?.dispatchKey || "");
      setExpectedResultCount(Number(data?.dispatched) || selectedProbeIds.length);
      setResultsComplete(false);
    },
    onError: (err: any) => toast.error(err?.message || "诊断下发失败"),
  });

  const probeRows = Array.isArray(probes) ? probes : [];
  const taskRows = Array.isArray(tasks) ? tasks : [];
  const resultRows = Array.isArray(results) ? results : [];
  const checks = Array.isArray(report?.checks) ? report.checks : [];
  const passCount = checks.filter((item: any) => item.status === "pass").length;
  const warningCount = checks.filter(
    (item: any) => item.status === "warning",
  ).length;
  const failCount = checks.filter((item: any) => item.status === "fail").length;
  const selectedTargetName = useMemo(() => {
    if (targetType === "task") {
      return taskRows.find((item: any) => String(item.id) === targetId)?.name;
    }
    if (targetType === "probe") {
      return probeRows.find((item: any) => String(item.id) === targetId)?.name;
    }
    return "系统";
  }, [probeRows, targetId, targetType, taskRows]);

  useEffect(() => {
    if (!dispatchKey || expectedResultCount <= 0) {
      setResultsComplete(false);
      return;
    }
    setResultsComplete(
      resultRows.length >= expectedResultCount &&
        resultRows.every((row: any) => row?.raw),
    );
  }, [dispatchKey, expectedResultCount, resultRows]);

  const toggleProbe = (id: number, checked: boolean) => {
    setSelectedProbeIds((prev) => {
      const set = new Set(prev);
      if (checked) set.add(id);
      else set.delete(id);
      return Array.from(set);
    });
  };

  const runDisabled =
    runMut.isPending || (targetType !== "system" && !Number(targetId || 0));

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">诊断工作台</h2>
        </div>
      </div>

      <Tabs defaultValue="report">
        <TabsList>
          <TabsTrigger value="report">对象诊断</TabsTrigger>
          <TabsTrigger value="dispatch">快捷探测</TabsTrigger>
        </TabsList>

        <TabsContent value="report" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ServerCog className="h-4 w-4" />
                  诊断对象
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2">
                  <Label>对象类型</Label>
                  <Select
                    value={targetType}
                    onValueChange={(value) => {
                      setTargetType(value);
                      setTargetId("");
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="system">系统</SelectItem>
                      <SelectItem value="task">任务</SelectItem>
                      <SelectItem value="probe">探针</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {targetType !== "system" ? (
                  <div className="grid gap-2">
                    <Label>{targetType === "task" ? "任务" : "探针"}</Label>
                    <Select value={targetId} onValueChange={setTargetId}>
                      <SelectTrigger>
                        <SelectValue placeholder="选择对象" />
                      </SelectTrigger>
                      <SelectContent>
                        {(targetType === "task" ? taskRows : probeRows).map(
                          (item: any) => (
                            <SelectItem key={item.id} value={String(item.id)}>
                              {item.name || `#${item.id}`}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
                <div className="grid grid-cols-2 gap-2">
                  <Button disabled={runDisabled} onClick={() => runMut.mutate()}>
                    {runMut.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="mr-2 h-4 w-4" />
                    )}
                    运行诊断
                  </Button>
                  <Button
                    variant="outline"
                    disabled={exportMut.isPending}
                    onClick={() => exportMut.mutate()}
                  >
                    {exportMut.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="mr-2 h-4 w-4" />
                    )}
                    导出包
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-base">
                  <span>{selectedTargetName || "-"}</span>
                  {report ? statusBadge(report.status) : <Badge variant="secondary">未运行</Badge>}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {report ? (
                  <div className="grid gap-3 md:grid-cols-4">
                    <div className="rounded-md border p-3">
                      <div className="text-xs text-muted-foreground">生成时间</div>
                      <div className="mt-1 text-sm">
                        {formatDateTime(report.createdAt)}
                      </div>
                    </div>
                    <div className="rounded-md border p-3">
                      <div className="text-xs text-muted-foreground">Pass</div>
                      <div className="mt-1 text-lg font-semibold">{passCount}</div>
                    </div>
                    <div className="rounded-md border p-3">
                      <div className="text-xs text-muted-foreground">Warning</div>
                      <div className="mt-1 text-lg font-semibold">{warningCount}</div>
                    </div>
                    <div className="rounded-md border p-3">
                      <div className="text-xs text-muted-foreground">Fail</div>
                      <div className="mt-1 text-lg font-semibold">{failCount}</div>
                    </div>
                  </div>
                ) : (
                  <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">
                    选择对象后运行诊断
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>检查项</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>证据</TableHead>
                  <TableHead>建议操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!report ? (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="h-32 text-center text-muted-foreground"
                    >
                      暂无诊断报告
                    </TableCell>
                  </TableRow>
                ) : checks.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="h-32 text-center text-muted-foreground"
                    >
                      报告中没有检查项
                    </TableCell>
                  </TableRow>
                ) : (
                  checks.map((check: any, index: number) => (
                    <TableRow key={`${check.name}-${index}`}>
                      <TableCell className="font-medium">{check.name}</TableCell>
                      <TableCell>{statusBadge(check.status)}</TableCell>
                      <TableCell className="max-w-[420px] truncate font-mono text-xs">
                        {check.evidence ? JSON.stringify(check.evidence) : "-"}
                      </TableCell>
                      <TableCell className="max-w-[360px] text-sm text-muted-foreground">
                        {check.userAction || check.adminAction || "-"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>

          {report?.panels ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileJson className="h-4 w-4" />
                  系统面板
                </CardTitle>
              </CardHeader>
              <CardContent>
                <pre className="max-h-[360px] overflow-auto rounded-md bg-muted p-3 text-xs">
                  {JSON.stringify(report.panels, null, 2)}
                </pre>
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        <TabsContent value="dispatch" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">快捷探测参数</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2">
                  <Label>类型</Label>
                  <Select value={taskType} onValueChange={setTaskType}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ping">Ping</SelectItem>
                      <SelectItem value="http">HTTP</SelectItem>
                      <SelectItem value="websocket">WebSocket</SelectItem>
                      <SelectItem value="dns">DNS</SelectItem>
                      <SelectItem value="mtr">MTR</SelectItem>
                      <SelectItem value="cert">Cert</SelectItem>
                      <SelectItem value="filedownload">FileDownload</SelectItem>
                      <SelectItem value="webspeedtest">WebSpeedTest</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>目标</Label>
                  <Input
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    placeholder={taskType === "websocket" ? "wss://example.com/ws" : "example.com 或 https://example.com"}
                  />
                </div>
                <div className="grid gap-2">
                  <Label>超时秒数</Label>
                  <Input
                    type="number"
                    min={1}
                    max={120}
                    value={timeout}
                    onChange={(e) => setTimeoutValue(e.target.value)}
                  />
                </div>
                <Button
                  className="w-full"
                  disabled={
                    !target.trim() ||
                    selectedProbeIds.length === 0 ||
                    dispatchMut.isPending
                  }
                  onClick={() => dispatchMut.mutate()}
                >
                  {dispatchMut.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="mr-2 h-4 w-4" />
                  )}
                  发起快捷诊断
                </Button>
              </CardContent>
            </Card>

            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12"></TableHead>
                    <TableHead>探针</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>IP</TableHead>
                    <TableHead>版本</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {probeRows.map((probe: any) => (
                    <TableRow key={probe.id}>
                      <TableCell>
                        <Checkbox
                          checked={selectedProbeIds.includes(probe.id)}
                          onCheckedChange={(checked) =>
                            toggleProbe(probe.id, checked === true)
                          }
                        />
                      </TableCell>
                      <TableCell className="font-medium">{probe.name}</TableCell>
                      <TableCell>{probe.status || "-"}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {probe.ip || "-"}
                      </TableCell>
                      <TableCell>{probe.version || "-"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">快捷探测结果</CardTitle>
              {resultsFetching ? (
                <Search className="h-4 w-4 animate-pulse text-muted-foreground" />
              ) : null}
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>探针 ID</TableHead>
                  <TableHead>调度 ID</TableHead>
                  <TableHead>记录时间</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>结果</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!dispatchKey ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="h-24 text-center text-muted-foreground"
                    >
                      下发诊断后显示结果
                    </TableCell>
                  </TableRow>
                ) : resultRows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="h-24 text-center text-muted-foreground"
                    >
                      等待探针回传结果
                    </TableCell>
                  </TableRow>
                ) : (
                  resultRows.map((row: any) => (
                    <TableRow key={row.id}>
                      <TableCell>{row.probeId}</TableCell>
                      <TableCell>{row.dispatchId}</TableCell>
                      <TableCell>
                        {row.finishedAt || row.updatedAt || "-"}
                      </TableCell>
                      <TableCell>
                        {row.status === "finished" ? "已完成" : "已下发"}
                      </TableCell>
                      <TableCell className="max-w-[420px] truncate">
                        {row.raw ? (
                          <span title={JSON.stringify(row.raw)}>
                            {row.success ? "成功" : "失败"} / code{" "}
                            {row.raw.resultCode ?? "-"}
                            {row.raw.errMsg ? ` / ${row.raw.errMsg}` : ""}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">
                            等待指标入库
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
