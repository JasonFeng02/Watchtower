import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LockKeyhole,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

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
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";

type IPAMVLAN = {
  id: number;
  vlanId: number;
  device?: string;
  siteId?: number;
  remark?: string;
  subnetCount?: number;
};

type SiteItem = {
  id: number;
  name: string;
  slug?: string;
};

type VLANForm = {
  vlanId: string;
  device: string;
  siteId: string;
  remark: string;
};

type LicenseInfo = {
  license?: {
    modules?: {
      ipam?: number;
    };
  };
};

const blankVLANForm: VLANForm = {
  vlanId: "",
  device: "",
  siteId: "0",
  remark: "",
};

function siteName(siteById: Map<number, SiteItem>, siteId?: number) {
  if (!siteId) return "未绑定";
  return siteById.get(siteId)?.name || `#${siteId}`;
}

export function VLANPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingVLAN, setEditingVLAN] = useState<IPAMVLAN | null>(null);
  const [vlanForm, setVLANForm] = useState<VLANForm>(blankVLANForm);
  const [deleteTarget, setDeleteTarget] = useState<IPAMVLAN | null>(null);

  const { data: licenseInfo, isLoading: licenseLoading, error: licenseError } = useQuery({
    queryKey: ["entitlements"],
    queryFn: () => apiGet<LicenseInfo>("/auth/entitlements"),
  });
  const ipamAuthorized = licenseInfo?.license?.modules?.ipam === 1;

  const { data: rawVLANs = [], isLoading: vlansLoading } = useQuery({
    queryKey: ["ipam-vlans"],
    queryFn: () => apiGet("/ipam/vlans"),
    enabled: ipamAuthorized,
  });
  const { data: rawSites = [], isLoading: sitesLoading } = useQuery({
    queryKey: ["sites"],
    queryFn: () => apiGet("/sites"),
    enabled: ipamAuthorized,
  });

  const sites = (Array.isArray(rawSites) ? rawSites : []) as SiteItem[];
  const siteById = useMemo(() => {
    const map = new Map<number, SiteItem>();
    for (const site of sites) map.set(site.id, site);
    return map;
  }, [sites]);

  const vlans = useMemo(() => {
    const items = (Array.isArray(rawVLANs) ? rawVLANs : []) as IPAMVLAN[];
    return [...items].sort((a, b) => a.vlanId - b.vlanId || a.id - b.id);
  }, [rawVLANs]);

  const filteredVLANs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return vlans;
    return vlans.filter((vlan) =>
      [
        String(vlan.vlanId),
        vlan.device || "",
        vlan.remark || "",
        siteName(siteById, vlan.siteId),
      ].some((value) => value.toLowerCase().includes(q)),
    );
  }, [search, siteById, vlans]);

  const createMut = useMutation({
    mutationFn: (payload: unknown) => apiPost("/ipam/vlans", payload),
    onSuccess: () => {
      toast.success("VLAN 已创建");
      invalidateVLANQueries(qc);
      setDialogOpen(false);
    },
    onError: (err: Error) => toast.error(`创建失败: ${err.message}`),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: unknown }) =>
      apiPut(`/ipam/vlans/${id}`, payload),
    onSuccess: () => {
      toast.success("VLAN 已更新");
      invalidateVLANQueries(qc);
      setDialogOpen(false);
      setEditingVLAN(null);
    },
    onError: (err: Error) => toast.error(`更新失败: ${err.message}`),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => apiDelete(`/ipam/vlans/${id}`),
    onSuccess: () => {
      toast.success("VLAN 已删除");
      invalidateVLANQueries(qc);
      setDeleteTarget(null);
    },
    onError: (err: Error) => toast.error(`删除失败: ${err.message}`),
  });

  const openCreate = () => {
    setEditingVLAN(null);
    setVLANForm(blankVLANForm);
    setDialogOpen(true);
  };

  const openEdit = (vlan: IPAMVLAN) => {
    setEditingVLAN(vlan);
    setVLANForm({
      vlanId: String(vlan.vlanId || ""),
      device: vlan.device || "",
      siteId: String(vlan.siteId || 0),
      remark: vlan.remark || "",
    });
    setDialogOpen(true);
  };

  const saveVLAN = () => {
    const vlanId = Number(vlanForm.vlanId);
    if (!Number.isInteger(vlanId) || vlanId < 1 || vlanId > 4094) {
      return toast.error("VLAN ID 必须在 1-4094 之间");
    }
    const payload = {
      vlanId,
      device: vlanForm.device.trim(),
      siteId: vlanForm.siteId === "0" ? 0 : Number(vlanForm.siteId),
      remark: vlanForm.remark.trim(),
    };
    if (editingVLAN) updateMut.mutate({ id: editingVLAN.id, payload });
    else createMut.mutate(payload);
  };

  const loading = vlansLoading || sitesLoading;

  return (
    <div className="page-shell min-h-0 overflow-hidden">
      <div className="page-header">
        <h2 className="page-title">VLAN</h2>
        {ipamAuthorized && (
          <div className="page-toolbar">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="w-[260px] pl-8"
                placeholder="搜索 VLAN、设备、站点、备注"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              新建 VLAN
            </Button>
          </div>
        )}
      </div>

      {licenseLoading ? (
        <Card className="flex flex-1 items-center justify-center rounded-lg p-10 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </Card>
      ) : licenseError ? (
        <Card role="alert" className="p-10 text-destructive">授权状态读取失败：{licenseError.message}</Card>
      ) : !ipamAuthorized ? (
        <Card className="flex flex-1 flex-col items-center justify-center rounded-lg p-10 text-center">
          <LockKeyhole className="mb-3 h-10 w-10 text-muted-foreground" />
          <div className="text-lg font-semibold">当前模块暂未授权</div>
        </Card>
      ) : (
        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg">
          <ScrollArea className="flex-1">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[130px]">VLAN ID</TableHead>
                  <TableHead>三层设备或IP地址</TableHead>
                  <TableHead className="w-[120px]">子网数量</TableHead>
                  <TableHead className="w-[200px]">绑定站点</TableHead>
                  <TableHead>备注</TableHead>
                  <TableHead className="w-[120px] text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-32 text-center">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : filteredVLANs.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="h-32 text-center text-muted-foreground"
                    >
                      暂无 VLAN
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredVLANs.map((vlan) => (
                    <TableRow key={vlan.id}>
                      <TableCell className="font-mono">{vlan.vlanId}</TableCell>
                      <TableCell>{vlan.device || "-"}</TableCell>
                      <TableCell>{vlan.subnetCount ?? 0}</TableCell>
                      <TableCell>{siteName(siteById, vlan.siteId)}</TableCell>
                      <TableCell className="max-w-[320px] truncate">
                        {vlan.remark || "-"}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => openEdit(vlan)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-destructive hover:text-destructive"
                            onClick={() => setDeleteTarget(vlan)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </ScrollArea>
        </Card>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>{editingVLAN ? "编辑 VLAN" : "新建 VLAN"}</DialogTitle>
            <DialogDescription>
              子网必须绑定到一个 VLAN，一个 VLAN 可绑定多个子网。
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label>VLAN ID</Label>
                <Input
                  type="number"
                  min="1"
                  max="4094"
                  value={vlanForm.vlanId}
                  onChange={(event) =>
                    setVLANForm((prev) => ({
                      ...prev,
                      vlanId: event.target.value,
                    }))
                  }
                  placeholder="100"
                />
              </div>
              <div className="grid gap-2">
                <Label>绑定站点</Label>
                <Select
                  value={vlanForm.siteId}
                  onValueChange={(siteId) =>
                    setVLANForm((prev) => ({ ...prev, siteId }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="选择站点" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">未绑定</SelectItem>
                    {sites.map((site) => (
                      <SelectItem key={site.id} value={String(site.id)}>
                        {site.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-2">
              <Label>三层设备或IP地址</Label>
              <Input
                value={vlanForm.device}
                onChange={(event) =>
                  setVLANForm((prev) => ({
                    ...prev,
                    device: event.target.value,
                  }))
                }
                placeholder="核心交换机 / 192.168.1.1"
              />
            </div>
            <div className="grid gap-2">
              <Label>备注</Label>
              <Textarea
                value={vlanForm.remark}
                onChange={(event) =>
                  setVLANForm((prev) => ({
                    ...prev,
                    remark: event.target.value,
                  }))
                }
                className="min-h-20 resize-none"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button
              onClick={saveVLAN}
              disabled={createMut.isPending || updateMut.isPending}
            >
              {(createMut.isPending || updateMut.isPending) && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除 VLAN</AlertDialogTitle>
            <AlertDialogDescription>
              将删除 VLAN {deleteTarget?.vlanId}。已绑定子网的 VLAN 不能删除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function invalidateVLANQueries(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["ipam-vlans"] });
  qc.invalidateQueries({ queryKey: ["ipam-subnets"] });
  qc.invalidateQueries({ queryKey: ["ipam-overview"] });
}
