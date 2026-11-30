import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Loader2, Play, RotateCw, Save } from "lucide-react";
import { toast } from "sonner";

import { apiGet, apiPost, apiPut } from "@/lib/api";
import { formatDateTime, parseJSONSafe, stringifyJSON } from "@/lib/frontend-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

function bytes(value: unknown) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = n;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
}

function categoryLabel(value: unknown) {
  switch (String(value || "")) {
    case "raw_metric":
      return "原始拨测指标";
    case "minute_rollup":
      return "分钟汇总指标";
    case "health_score":
      return "健康评分";
    case "alert_log":
      return "告警流水";
    case "action_log":
      return "动作流水";
    case "quarantine":
      return "异常指标隔离";
    default:
      return String(value || "-");
  }
}

function dataDomain(row: any) {
  const category = String(row?.category || "");
  const table = String(row?.table || "");
  if (category === "health_score") {
    return table.includes("overview") ? "整网健康评分" : "站点健康评分";
  }
  if (category === "alert_log" || category === "action_log" || category === "quarantine") {
    return categoryLabel(category);
  }
  const measurement = table
    .replace(/_task_minute$/, "")
    .replace(/_task$/, "")
    .replace(/_/g, " ")
    .toUpperCase();
  return measurement ? `${measurement} ${categoryLabel(category)}` : categoryLabel(category);
}

export function RetentionPage() {
  const qc = useQueryClient();
  const [policyText, setPolicyText] = useState("");
  const [loaded, setLoaded] = useState(false);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["retention-policy"],
    queryFn: () => apiGet("/sys/retention"),
  });
  const statusQuery = useQuery({
    queryKey: ["retention-status"],
    queryFn: () => apiGet("/sys/retention/status"),
    retry: false,
  });

  useEffect(() => {
    if (data && !loaded) {
      setPolicyText(stringifyJSON((data as any)?.policy || {}));
      setLoaded(true);
    }
  }, [data, loaded]);

  const policy = parseJSONSafe<any>(policyText, {});
  const plans = Array.isArray((data as any)?.plans) ? (data as any).plans : [];
  const statusRows = Array.isArray((statusQuery.data as any)?.tables)
    ? (statusQuery.data as any).tables
    : Array.isArray((data as any)?.status?.tables)
      ? (data as any).status.tables
      : [];

  const saveMut = useMutation({
    mutationFn: () => apiPut("/sys/retention", { policy }),
    onSuccess: (res) => {
      toast.success("保留策略已保存");
      qc.setQueryData(["retention-policy"], res);
      setPolicyText(stringifyJSON((res as any)?.policy || policy));
    },
    onError: (err: any) => toast.error(err?.message || "保存失败"),
  });

  const applyMut = useMutation({
    mutationFn: () => apiPost("/sys/retention/apply", { policy, save: true }),
    onSuccess: () => {
      toast.success("保留策略已应用");
      qc.invalidateQueries({ queryKey: ["retention-policy"] });
      qc.invalidateQueries({ queryKey: ["retention-status"] });
    },
    onError: (err: any) => toast.error(err?.message || "应用失败"),
  });

  const updatePolicyField = (key: string, value: string) => {
    const next = { ...policy, [key]: Number(value || 0) };
    setPolicyText(stringifyJSON(next));
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">数据保留与容量</h2>
        </div>
        <div className="page-toolbar">
          <Button variant="outline" size="icon" onClick={() => { refetch(); statusQuery.refetch(); }}>
            <RotateCw className={`h-4 w-4 ${isFetching || statusQuery.isFetching ? "animate-spin" : ""}`} />
          </Button>
          <Button variant="outline" onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
            <Save className="mr-2 h-4 w-4" />
            保存
          </Button>
          <Button onClick={() => applyMut.mutate()} disabled={applyMut.isPending}>
            <Play className="mr-2 h-4 w-4" />
            应用策略
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Card>
          <CardContent className="flex h-48 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin" />
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[420px_1fr]">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Database className="h-4 w-4" />
                  基础保留天数
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                {[
                  ["rawMetricDays", "原始指标"],
                  ["minuteRollupDays", "分钟汇总"],
                  ["healthScoreDays", "健康分"],
                  ["alertLogDays", "告警流水"],
                  ["actionLogDays", "动作流水"],
                  ["quarantineDays", "异常指标隔离"],
                ].map(([key, label]) => (
                  <div key={key} className="grid grid-cols-[120px_1fr] items-center gap-3">
                    <Label>{label}</Label>
                    <Input
                      type="number"
                      min={1}
                      value={policy?.[key] ?? ""}
                      onChange={(e) => updatePolicyField(key, e.target.value)}
                    />
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">策略明细</CardTitle>
              </CardHeader>
              <CardContent>
                <Textarea
                  className="min-h-[310px] font-mono text-xs"
                  value={policyText}
                  onChange={(e) => setPolicyText(e.target.value)}
                />
              </CardContent>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>数据域</TableHead>
                  <TableHead>类别</TableHead>
                  <TableHead>保留天数</TableHead>
                  <TableHead>活跃分区</TableHead>
                  <TableHead>记录数</TableHead>
                  <TableHead>磁盘</TableHead>
                  <TableHead>时间范围</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(statusQuery.isLoading && statusRows.length === 0) ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-32 text-center">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : statusRows.length > 0 ? (
                  statusRows.map((row: any) => (
                    <TableRow key={row.table}>
                      <TableCell className="font-medium">{dataDomain(row)}</TableCell>
                      <TableCell><Badge variant="outline">{categoryLabel(row.category)}</Badge></TableCell>
                      <TableCell>{row.days}</TableCell>
                      <TableCell>{row.activeParts ?? "-"}</TableCell>
                      <TableCell>{row.rows ?? "-"}</TableCell>
                      <TableCell>{bytes(row.bytesOnDisk)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTime(row.oldest)} - {formatDateTime(row.newest)}
                      </TableCell>
                    </TableRow>
                  ))
                ) : plans.length > 0 ? (
                  plans.map((row: any) => (
                    <TableRow key={row.table}>
                      <TableCell className="font-medium">{dataDomain(row)}</TableCell>
                      <TableCell><Badge variant="outline">{categoryLabel(row.category)}</Badge></TableCell>
                      <TableCell>{row.days}</TableCell>
                      <TableCell colSpan={4} className="text-xs text-muted-foreground">待应用</TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                      暂无保留计划
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}
