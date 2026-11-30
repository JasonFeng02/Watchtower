import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { Camera, Loader2, RotateCcw, Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { apiGet, apiPost } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function ConfigSnapshotsPage() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [restoreId, setRestoreId] = useState<number | null>(null);
  const { data = [], isLoading } = useQuery({
    queryKey: ["config-snapshots"],
    queryFn: () => apiGet("/sys/config/snapshots"),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiPost("/sys/config/snapshots", { name, reason: "manual snapshot" }),
    onSuccess: () => {
      toast.success("配置快照已创建");
      setName("");
      qc.invalidateQueries({ queryKey: ["config-snapshots"] });
    },
    onError: (err: any) => toast.error(err?.message || "创建快照失败"),
  });

  const restoreMut = useMutation({
    mutationFn: (id: number) =>
      apiPost(`/sys/config/snapshots/${id}/restore`, {}),
    onSuccess: () => {
      toast.success("配置已回滚，页面即将刷新");
      setRestoreId(null);
      setTimeout(() => window.location.reload(), 800);
    },
    onError: (err: any) => toast.error(err?.message || "配置回滚失败"),
  });

  const rows = Array.isArray(data) ? data : [];

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">配置版本</h2>
        </div>
        <div className="page-toolbar">
          <Input
            className="w-56"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="快照名称"
          />
          <Button
            onClick={() => createMut.mutate()}
            disabled={createMut.isPending}
          >
            {createMut.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            创建快照
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>名称</TableHead>
              <TableHead>原因</TableHead>
              <TableHead>大小</TableHead>
              <TableHead>Checksum</TableHead>
              <TableHead>创建时间</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="h-32 text-center text-muted-foreground"
                >
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="h-32 text-center text-muted-foreground"
                >
                  暂无配置快照
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row: any) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">
                    <Camera className="mr-2 inline h-4 w-4 text-muted-foreground" />
                    {row.name}
                  </TableCell>
                  <TableCell>{row.reason || "-"}</TableCell>
                  <TableCell>{row.size || 0} bytes</TableCell>
                  <TableCell className="max-w-[260px] truncate font-mono text-xs">
                    {row.checksum}
                  </TableCell>
                  <TableCell>
                    {dayjs(row.createdAt).format("YYYY-MM-DD HH:mm:ss")}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setRestoreId(row.id)}
                    >
                      <RotateCcw className="mr-2 h-4 w-4" />
                      回滚
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      <AlertDialog
        open={restoreId !== null}
        onOpenChange={(open) => !open && setRestoreId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认回滚配置</AlertDialogTitle>
            <AlertDialogDescription>
              回滚会覆盖当前配置。系统会先自动保存一份回滚前快照。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restoreMut.isPending}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={restoreMut.isPending || restoreId === null}
              onClick={() => restoreId !== null && restoreMut.mutate(restoreId)}
            >
              确认回滚
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
