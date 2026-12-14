import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCw, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { apiGet, apiPut } from "@/lib/api";
import { queryKeys } from "@/lib/queryKeys";
import {
  buildSecurityForm,
  buildSecurityPatch,
  validateSecurityForm,
  type SecurityForm,
} from "@/lib/securityPolicy";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

export function SecurityPolicyPage() {
  const qc = useQueryClient();
  const [form, setForm] = useState<SecurityForm | null>(null);
  const [baseline, setBaseline] = useState<SecurityForm | null>(null);

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: queryKeys.sys.securityPolicy(),
    queryFn: () => apiGet("/security/policies"),
  });

  useEffect(() => {
    if (data && !form) {
      const next = buildSecurityForm(data);
      setForm(next);
      setBaseline(next);
    }
  }, [data, form]);

  const loaded = form !== null && baseline !== null;
  const fieldErrors = useMemo(() => (form ? validateSecurityForm(form) : {}), [form]);
  const patch = useMemo(() => {
    if (!form || !baseline) return null;
    try {
      return buildSecurityPatch(form, baseline);
    } catch {
      return null;
    }
  }, [form, baseline]);
  const dirty = !!patch && Object.keys(patch).length > 0;
  const canSave = loaded && !isError && !!patch && dirty;

  const saveMut = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiPut("/security/policies", body),
    onSuccess: (next) => {
      toast.success("安全策略已更新");
      qc.setQueryData(queryKeys.sys.securityPolicy(), next);
      const nextForm = buildSecurityForm(next);
      setForm(nextForm);
      setBaseline(nextForm);
    },
    onError: (err: any) => toast.error(err?.message || "保存失败"),
  });

  const resetFromServer = () => {
    if (!data) return;
    const next = buildSecurityForm(data);
    setForm(next);
    setBaseline(next);
  };

  const update = (partial: Partial<SecurityForm>) => setForm((prev) => (prev ? { ...prev, ...partial } : prev));
  const view = form ?? buildSecurityForm(undefined);
  const pluginCount = (() => {
    try {
      const parsed = JSON.parse(view.probePlugins);
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  })();

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">安全治理</h2>
        </div>
        <div className="page-toolbar">
          <Badge variant="secondary">{pluginCount} 个插件清单</Badge>
          <Button variant="outline" size="icon" onClick={() => refetch()}>
            <RotateCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
          <Button variant="outline" onClick={resetFromServer} disabled={!data}>重置</Button>
          <Button
            onClick={() => patch && saveMut.mutate(patch)}
            disabled={saveMut.isPending || !canSave}
            title={!loaded || isError ? "策略未成功加载，禁止保存" : !patch ? "请先修正 JSON 错误" : !dirty ? "没有改动" : undefined}
          >
            <Save className="mr-2 h-4 w-4" />
            {saveMut.isPending ? "保存中..." : "保存策略"}
          </Button>
        </div>
      </div>

      {isError ? (
        <Card>
          <CardContent className="flex h-24 items-center justify-center text-sm text-destructive">
            安全策略加载失败：{(error as any)?.message || "未知错误"}。加载成功前禁止保存。
          </CardContent>
        </Card>
      ) : null}

      {isLoading || (!loaded && !isError) ? (
        <Card>
          <CardContent className="flex h-48 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin" />
          </CardContent>
        </Card>
      ) : !loaded ? null : (
        <Tabs defaultValue="network">
          <TabsList>
            <TabsTrigger value="network">访问治理</TabsTrigger>
            <TabsTrigger value="secret">密钥引用</TabsTrigger>
            <TabsTrigger value="plugins">插件</TabsTrigger>
            <TabsTrigger value="telemetry">遥测导出</TabsTrigger>
          </TabsList>

          <TabsContent value="network">
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ShieldCheck className="h-4 w-4" />
                    管理端 API CIDR
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-2">
                    <Label>允许访问的 CIDR（逗号或换行）</Label>
                    <Textarea value={view.apiCidrAllow} onChange={(e) => update({ apiCidrAllow: e.target.value })} />
                  </div>
                  <div className="grid gap-2">
                    <Label>拒绝访问的 CIDR（逗号或换行）</Label>
                    <Textarea value={view.apiCidrDeny} onChange={(e) => update({ apiCidrDeny: e.target.value })} />
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">任务目标访问策略</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center gap-2">
                    <Switch checked={view.targetAccessEnabled} onCheckedChange={(targetAccessEnabled) => update({ targetAccessEnabled })} />
                    <Label>启用目标访问校验</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={view.targetAllowPrivate} onCheckedChange={(targetAllowPrivate) => update({ targetAllowPrivate })} />
                    <Label>允许私网目标</Label>
                  </div>
                  <div className="grid gap-2">
                    <Label>目标允许 CIDR</Label>
                    <Textarea value={view.targetCidrAllow} onChange={(e) => update({ targetCidrAllow: e.target.value })} />
                  </div>
                  <div className="grid gap-2">
                    <Label>目标拒绝 CIDR</Label>
                    <Textarea value={view.targetCidrDeny} onChange={(e) => update({ targetCidrDeny: e.target.value })} />
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="secret">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">密钥管理适配层</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <div className="flex items-center gap-2">
                  <Switch checked={view.secretProviderEnabled} onCheckedChange={(secretProviderEnabled) => update({ secretProviderEnabled })} />
                  <Label>启用密钥引用</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={view.secretRefStrict} onCheckedChange={(secretRefStrict) => update({ secretRefStrict })} />
                  <Label>严格解析</Label>
                </div>
                <div className="grid gap-2">
                  <Label>模式</Label>
                  <Select value={view.secretProviderMode} onValueChange={(secretProviderMode) => update({ secretProviderMode })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="permissive">宽松</SelectItem>
                      <SelectItem value="strict">严格</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>文件密钥根目录</Label>
                  <Input value={view.secretFileBaseDir} onChange={(e) => update({ secretFileBaseDir: e.target.value })} />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="plugins">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">探针插件清单 JSON</CardTitle>
              </CardHeader>
              <CardContent>
                <Textarea
                  className="min-h-[460px] font-mono text-xs"
                  value={view.probePlugins}
                  onChange={(e) => update({ probePlugins: e.target.value })}
                  aria-invalid={!!fieldErrors.probePlugins}
                />
                {fieldErrors.probePlugins ? <p className="mt-2 text-xs text-destructive">{fieldErrors.probePlugins}</p> : null}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="telemetry">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">遥测导出策略 JSON</CardTitle>
              </CardHeader>
              <CardContent>
                <Textarea
                  className="min-h-[460px] font-mono text-xs"
                  value={view.telemetryExportPolicy}
                  onChange={(e) => update({ telemetryExportPolicy: e.target.value })}
                  aria-invalid={!!fieldErrors.telemetryExportPolicy}
                />
                {fieldErrors.telemetryExportPolicy ? <p className="mt-2 text-xs text-destructive">{fieldErrors.telemetryExportPolicy}</p> : null}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
