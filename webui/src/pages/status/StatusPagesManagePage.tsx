import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ExternalLink, Plus } from "lucide-react";
import { toast } from "sonner";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { TenantFilter } from "@/components/TenantFilter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface StatusGroup { id: number; name: string; slug: string; description: string; published: boolean; staleAfterSeconds: number; taskIds?: number[] }
interface TenantStatusPageSummary {
  id: number;
  tenantId: number;
  tenantName: string;
  tenantIdentifier: string;
  slug: string;
  published: boolean;
  name: string;
  description: string;
  taskNames: string[];
}
const emptyGroup: StatusGroup = { id: 0, name: "", slug: "", description: "", published: false, staleAfterSeconds: 300, taskIds: [] };
const healthStates: Record<string, string> = { healthy: "正常", failing: "失败", unknown: "暂无样本", disabled: "已停用", unavailable: "数据暂不可用" };

export function StatusPagesManagePage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { isAdmin, isTenant, canWrite } = useWorkspace();
  const editable = isTenant ? canWrite : isAdmin;
  const [tenantId, setTenantId] = useState("");
  const [form, setForm] = useState<StatusGroup | null>(null);
  const [deleting, setDeleting] = useState<StatusGroup | null>(null);
  const [healthTarget, setHealthTarget] = useState<StatusGroup | null>(null);
  const [requestError, setRequestError] = useState<{ title: string; message: string } | null>(null);
  const licenseRestricted = !!requestError && /授权/.test(requestError.message) && /超期|过期|超配/.test(requestError.message);
  const tenantPagesQuery = useQuery({
    queryKey: ["status-pages", "tenant"],
    queryFn: () => apiGet<StatusGroup[]>("/tenant/status-pages"),
    enabled: isTenant,
  });
  const overviewQuery = useQuery({
    queryKey: ["status-pages", "overview", tenantId],
    queryFn: () => apiGet<{ platformPages: StatusGroup[]; tenantPages: TenantStatusPageSummary[] }>(
      "/status-pages/overview", tenantId ? { tenantId } : undefined,
    ),
    enabled: isAdmin,
  });
  const query = isTenant ? tenantPagesQuery : overviewQuery;
  const workspaceGroups = isTenant ? tenantPagesQuery.data : overviewQuery.data?.platformPages;
  const tenantGroups = isAdmin ? overviewQuery.data?.tenantPages : undefined;
  const profile = useQuery({
    queryKey: ["tenant", "profile"],
    queryFn: () => apiGet<{ identifier: string }>("/tenant/profile"),
    enabled: isTenant,
  });
  const pathPrefix = isTenant ? `/status/${profile.data?.identifier || "…"}/` : "/status/";
  const tenantTasksQuery = useQuery({
    queryKey: ["tasks", "tenant"],
    queryFn: () => apiGet<Array<{ id: number; name: string; mode: string; statusPageName?: string }>>("/tenant/tasks"),
    enabled: isTenant,
  });
  const healthQuery = useQuery({
    queryKey: ["tenant", "status-pages", healthTarget?.id, "health"],
    queryFn: () => apiGet<{ components: Array<{ taskId: number; name: string; state: string; lastRunAt?: string }> }>(`/tenant/status-pages/${healthTarget?.id}/health`),
    enabled: isTenant && !!healthTarget?.id,
    refetchInterval: 30_000,
  });
  const taskNameMap = new Map((tenantTasksQuery.data || []).map((task) => [task.id, task.name]));

  const save = useMutation({
    mutationFn: (value: StatusGroup) => {
      if (isTenant) {
        const payload = {
          name: value.name.trim(),
          description: value.description.trim(),
          taskIds: value.taskIds || [],
          slug: value.slug.trim(),
          published: value.published,
          staleAfterSeconds: value.staleAfterSeconds,
        };
        return value.id ? apiPut(`/tenant/status-pages/${value.id}`, payload) : apiPost("/tenant/status-pages", payload);
      }
      return value.id ? apiPut(`/status-pages/${value.id}`, value) : apiPost("/status-pages", value);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["status-pages"] }); setForm(null); toast.success("状态页面已保存"); },
    onError: (err: Error) => setRequestError({ title: "状态页面保存失败", message: err.message || "请求未能完成，请稍后重试。" }),
  });
  const remove = useMutation({
    mutationFn: (id: number) => apiDelete(isTenant ? `/tenant/status-pages/${id}` : `/status-pages/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["status-pages"] }); qc.invalidateQueries({ queryKey: ["tasks"] }); setDeleting(null); toast.success("状态页面已删除"); },
    onError: (err: Error) => setRequestError({ title: "状态页面删除失败", message: err.message || "请求未能完成，请稍后重试。" }),
  });
  return <div className="page-shell space-y-6">
    <header className="page-header">
      <h1 className="page-title">{t("nav.statusPages")}</h1>
      {editable && (
        <div className="ml-auto flex min-w-0 max-w-full items-center gap-2">
          <TenantFilter value={tenantId} onChange={setTenantId} className="min-w-0" />
          <Button onClick={() => setForm({ ...emptyGroup })}>
            <Plus size={16} />{isAdmin ? t("statusPages.createPlatformPage") : "新增状态页面"}
          </Button>
        </div>
      )}
    </header>
    {query.isLoading && <p>正在加载状态页面…</p>}
    {query.isError && <p role="alert" className="text-destructive">{query.error.message}</p>}
    {query.isSuccess && !workspaceGroups?.length && !tenantGroups?.length && <Card className="p-10 text-center text-muted-foreground">暂无状态页面</Card>}
    <div className="grid gap-4 lg:grid-cols-2">{workspaceGroups?.map((group) => <Card className="space-y-4 p-6" key={group.id}>
      <div className="flex justify-between gap-4">
        <h2 className="font-semibold">{group.name}</h2>
        <Badge variant="outline">{group.published ? "已发布" : "草稿"}</Badge>
      </div>

      {group.slug && <div className="text-sm break-all">{pathPrefix}{group.slug}</div>}
      {isTenant && (
        <div className="space-y-1 text-sm text-muted-foreground">
          {group.description && <p>{group.description}</p>}
          <p>关联任务：{(group.taskIds || []).map((id) => taskNameMap.get(id) || `#${id}`).join("、") || "—"}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {isTenant && <Button variant="outline" size="sm" onClick={() => setHealthTarget(group)}><Activity size={14} className="mr-1" />查看状态</Button>}
        {group.published && (!isTenant || profile.data?.identifier) && <Button variant="outline" size="sm" asChild><a href={pathPrefix + group.slug} target="_blank" rel="noreferrer"><ExternalLink size={14} />查看公开页</a></Button>}
        {editable && <><Button size="sm" variant="outline" onClick={() => setForm({ ...emptyGroup, ...group, taskIds: group.taskIds || [] })}>编辑</Button><Button size="sm" variant="ghost" onClick={() => setDeleting(group)}>删除</Button></>}
      </div>
    </Card>)}
    {tenantGroups?.map((group) => <Card className="space-y-4 p-6" key={`tenant-${group.tenantId}-${group.id}`}>
      <div className="flex justify-between gap-4">
        <h2 className="font-semibold">{group.name}</h2>
        <Badge variant="outline">{group.published ? "已发布" : "草稿"}</Badge>
      </div>
      <div className="space-y-1 text-sm text-muted-foreground">
        <p>{group.tenantName}</p>
        {group.slug && <p className="break-all">/status/{group.tenantIdentifier}/{group.slug}</p>}
        {group.description && <p>{group.description}</p>}
        <p>{t("statusPages.linkedTasks", { names: group.taskNames.join("、") || "—" })}</p>
      </div>
      {group.published && <Button variant="outline" size="sm" asChild><a href={`/status/${group.tenantIdentifier}/${group.slug}`} target="_blank" rel="noreferrer"><ExternalLink size={14} />查看公开页</a></Button>}
    </Card>)}</div>
    <Dialog open={!!form} onOpenChange={(open) => { if (!open) setForm(null); }}><DialogContent className="max-h-[90svh] overflow-y-auto"><DialogHeader><DialogTitle>{form?.id ? "编辑状态页面" : "新增状态页面"}</DialogTitle></DialogHeader>{form && <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate(form); }}>
      <div className="space-y-2"><Label htmlFor="status-name">状态页面名称（公开）</Label><Input id="status-name" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor="status-slug">页面路径</Label><Input id="status-slug" required maxLength={63} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="example-a" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} /><p className="text-xs text-muted-foreground">{pathPrefix}{form.slug || "example-a"}</p></div>
      <div className="space-y-2"><Label htmlFor="status-description">公开说明</Label><Textarea id="status-description" maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
      {isTenant && (
        <div className="space-y-2">
          <Label>关联任务 · 已选 {(form.taskIds || []).length}</Label>
          <p className="text-xs text-muted-foreground">公开发布时，请选择已设置公开展示名称的定时任务。可在定时任务的「加入状态页面」中设置名称。</p>
          <div className="rounded-md border">
            <ScrollArea className="h-48">
              <div className="space-y-1 p-2">
                {(tenantTasksQuery.data || []).length === 0 ? (
                  <div className="px-2 py-6 text-center text-sm text-muted-foreground">暂无可关联任务</div>
                ) : (
                  (tenantTasksQuery.data || []).map((task) => {
                    const ids = form.taskIds || [];
                    return (
                      <label key={task.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-muted/60">
                        <Checkbox
                          checked={ids.includes(task.id)}
                          disabled={form.published && !ids.includes(task.id) && (task.mode !== "Scheduled" || !task.statusPageName)}
                          onCheckedChange={(checked) => {
                            setForm({
                              ...form,
                              taskIds: checked
                                ? Array.from(new Set([...ids, task.id]))
                                : ids.filter((id) => id !== task.id),
                            });
                          }}
                        />
                        <span className="text-sm">{task.name}{task.statusPageName && `（公开展示为 ${task.statusPageName}）`}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </ScrollArea>
          </div>
        </div>
      )}
      <div className="space-y-2"><Label htmlFor="status-stale">数据过期时间（秒）</Label><Input id="status-stale" type="number" required min={60} max={86400} value={form.staleAfterSeconds} onChange={(e) => setForm({ ...form, staleAfterSeconds: Number(e.target.value) })} /></div>
      <div className="flex items-center justify-between"><Label htmlFor="status-published">公开发布</Label><Switch id="status-published" checked={form.published} onCheckedChange={(v) => setForm({ ...form, published: v })} /></div>
      <Button type="submit" disabled={save.isPending}>保存</Button>
    </form>}</DialogContent></Dialog>
    <Dialog open={!!healthTarget} onOpenChange={(open) => { if (!open) setHealthTarget(null); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{healthTarget?.name}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">过去 24 小时内各任务最近一次探测结果</p>
        {healthQuery.isError ? (
          <p role="alert" className="text-sm text-destructive">{(healthQuery.error as Error)?.message}</p>
        ) : healthQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">正在加载状态…</p>
        ) : (
          <Table>
            <TableHeader><TableRow><TableHead>任务</TableHead><TableHead>状态</TableHead><TableHead>最近运行</TableHead></TableRow></TableHeader>
            <TableBody>
              {(healthQuery.data?.components || []).map((row) => (
                <TableRow key={row.taskId}>
                  <TableCell>{row.name}</TableCell>
                  <TableCell>
                    <Badge variant={row.state === "failing" ? "destructive" : "secondary"}>
                      {healthStates[row.state] || row.state}
                    </Badge>
                  </TableCell>
                  <TableCell>{row.lastRunAt ? new Date(row.lastRunAt).toLocaleString() : "—"}</TableCell>
                </TableRow>
              ))}
              {!(healthQuery.data?.components || []).length && (
                <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground">尚未添加任务</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </DialogContent>
    </Dialog>
    <Dialog open={!!deleting} onOpenChange={(open) => { if (!open) setDeleting(null); }}><DialogContent><DialogHeader><DialogTitle>删除状态页面「{deleting?.name}」</DialogTitle></DialogHeader><p>页面将下线，探测任务保留。</p><Button variant="destructive" disabled={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>确认删除</Button></DialogContent></Dialog>
    <AlertDialog open={!!requestError} onOpenChange={(open) => { if (!open) setRequestError(null); }}>
      <AlertDialogContent className="max-h-[90svh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{requestError?.title}</AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-wrap break-words text-destructive">
            {requestError?.message}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {licenseRestricted && <p className="text-sm text-muted-foreground">请前往「系统管理」查看授权有效期和配额使用情况。授权超期时请更新授权证书；超配时请扩容授权或删减超出配额的资源，再重试操作。</p>}
        <AlertDialogFooter>
          {licenseRestricted && isAdmin && <Button variant="outline" asChild><a href="/sys" target="_blank" rel="noopener noreferrer">查看授权<ExternalLink size={14} /></a></Button>}
          <AlertDialogCancel variant="default">我知道了</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
