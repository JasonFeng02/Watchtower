import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Loader2, Plus, RotateCw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { formatDateTime } from "@/lib/frontend-utils";
import { useWorkspace } from "@/lib/workspace";
import { McpClientInfo } from "@/components/McpClientInfo";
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

interface ApiToken {
  id: number;
  name: string;
  description?: string;
  prefix?: string;
  lastUsedAt?: string;
  lastUsedIp?: string;
  expiresAt?: string;
  revokedAt?: string;
  active?: boolean;
}

export function APITokenPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { user, isTenant, canWrite } = useWorkspace();
  const editable = !isTenant || canWrite;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [createdToken, setCreatedToken] = useState("");
  const [form, setForm] = useState({
    name: "",
    description: "",
    expiresAt: "",
  });

  const { data = [], isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ["api-tokens", isTenant ? "tenant" : "admin", user?.id, user?.tenantId],
    queryFn: () => apiGet<ApiToken[]>(isTenant ? "/tenant/api-tokens" : "/api-tokens"),
  });
  const tokens = Array.isArray(data) ? data : [];

  const createMut = useMutation({
    mutationFn: () =>
      apiPost<{ token: string }>(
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
    onSuccess: (res) => {
      setCreatedToken(res?.token || "");
      toast.success(t("mcpTokens.created"));
      qc.invalidateQueries({ queryKey: ["api-tokens"] });
    },
    onError: (err) => toast.error(err.message || t("mcpTokens.createFailed")),
  });

  const revokeMut = useMutation({
    mutationFn: (id: number) =>
      apiPost(isTenant ? `/tenant/api-tokens/${id}/revoke` : `/api-tokens/${id}/revoke`, {}),
    onSuccess: () => {
      toast.success(t("mcpTokens.revoked"));
      qc.invalidateQueries({ queryKey: ["api-tokens"] });
    },
    onError: (err) => toast.error(err.message || t("mcpTokens.revokeFailed")),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) =>
      apiDelete(isTenant ? `/tenant/api-tokens/${id}` : `/api-tokens/${id}`),
    onSuccess: () => {
      toast.success(t("mcpTokens.deleted"));
      qc.invalidateQueries({ queryKey: ["api-tokens"] });
    },
    onError: (err) => toast.error(err.message || t("mcpTokens.deleteFailed")),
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

  const copyToken = async () => {
    try {
      await copyText(createdToken);
      toast.success(t("mcpTokens.copied"));
    } catch {
      toast.error(t("mcpTokens.copyFailed"));
    }
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <h1 className="page-title">MCP</h1>
      </div>
      <McpClientInfo />

      <Card role="region" aria-labelledby="api-token-heading" className="min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <h2 id="api-token-heading" className="text-lg font-semibold tracking-tight">API Token</h2>
          <div className="page-toolbar">
            <Button variant="outline" size="icon" onClick={() => refetch()} aria-label={t("mcpTokens.refresh")}>
              <RotateCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            </Button>
            {editable && (
              <Button onClick={openCreate}>
                <Plus className="mr-2 h-4 w-4" />
                {t("mcpTokens.newToken")}
              </Button>
            )}
          </div>
        </div>
        <Table className="min-w-[640px]">
          <TableHeader>
            <TableRow>
              <TableHead>ID</TableHead>
              <TableHead>{t("common.name")}</TableHead>
              <TableHead>{t("mcpTokens.prefix")}</TableHead>
              <TableHead>{t("mcpTokens.lastUsed")}</TableHead>
              <TableHead>{t("mcpTokens.expiryStatus")}</TableHead>
              <TableHead className="text-right">{t("common.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  <span className="sr-only">{t("common.loading")}</span>
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center text-destructive">
                  <span role="alert">{t("mcpTokens.loadFailed")}</span>
                </TableCell>
              </TableRow>
            ) : tokens.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                  {t("mcpTokens.empty")}
                </TableCell>
              </TableRow>
            ) : (
              tokens.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-mono text-xs">{item.id}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <div className="font-medium">{item.name}</div>
                        {item.description && <div className="text-xs text-muted-foreground">{item.description}</div>}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{item.prefix || "-"}</TableCell>
                  <TableCell>
                    <div className="text-sm">{formatDateTime(item.lastUsedAt)}</div>
                    {item.lastUsedIp && <div className="text-xs text-muted-foreground">{item.lastUsedIp}</div>}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <div className="text-sm">{formatDateTime(item.expiresAt)}</div>
                      {item.revokedAt ? (
                        <Badge variant="destructive">{t("mcpTokens.revokedStatus")}</Badge>
                      ) : item.active === false ? (
                        <Badge variant="outline">{t("mcpTokens.inactive")}</Badge>
                      ) : (
                        <Badge variant="secondary">{t("mcpTokens.active")}</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {editable && !item.revokedAt && item.active !== false ? (
                        <Button variant="outline" size="sm" onClick={() => revokeMut.mutate(item.id)}>{t("mcpTokens.revoke")}</Button>
                      ) : null}
                      {editable && (
                        <Button variant="ghost" size="icon" className="hover:text-destructive" aria-label={t("mcpTokens.deleteNamed", { name: item.name })} onClick={() => deleteMut.mutate(item.id)}>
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
          <DialogHeader><DialogTitle>{t("mcpTokens.newToken")}</DialogTitle></DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="token-name">{t("common.name")}</Label>
              <Input id="token-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            {!isTenant && (
              <div className="grid gap-2 md:col-span-2">
                <Label htmlFor="token-description">{t("common.description")}</Label>
                <Input id="token-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="token-expiry">{t("mcpTokens.expiresAt")}</Label>
              <Input id="token-expiry" type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
            </div>
            {createdToken ? (
              <div className="grid gap-2 md:col-span-2">
                <Label htmlFor="token-value">{t("mcpTokens.value")}</Label>
                <div className="flex gap-2">
                  <Input id="token-value" readOnly className="font-mono text-xs" value={createdToken} />
                  <Button variant="outline" size="icon" aria-label={t("mcpTokens.copy")} onClick={copyToken}>
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">{t("mcpTokens.saveOnce")}</p>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>{t("mcpTokens.close")}</Button>
            <Button onClick={() => createMut.mutate()} disabled={createMut.isPending || !!createdToken || !form.name.trim()}>
              {createMut.isPending ? t("mcpTokens.creating") : t("common.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
