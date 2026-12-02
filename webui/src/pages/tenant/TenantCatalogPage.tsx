import { useState, type FormEvent } from "react";
import { useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Activity } from "lucide-react";
import { apiGet, apiPost, apiPut, apiDelete } from "@/lib/api";
import { isReadOnlyUser } from "@/lib/permission";
import { useAuthStore } from "@/stores";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface Resource { id: number; name: string }
interface Item extends Resource {
  description: string;
  taskIds?: number[];
}
interface Config { path: string; title: string; entity: string }
const catalogs: Record<string, Config> = {
  dimension: { path: "dimensions", title: "统计维度", entity: "维度" },
  "status-pages": { path: "status-pages", title: "私有状态页", entity: "状态页" },
};

function CatalogEditor({ item, base, config, choices, onClose }: {
  item: Item; base: string; config: Config; choices: Resource[]; onClose: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [description, setDescription] = useState(item.description);
  const [ids, setIds] = useState(item.taskIds || []);
  const qc = useQueryClient();
  const path = base + "/" + config.path;
  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), description: description.trim(), taskIds: ids };
      return item.id ? apiPut(path + "/" + item.id, body) : apiPost(path, body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [base] });
      toast.success(config.entity + "已保存");
      onClose();
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (name.trim()) save.mutate(); };
  return (
    <Dialog open onOpenChange={open => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{item.id ? "编辑" : "新建"}{config.entity}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-2"><Label htmlFor="catalog-name">名称</Label>
            <Input id="catalog-name" required maxLength={128} value={name} onChange={e => setName(e.target.value)} /></div>
          <div className="grid gap-2"><Label htmlFor="catalog-description">描述</Label>
            <Textarea id="catalog-description" maxLength={2048} value={description} onChange={e => setDescription(e.target.value)} /></div>
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">关联任务 · 已选 {ids.length}</legend>
            {!choices.length && <p className="text-sm text-muted-foreground">暂无可关联资源</p>}
            <div className="grid max-h-56 gap-2 overflow-y-auto">
              {choices.map(choice => <label key={choice.id} className="flex items-center gap-2 rounded border px-3 py-2 text-sm">
                <Checkbox checked={ids.includes(choice.id)} onCheckedChange={v => setIds(prev => v === true ? [...prev, choice.id] : prev.filter(id => id !== choice.id))} />
                {choice.name}
              </label>)}
            </div>
          </fieldset>
          {save.error && <p role="alert" className="text-destructive">{save.error.message}</p>}
          <DialogFooter><Button variant="outline" type="button" onClick={onClose}>取消</Button>
            <Button type="submit" disabled={save.isPending || !name.trim()}>保存</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Component = { taskId: number; name: string; state: string; lastRunAt?: string };
const states: Record<string, string> = { healthy: "正常", failing: "失败", unknown: "暂无样本", disabled: "已停用", unavailable: "数据暂不可用" };

function PrivateStatus({ base, page, onClose }: { base: string; page: Item; onClose: () => void }) {
  const result = useQuery({
    queryKey: [base, "status-pages", page.id, "health"],
    queryFn: () => apiGet<{ components: Component[] }>(base + "/status-pages/" + page.id + "/health"),
    refetchInterval: 30_000,
  });
  return <Dialog open onOpenChange={v => { if (!v) onClose(); }}>
    <DialogContent aria-describedby={undefined} className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{page.name}</DialogTitle></DialogHeader>
      <p className="text-sm text-muted-foreground">过去 24 小时内各任务最近一次探测结果</p>
      {result.error ? <p role="alert">{result.error.message}</p> : result.isPending ? <p>正在加载状态…</p> :
        <Table><TableHeader><TableRow><TableHead>任务</TableHead><TableHead>状态</TableHead><TableHead>最近运行</TableHead></TableRow></TableHeader>
          <TableBody>{result.data.components.map(row => <TableRow key={row.taskId}>
            <TableCell>{row.name}</TableCell><TableCell>{states[row.state] || row.state}</TableCell>
            <TableCell>{row.lastRunAt ? new Date(row.lastRunAt).toLocaleString() : "—"}</TableCell>
          </TableRow>)}{!result.data.components.length && <TableRow><TableCell colSpan={3}>尚未添加任务</TableCell></TableRow>}</TableBody></Table>}
    </DialogContent>
  </Dialog>;
}

function CatalogList({ base, config }: { base: string; config: Config }) {
  const qc = useQueryClient();
  const role = useAuthStore(s => s.user?.roleType);
  const canEdit = !!role && !isReadOnlyUser(role);
  const [editing, setEditing] = useState<Item>();
  const [removing, setRemoving] = useState<Item>();
  const [view, setView] = useState<Item>();
  const path = base + "/" + config.path;
  const items = useQuery({ queryKey: [base, config.path], queryFn: () => apiGet<Item[]>(path) });
  const choices = useQuery({ queryKey: [base, "tasks"], queryFn: () => apiGet<Resource[]>(base + "/tasks") });
  const names = new Map(choices.data?.map(v => [v.id, v.name]));
  const remove = useMutation({
    mutationFn: (id: number) => apiDelete(path + "/" + id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [base] }); setRemoving(undefined); toast.success("已删除"); },
  });
  return <div className="page-shell">
    <div className="page-header"><h2 className="page-title">{config.title}</h2>
      {canEdit && <Button disabled={!choices.isSuccess} onClick={() => setEditing({ id: 0, name: "", description: "" })}><Plus className="size-4" />新建{config.entity}</Button>}</div>
    {items.error && <p role="alert">{items.error.message}</p>}
    {choices.error && <p role="alert">{choices.error.message}</p>}
    <Card><Table><TableHeader><TableRow><TableHead>名称</TableHead><TableHead>描述</TableHead>
      <TableHead>关联任务</TableHead>
      {(canEdit || config.path === "status-pages") && <TableHead className="text-right">操作</TableHead>}
    </TableRow></TableHeader><TableBody>
      {items.data?.map(row => <TableRow key={row.id}><TableCell className="font-medium">{row.name}</TableCell><TableCell>{row.description || "—"}</TableCell>
        <TableCell>{(row.taskIds || []).map(id => names.get(id) || ("#" + id)).join("、") || "—"}</TableCell>
        {(canEdit || config.path === "status-pages") && <TableCell><div className="flex justify-end gap-1">
          {config.path === "status-pages" && <Button size="sm" variant="outline" onClick={() => setView(row)}><Activity className="size-4" />查看状态</Button>}
          {canEdit && <><Button size="sm" variant="ghost" disabled={!choices.isSuccess} aria-label={"编辑" + row.name} onClick={() => setEditing(row)}><Pencil className="size-4" /></Button>
            <Button size="sm" variant="ghost" aria-label={"删除" + row.name} onClick={() => { remove.reset(); setRemoving(row); }}><Trash2 className="size-4" /></Button></>}
        </div></TableCell>}</TableRow>)}
      {(!items.data?.length && !items.error) && <TableRow><TableCell colSpan={4}>{items.isPending ? "正在加载…" : "暂无" + config.entity}</TableCell></TableRow>}
    </TableBody></Table></Card>
    {editing && <CatalogEditor item={editing} config={config} base={base} choices={choices.data || []} onClose={() => setEditing(undefined)} />}
    {view && <PrivateStatus base={base} page={view} onClose={() => setView(undefined)} />}
    {removing && <Dialog open onOpenChange={open => { if (!open && !remove.isPending) setRemoving(undefined); }}>
      <DialogContent aria-describedby={undefined}><DialogHeader><DialogTitle>删除{config.entity}“{removing.name}”？</DialogTitle></DialogHeader>
        {remove.error && <p role="alert" className="text-destructive">{remove.error.message}</p>}
        <DialogFooter><Button variant="outline" disabled={remove.isPending} onClick={() => setRemoving(undefined)}>取消</Button>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(removing.id)}>删除</Button></DialogFooter></DialogContent></Dialog>}
  </div>;
}

export function TenantCatalogPage({ feature }: { feature: string }) {
  const { tenantId } = useParams({ strict: false });
  const base = tenantId ? "/tenants/" + encodeURIComponent(tenantId) : "/tenant";
  const config = catalogs[feature];
  return config ? <CatalogList key={base + config.path} base={base} config={config} /> : null;
}
