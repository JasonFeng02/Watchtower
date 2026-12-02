import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Loader2, Plus, RotateCw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { formatDateTime } from "@/lib/frontend-utils";
import { useWorkspace } from "@/lib/workspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

export function APITokenPage() {
  const qc = useQueryClient();
  const { isTenant, canWrite } = useWorkspace();
  const editable = !isTenant || canWrite;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [createdToken, setCreatedToken] = useState("");
  const [form, setForm] = useState({
    name: "",
    description: "",
    expiresAt: "",
  });

  const { data = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ["api-tokens", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/api-tokens" : "/api-tokens"),
  });
  const tokens = Array.isArray(data) ? data : [];

  const createMut = useMutation({
    mutationFn: () =>
      apiPost(
        isTenant ? "/tenant/api-tokens" : "/api-tokens",
        isTenant
          ? {
              name: form.name.trim(),
              expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
            }
          : {
              name: form.name.trim(),
              description: form.description.trim(),
              expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
            },
      ),
    onSuccess: (res: any) => {
      setCreatedToken(res?.token || "");
      toast.success("API Token 已创建");
      qc.invalidateQueries({ queryKey: ["api-tokens"] });
    },
    onError: (err: any) => toast.error(err?.message || "创建失败"),
  });

  const revokeMut = useMutation({
    mutationFn: (id: number) =>
      apiPost(isTenant ? `/tenant/api-tokens/${id}/revoke` : `/api-tokens/${id}/revoke`, {}),
    onSuccess: () => {
      toast.success("Token 已吊销");
      qc.invalidateQueries({ queryKey: ["api-tokens"] });
    },
    onError: (err: any) => toast.error(err?.message || "吊销失败"),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) =>
      apiDelete(isTenant ? `/tenant/api-tokens/${id}` : `/api-tokens/${id}`),
    onSuccess: () => {
      toast.success("Token 已删除");
      qc.invalidateQueries({ queryKey: ["api-tokens"] });
    },
    onError: (err: any) => toast.error(err?.message || "删除失败"),
  });

  const openCreate = () => {
    setCreatedToken("");
    setForm({
      name: "",
      description: "",
      expiresAt: "",
    });
    setDialogOpen(true);
  };

  const copy = async (value: string) => {
    await navigator.clipboard.writeText(value);
    toast.success("已复制");
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">API Token</h2>
        </div>
        <div className="page-toolbar">
          <Button variant="outline" size="icon" onClick={() => refetch()}>
            <RotateCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
          {editable && (
            <Button onClick={openCreate}>
              <Plus className="mr-2 h-4 w-4" />
              新建 Token
            </Button>
          )}
        </div>
      </div>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>ID</TableHead>
              <TableHead>名称</TableHead>
              <TableHead>前缀</TableHead>
              <TableHead>最后使用</TableHead>
              <TableHead>过期/状态</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : tokens.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                  暂无 API Token
                </TableCell>
              </TableRow>
            ) : (
              tokens.map((item: any) => (
                <TableRow key={item.id}>
                  <TableCell className="font-mono text-xs">{item.id}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <div className="font-medium">{item.name}</div>
                        <div className="text-xs text-muted-foreground">{item.description || "-"}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{item.prefix || "-"}</TableCell>
                  <TableCell>
                    <div className="text-sm">{formatDateTime(item.lastUsedAt)}</div>
                    <div className="text-xs text-muted-foreground">{item.lastUsedIp || "-"}</div>
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <div className="text-sm">{formatDateTime(item.expiresAt)}</div>
                      {item.revokedAt ? (
                        <Badge variant="destructive">已吊销</Badge>
                      ) : item.active === false ? (
                        <Badge variant="outline">已失效</Badge>
                      ) : (
                        <Badge variant="secondary">有效</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {editable && !item.revokedAt && item.active !== false ? (
                        <Button variant="outline" size="sm" onClick={() => revokeMut.mutate(item.id)}>吊销</Button>
                      ) : null}
                      {editable && (
                        <Button variant="ghost" size="icon" className="hover:text-destructive" onClick={() => deleteMut.mutate(item.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                      {!editable && <span className="text-muted-foreground">-</span>}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>新建 API Token</DialogTitle></DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label>名称</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            {!isTenant && (
              <div className="grid gap-2 md:col-span-2">
                <Label>描述</Label>
                <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
            )}
            <div className="grid gap-2">
              <Label>过期时间</Label>
              <Input type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
            </div>
            {createdToken ? (
              <div className="grid gap-2 md:col-span-2">
                <Label>明文 Token</Label>
                <div className="flex gap-2">
                  <Input readOnly className="font-mono text-xs" value={createdToken} />
                  <Button variant="outline" size="icon" onClick={() => copy(createdToken)}>
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>关闭</Button>
            <Button onClick={() => createMut.mutate()} disabled={createMut.isPending || !!createdToken}>
              {createMut.isPending ? "创建中..." : "创建"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
