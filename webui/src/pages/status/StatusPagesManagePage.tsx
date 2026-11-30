import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Plus } from "lucide-react";
import { toast } from "sonner";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { isAdminRole } from "@/lib/permission";
import { useAuthStore } from "@/stores";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface StatusGroup { id: number; name: string; slug: string; description: string; published: boolean; staleAfterSeconds: number }
const emptyGroup = { id: 0, name: "", slug: "", description: "", published: false, staleAfterSeconds: 300 };
export function StatusPagesManagePage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const admin = isAdminRole(useAuthStore((s) => s.user?.roleType));
  const [form, setForm] = useState<StatusGroup | null>(null);
  const [deleting, setDeleting] = useState<StatusGroup | null>(null);
  const [requestError, setRequestError] = useState<{ title: string; message: string } | null>(null);
  const licenseRestricted = !!requestError && /授权/.test(requestError.message) && /超期|过期|超配/.test(requestError.message);
  const query = useQuery({ queryKey: ["status-pages"], queryFn: () => apiGet<StatusGroup[]>("/status-pages") });
  const save = useMutation({
    mutationFn: (value: StatusGroup) => value.id ? apiPut(`/status-pages/${value.id}`, value) : apiPost("/status-pages", value),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["status-pages"] }); setForm(null); toast.success("状态页面已保存"); },
    onError: (err: Error) => setRequestError({ title: "状态页面保存失败", message: err.message || "请求未能完成，请稍后重试。" }),
  });
  const remove = useMutation({
    mutationFn: (id: number) => apiDelete(`/status-pages/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["status-pages"] }); qc.invalidateQueries({ queryKey: ["tasks"] }); setDeleting(null); toast.success("状态页面已删除"); },
    onError: (err: Error) => setRequestError({ title: "状态页面删除失败", message: err.message || "请求未能完成，请稍后重试。" }),
  });
  return <div className="page-shell space-y-6">
    <header className="page-header"><div><h1 className="page-title">{t("nav.statusPages")}</h1></div>{admin && <Button onClick={() => setForm({ ...emptyGroup })}><Plus size={16} />新增状态页面</Button>}</header>
    {query.isLoading && <p>正在加载状态页面…</p>}
    {query.isError && <p role="alert" className="text-destructive">{query.error.message}</p>}
    {query.data?.length === 0 && <Card className="p-10 text-center text-muted-foreground">暂无状态页面</Card>}
    <div className="grid gap-4 lg:grid-cols-2">{query.data?.map((group) => <Card className="space-y-4 p-6" key={group.id}>
      <div className="flex justify-between gap-4"><h2 className="font-semibold">{group.name}</h2><span className="text-sm text-muted-foreground">{group.published ? "已发布" : "草稿"}</span></div>

      <div className="text-sm break-all">/status/{group.slug}</div>
      <div className="flex flex-wrap gap-2">
        {group.published && <Button variant="outline" size="sm" asChild><a href={`/status/${group.slug}`} target="_blank" rel="noreferrer"><ExternalLink size={14} />查看公开页</a></Button>}
        {admin && <><Button size="sm" variant="outline" onClick={() => setForm({ ...group })}>编辑</Button><Button size="sm" variant="ghost" onClick={() => setDeleting(group)}>删除</Button></>}
      </div>
    </Card>)}</div>
    <Dialog open={!!form} onOpenChange={(open) => { if (!open) setForm(null); }}><DialogContent className="max-h-[90svh] overflow-y-auto"><DialogHeader><DialogTitle>{form?.id ? "编辑状态页面" : "新增状态页面"}</DialogTitle></DialogHeader>{form && <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate(form); }}>
      <div className="space-y-2"><Label htmlFor="status-name">状态页面名称（公开）</Label><Input id="status-name" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor="status-slug">URL 标识</Label><Input id="status-slug" required maxLength={63} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="example-a" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} /><p className="text-xs text-muted-foreground">/status/{form.slug || "example-a"}</p></div>
      <div className="space-y-2"><Label htmlFor="status-description">公开说明</Label><Textarea id="status-description" maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor="status-stale">数据过期时间（秒）</Label><Input id="status-stale" type="number" required min={60} max={86400} value={form.staleAfterSeconds} onChange={(e) => setForm({ ...form, staleAfterSeconds: Number(e.target.value) })} /></div>
      <div className="flex items-center justify-between"><Label htmlFor="status-published">公开发布</Label><Switch id="status-published" checked={form.published} onCheckedChange={(v) => setForm({ ...form, published: v })} /></div>
      <Button type="submit" disabled={save.isPending}>保存</Button>
    </form>}</DialogContent></Dialog>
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
          {licenseRestricted && admin && <Button variant="outline" asChild><a href="/sys" target="_blank" rel="noopener noreferrer">查看授权<ExternalLink size={14} /></a></Button>}
          <AlertDialogCancel variant="default">我知道了</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
