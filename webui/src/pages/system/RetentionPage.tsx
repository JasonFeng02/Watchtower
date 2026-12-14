import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Loader2, Play, RotateCw, Save } from "lucide-react";
import { toast } from "sonner";

import { apiGet, apiPost, apiPut } from "@/lib/api";
import { formatDateTime, stringifyJSON } from "@/lib/frontend-utils";
import { queryKeys } from "@/lib/queryKeys";
import {
  RETENTION_DAY_FIELDS,
  parseRetentionPolicyText,
  setRetentionDays,
  shortenedRetention,
  type RetentionShortening,
} from "@/lib/retention";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  const [pendingAction, setPendingAction] = useState<null | { kind: "save" | "apply"; shortened: RetentionShortening[] }>(null);

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: queryKeys.sys.retention(),
    queryFn: () => apiGet("/sys/retention"),
  });
  const statusQuery = useQuery({
    queryKey: queryKeys.sys.retentionStatus(),
    queryFn: () => apiGet("/sys/retention/status"),
    retry: false,
  });

  useEffect(() => {
    if (data && !loaded) {
      setPolicyText(stringifyJSON((data as any)?.policy || {}));
      setLoaded(true);
    }
  }, [data, loaded]);

  const parsed = useMemo(() => parseRetentionPolicyText(policyText), [policyText]);
  const policy = parsed.ok ? parsed.policy : undefined;
  const savedPolicy = (data as any)?.policy as Record<string, any> | undefined;
  const canSubmit = loaded && !isError && parsed.ok;
  const plans = Array.isArray((data as any)?.plans) ? (data as any).plans : [];
  const statusRows = Array.isArray((statusQuery.data as any)?.tables)
    ? (statusQuery.data as any).tables
    : Array.isArray((data as any)?.status?.tables)
      ? (data as any).status.tables
      : [];

  const saveMut = useMutation({
    mutationFn: (body: Record<string, any>) => apiPut("/sys/retention", body),
    onSuccess: (res, body) => {
      toast.success("保留策略已保存");
      qc.setQueryData(queryKeys.sys.retention(), res);
      setPolicyText(stringifyJSON((res as any)?.policy || body.policy));
    },
    onError: (err: any) => toast.error(err?.message || "保存失败"),
  });

  const applyMut = useMutation({
    mutationFn: (body: Record<string, any>) => apiPost("/sys/retention/apply", body),
    onSuccess: (res: any) => {
      if (Array.isArray(res?.errors) && res.errors.length > 0) {
        toast.warning(`保留策略部分应用失败：${res.errors.join("；")}`);
      } else {
        toast.success("保留策略已应用");
      }
      if (res?.policy) setPolicyText(stringifyJSON(res.policy));
      qc.invalidateQueries({ queryKey: queryKeys.sys.retention() });
      qc.invalidateQueries({ queryKey: queryKeys.sys.retentionStatus() });
    },
    onError: (err: any) => toast.error(err?.message || "应用失败"),
  });

  const run = (kind: "save" | "apply", confirmShorten: boolean) => {
    if (!canSubmit || !policy) return;
    if (kind === "save") saveMut.mutate({ policy, confirmShorten });
    else applyMut.mutate({ policy, save: true, confirmShorten });
  };

  const request = (kind: "save" | "apply") => {
    if (!canSubmit || !policy) return;
    const shortened = shortenedRetention(savedPolicy, policy);
    // Applying always rewrites table TTLs; ask before any apply and before a
    // save that shortens retention.
    if (kind === "apply" || shortened.length > 0) {
      setPendingAction({ kind, shortened });
      return;
    }
    run(kind, false);
  };

  const updatePolicyField = (key: string, value: string) => {
    if (!policy) return;
    const next = setRetentionDays(policy, key, value);
    if (next) setPolicyText(stringifyJSON(next));
  };

  const busy = saveMut.isPending || applyMut.isPending;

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
          <Button variant="outline" onClick={() => request("save")} disabled={busy || !canSubmit}>
            <Save className="mr-2 h-4 w-4" />
            保存
          </Button>
          <Button onClick={() => request("apply")} disabled={busy || !canSubmit}>
            <Play className="mr-2 h-4 w-4" />
            应用策略
          </Button>
        </div>
      </div>

      {isError && !loaded ? (
        <Card>
          <CardContent className="flex h-24 items-center justify-center text-sm text-destructive">
            保留策略加载失败，请刷新后重试；加载成功前禁止保存或应用。
          </CardContent>
        </Card>
      ) : null}

      <AlertDialog open={pendingAction !== null} onOpenChange={(open) => { if (!open) setPendingAction(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pendingAction?.kind === "apply" ? "确认应用保留策略" : "确认保存保留策略"}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                {pendingAction && pendingAction.shortened.length > 0 ? (
                  <>
                    <p className="text-destructive">以下数据的保留天数将缩短，应用后超出期限的历史数据会被 ClickHouse 永久删除，无法恢复：</p>
                    <ul className="list-disc pl-5">
                      {pendingAction.shortened.map((item) => (
                        <li key={item.key}>{item.label}：{item.from} 天 → {item.to} 天</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p>将按当前策略重写各数据表的 TTL。</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const action = pendingAction;
                setPendingAction(null);
                if (action) run(action.kind, true);
              }}
            >
              确认
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
                {RETENTION_DAY_FIELDS.map(([key, label]) => (
                  <div key={key} className="grid grid-cols-[120px_1fr] items-center gap-3">
                    <Label>{label}</Label>
                    <Input
                      type="number"
                      min={1}
                      value={policy?.[key] ?? ""}
                      disabled={!policy}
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
                  aria-invalid={!parsed.ok}
                />
                {loaded && !parsed.ok ? (
                  <p className="mt-2 text-xs text-destructive">{parsed.error}（修正前无法保存或应用）</p>
                ) : null}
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
