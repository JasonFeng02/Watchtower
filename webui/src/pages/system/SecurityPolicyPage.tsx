import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCw, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { apiGet, apiPut } from "@/lib/api";
import { parseJSONSafe, stringifyJSON } from "@/lib/frontend-utils";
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

type SecurityForm = {
  apiCidrAllow: string;
  apiCidrDeny: string;
  targetAccessEnabled: boolean;
  targetCidrAllow: string;
  targetCidrDeny: string;
  targetAllowPrivate: boolean;
  secretProviderEnabled: boolean;
  secretProviderMode: string;
  secretFileBaseDir: string;
  secretRefStrict: boolean;
  probePlugins: string;
  telemetryExportPolicy: string;
};

const EMPTY_FORM: SecurityForm = {
  apiCidrAllow: "",
  apiCidrDeny: "",
  targetAccessEnabled: true,
  targetCidrAllow: "",
  targetCidrDeny: "",
  targetAllowPrivate: false,
  secretProviderEnabled: false,
  secretProviderMode: "permissive",
  secretFileBaseDir: "",
  secretRefStrict: false,
  probePlugins: "[]",
  telemetryExportPolicy: "{}",
};

function buildForm(data: any): SecurityForm {
  const target = data?.targetAccess || {};
  const secretRefs = data?.secretRefs || {};
  return {
    apiCidrAllow: data?.apiCidrAllow || "",
    apiCidrDeny: data?.apiCidrDeny || "",
    targetAccessEnabled: target?.enabled !== false,
    targetCidrAllow: target?.cidrAllow || "",
    targetCidrDeny: target?.cidrDeny || "",
    targetAllowPrivate: !!target?.allowPrivate,
    secretProviderEnabled: !!secretRefs?.enabled,
    secretProviderMode: secretRefs?.mode || "permissive",
    secretFileBaseDir: secretRefs?.fileBaseDir || "",
    secretRefStrict: !!secretRefs?.strict,
    probePlugins: stringifyJSON(data?.probePlugins?.manifests || data?.probePlugins || []),
    telemetryExportPolicy: stringifyJSON(data?.telemetryExport?.policy || data?.telemetryExport || {}),
  };
}

function buildPayload(form: SecurityForm) {
  const probePlugins = parseJSONSafe(form.probePlugins, []);
  const telemetryExportPolicy = parseJSONSafe(form.telemetryExportPolicy, {});
  if (!Array.isArray(probePlugins)) throw new Error("插件清单必须是 JSON 数组");
  return {
    apiCidrAllow: form.apiCidrAllow,
    apiCidrDeny: form.apiCidrDeny,
    targetAccessEnabled: form.targetAccessEnabled,
    targetCidrAllow: form.targetCidrAllow,
    targetCidrDeny: form.targetCidrDeny,
    targetAllowPrivate: form.targetAllowPrivate,
    secretProviderEnabled: form.secretProviderEnabled,
    secretProviderMode: form.secretProviderMode,
    secretFileBaseDir: form.secretFileBaseDir,
    secretRefStrict: form.secretRefStrict,
    probePlugins,
    telemetryExportPolicy,
  };
}

export function SecurityPolicyPage() {
  const qc = useQueryClient();
  const [form, setForm] = useState<SecurityForm>(EMPTY_FORM);
  const [loaded, setLoaded] = useState(false);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["security-policies"],
    queryFn: () => apiGet("/security/policies"),
  });

  useEffect(() => {
    if (data && !loaded) {
      setForm(buildForm(data));
      setLoaded(true);
    }
  }, [data, loaded]);

  const saveMut = useMutation({
    mutationFn: () => apiPut("/security/policies", buildPayload(form)),
    onSuccess: (next) => {
      toast.success("安全策略已更新");
      qc.setQueryData(["security-policies"], next);
      setForm(buildForm(next));
      setLoaded(true);
    },
    onError: (err: any) => toast.error(err?.message || "保存失败"),
  });

  const resetFromServer = () => {
    setForm(buildForm(data));
    setLoaded(true);
  };

  const pluginCount = parseJSONSafe<any[]>(form.probePlugins, []).length || 0;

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
          <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
            <Save className="mr-2 h-4 w-4" />
            {saveMut.isPending ? "保存中..." : "保存策略"}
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
                    <Textarea value={form.apiCidrAllow} onChange={(e) => setForm({ ...form, apiCidrAllow: e.target.value })} />
                  </div>
                  <div className="grid gap-2">
                    <Label>拒绝访问的 CIDR（逗号或换行）</Label>
                    <Textarea value={form.apiCidrDeny} onChange={(e) => setForm({ ...form, apiCidrDeny: e.target.value })} />
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">任务目标访问策略</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center gap-2">
                    <Switch checked={form.targetAccessEnabled} onCheckedChange={(targetAccessEnabled) => setForm({ ...form, targetAccessEnabled })} />
                    <Label>启用目标访问校验</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={form.targetAllowPrivate} onCheckedChange={(targetAllowPrivate) => setForm({ ...form, targetAllowPrivate })} />
                    <Label>允许私网目标</Label>
                  </div>
                  <div className="grid gap-2">
                    <Label>目标允许 CIDR</Label>
                    <Textarea value={form.targetCidrAllow} onChange={(e) => setForm({ ...form, targetCidrAllow: e.target.value })} />
                  </div>
                  <div className="grid gap-2">
                    <Label>目标拒绝 CIDR</Label>
                    <Textarea value={form.targetCidrDeny} onChange={(e) => setForm({ ...form, targetCidrDeny: e.target.value })} />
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
                  <Switch checked={form.secretProviderEnabled} onCheckedChange={(secretProviderEnabled) => setForm({ ...form, secretProviderEnabled })} />
                  <Label>启用密钥引用</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={form.secretRefStrict} onCheckedChange={(secretRefStrict) => setForm({ ...form, secretRefStrict })} />
                  <Label>严格解析</Label>
                </div>
                <div className="grid gap-2">
                  <Label>模式</Label>
                  <Select value={form.secretProviderMode} onValueChange={(secretProviderMode) => setForm({ ...form, secretProviderMode })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="permissive">宽松</SelectItem>
                      <SelectItem value="strict">严格</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>文件密钥根目录</Label>
                  <Input value={form.secretFileBaseDir} onChange={(e) => setForm({ ...form, secretFileBaseDir: e.target.value })} />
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
                  value={form.probePlugins}
                  onChange={(e) => setForm({ ...form, probePlugins: e.target.value })}
                />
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
                  value={form.telemetryExportPolicy}
                  onChange={(e) => setForm({ ...form, telemetryExportPolicy: e.target.value })}
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
