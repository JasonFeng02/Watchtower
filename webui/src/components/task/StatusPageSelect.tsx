import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { StatusGroup } from "@/pages/status/StatusPagesManagePage";

export function StatusPageSelect({ enabled, ids, name, onChange }: {
  enabled: boolean; ids: number[]; name: string;
  onChange: (value: { enabled: boolean; ids: number[]; name: string }) => void;
}) {
  const { isTenant } = useWorkspace();
  const query = useQuery({
    queryKey: ["status-pages", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet<StatusGroup[]>(isTenant ? "/tenant/status-pages" : "/status-pages"),
    enabled,
  });
  const profile = useQuery({
    queryKey: ["tenant", "profile"],
    queryFn: () => apiGet<{ identifier: string }>("/tenant/profile"),
    enabled: enabled && isTenant,
  });
  const pathPrefix = isTenant ? `/status/${profile.data?.identifier || "…"}/` : "/status/";
  return <fieldset className="space-y-3 rounded-lg border p-4">
    <div className="flex items-center justify-between"><Label htmlFor="task-status-enabled">加入状态页面</Label><Switch id="task-status-enabled" checked={enabled} onCheckedChange={(checked) => onChange({ enabled: checked, ids: checked ? ids : [], name })} /></div>
    {enabled && <>
      <Label htmlFor="task-status-name">公开展示名称</Label><Input id="task-status-name" maxLength={100} placeholder="例如：官网、支付服务" value={name} onChange={(e) => onChange({ enabled, ids, name: e.target.value })} />
      {query.isLoading && <p className="text-sm">加载状态页面中…</p>}
      {query.isError && <p role="alert" className="text-sm text-destructive">{query.error.message}</p>}
      {query.data?.length === 0 && <p className="text-sm">暂无状态页面</p>}
      <div className="space-y-2">{query.data?.map((group) => (
        <label key={group.id} className="flex items-center gap-2 text-sm">
          <Checkbox checked={ids.includes(group.id)} onCheckedChange={(checked) => onChange({
            enabled, name, ids: checked ? [...ids, group.id] : ids.filter((id) => id !== group.id),
          })} />
          {group.name}
          <span className="text-muted-foreground">{group.slug && pathPrefix + group.slug}{!group.published && " · 草稿"}</span>
        </label>
      ))}</div>
    </>}
  </fieldset>;
}
