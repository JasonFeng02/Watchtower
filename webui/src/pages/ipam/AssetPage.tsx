import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FolderTree,
  LockKeyhole,
  Loader2,
  Network,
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
import { Checkbox } from "@/components/ui/checkbox";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";

type IPAMSubnet = {
  id: number;
  name: string;
  cidr: string;
  vlanId?: number;
};

type IPAMAsset = {
  id: number;
  subnetId: number;
  ip: string;
  info?: string;
  owner?: string;
  mac?: string;
  note?: string;
};

type AssetForm = {
  subnetId: string;
  ip: string;
  info: string;
  owner: string;
  mac: string;
  note: string;
};

type BatchAssetForm = {
  startIp: string;
  count: string;
  infoPrefix: string;
  owner: string;
  note: string;
};

type AssetCreateMode = "single" | "batch";

type LicenseInfo = {
  license?: {
    valid?: boolean;
    modules?: {
      ipam?: number;
    };
  };
};

const blankAssetForm: AssetForm = {
  subnetId: "",
  ip: "",
  info: "",
  owner: "",
  mac: "",
  note: "",
};

const blankBatchAssetForm: BatchAssetForm = {
  startIp: "",
  count: "10",
  infoPrefix: "",
  owner: "",
  note: "",
};

function subnetSortKey(item: IPAMSubnet) {
  return item.cidr
    .split("/")[0]
    .split(".")
    .map((part) => Number(part).toString().padStart(3, "0"))
    .join(".");
}

function parseIPv4(raw: string) {
  const parts = raw.trim().split(".");
  if (parts.length !== 4) return null;
  let out = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    out = (out << 8) + n;
  }
  return out >>> 0;
}

function ipInCIDR(ip: string, cidr: string) {
  const [network, bitsRaw] = cidr.split("/");
  const bits = Number(bitsRaw);
  const ipNum = parseIPv4(ip);
  const networkNum = parseIPv4(network || "");
  if (
    ipNum === null ||
    networkNum === null ||
    !Number.isInteger(bits) ||
    bits < 0 ||
    bits > 32
  ) {
    return false;
  }
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipNum & mask) === (networkNum & mask);
}

function ipSortKey(ip: string) {
  return parseIPv4(ip) ?? Number.MAX_SAFE_INTEGER;
}

function formatSubnet(subnet?: IPAMSubnet) {
  if (!subnet) return "-";
  return `${subnet.name} (${subnet.cidr})`;
}

function assetKey(asset: Pick<IPAMAsset, "subnetId" | "ip">) {
  return `${asset.subnetId}|${asset.ip}`;
}

export function AssetPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [subnetFilter, setSubnetFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [createMode, setCreateMode] = useState<AssetCreateMode>("single");
  const [editingAsset, setEditingAsset] = useState<IPAMAsset | null>(null);
  const [assetForm, setAssetForm] = useState<AssetForm>(blankAssetForm);
  const [batchAssetForm, setBatchAssetForm] =
    useState<BatchAssetForm>(blankBatchAssetForm);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<IPAMAsset | null>(null);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);

  const { data: licenseInfo, isLoading: licenseLoading, error: licenseError } = useQuery({
    queryKey: ["entitlements"],
    queryFn: () => apiGet<LicenseInfo>("/auth/entitlements"),
  });
  const ipamAuthorized = licenseInfo?.license?.modules?.ipam === 1;

  const { data: rawSubnets = [], isLoading: subnetsLoading } = useQuery({
    queryKey: ["ipam-subnets"],
    queryFn: () => apiGet("/ipam/subnets"),
    enabled: ipamAuthorized,
  });

  const { data: rawAssets = [], isLoading: assetsLoading } = useQuery({
    queryKey: ["ipam-assets"],
    queryFn: () => apiGet("/ipam/assets"),
    enabled: ipamAuthorized,
  });

  const subnets = useMemo(() => {
    const items = (Array.isArray(rawSubnets) ? rawSubnets : []) as IPAMSubnet[];
    return [...items].sort((a, b) =>
      subnetSortKey(a).localeCompare(subnetSortKey(b)),
    );
  }, [rawSubnets]);

  const subnetById = useMemo(() => {
    const map = new Map<number, IPAMSubnet>();
    for (const subnet of subnets) map.set(subnet.id, subnet);
    return map;
  }, [subnets]);

  const assets = useMemo(() => {
    const items = (Array.isArray(rawAssets) ? rawAssets : []) as IPAMAsset[];
    return [...items].sort((a, b) => {
      const subnetCompare = subnetSortKey(
        subnetById.get(a.subnetId) || {
          id: a.subnetId,
          name: "",
          cidr: "255.255.255.255/32",
        },
      ).localeCompare(
        subnetSortKey(
          subnetById.get(b.subnetId) || {
            id: b.subnetId,
            name: "",
            cidr: "255.255.255.255/32",
          },
        ),
      );
      if (subnetCompare !== 0) return subnetCompare;
      return ipSortKey(a.ip) - ipSortKey(b.ip);
    });
  }, [rawAssets, subnetById]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((asset) => {
      if (subnetFilter !== "all" && String(asset.subnetId) !== subnetFilter) {
        return false;
      }
      if (!q) return true;
      const subnet = subnetById.get(asset.subnetId);
      return [
        asset.ip,
        asset.info || "",
        asset.owner || "",
        asset.mac || "",
        asset.note || "",
        subnet?.name || "",
        subnet?.cidr || "",
      ].some((value) => value.toLowerCase().includes(q));
    });
  }, [assets, search, subnetById, subnetFilter]);
  const assetCountBySubnetId = useMemo(() => {
    const map = new Map<number, number>();
    for (const asset of assets) {
      map.set(asset.subnetId, (map.get(asset.subnetId) || 0) + 1);
    }
    return map;
  }, [assets]);
  const subnetsByVLAN = useMemo(() => {
    const groups = new Map<string, IPAMSubnet[]>();
    for (const subnet of subnets) {
      const key = subnet.vlanId ? `VLAN ${subnet.vlanId}` : "未分配 VLAN";
      const items = groups.get(key) || [];
      items.push(subnet);
      groups.set(key, items);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [subnets]);

  const selectedKeySet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const visibleAssetKeys = useMemo(
    () => filteredAssets.map((asset) => assetKey(asset)),
    [filteredAssets],
  );
  const selectedAssets = useMemo(() => {
    return assets.filter((asset) => selectedKeySet.has(assetKey(asset)));
  }, [assets, selectedKeySet]);
  const visibleSelectedCount = useMemo(() => {
    if (visibleAssetKeys.length === 0) return 0;
    return visibleAssetKeys.filter((key) => selectedKeySet.has(key)).length;
  }, [selectedKeySet, visibleAssetKeys]);
  const allVisibleSelected =
    visibleAssetKeys.length > 0 && visibleSelectedCount === visibleAssetKeys.length;
  const someVisibleSelected =
    visibleSelectedCount > 0 && visibleSelectedCount < visibleAssetKeys.length;

  useEffect(() => {
    if (selectedKeys.length === 0) return;
    const existingKeys = new Set(assets.map((asset) => assetKey(asset)));
    const next = selectedKeys.filter((key) => existingKeys.has(key));
    if (next.length !== selectedKeys.length) {
      setSelectedKeys(next);
    }
  }, [assets, selectedKeys]);

  const createAssetMut = useMutation({
    mutationFn: ({
      subnetId,
      payload,
    }: {
      subnetId: number;
      payload: unknown;
    }) => apiPost(`/ipam/subnets/${subnetId}/allocations`, payload),
    onSuccess: () => {
      toast.success("IP资产已登记");
      invalidateIPAMQueries(qc);
      setDialogOpen(false);
    },
    onError: (err: Error) => toast.error(`登记失败: ${err.message}`),
  });

  const updateAssetMut = useMutation({
    mutationFn: ({
      subnetId,
      ip,
      payload,
    }: {
      subnetId: number;
      ip: string;
      payload: unknown;
    }) =>
      apiPut(
        `/ipam/subnets/${subnetId}/allocations/${encodeURIComponent(ip)}`,
        payload,
      ),
    onSuccess: () => {
      toast.success("IP资产已更新");
      invalidateIPAMQueries(qc);
      setDialogOpen(false);
      setEditingAsset(null);
    },
    onError: (err: Error) => toast.error(`更新失败: ${err.message}`),
  });

  const createBatchAssetMut = useMutation({
    mutationFn: ({
      subnetId,
      payload,
    }: {
      subnetId: number;
      payload: unknown;
    }) => apiPost(`/ipam/subnets/${subnetId}/allocations/batch`, payload),
    onSuccess: (res: any) => {
      const count = Number(res?.count || res?.data?.count || 0);
      toast.success(count > 0 ? `已批量登记 ${count} 个 IP资产` : "IP资产已批量登记");
      invalidateIPAMQueries(qc);
      setDialogOpen(false);
    },
    onError: (err: Error) => toast.error(`批量登记失败: ${err.message}`),
  });

  const deleteAssetMut = useMutation({
    mutationFn: ({ subnetId, ip }: { subnetId: number; ip: string }) =>
      apiDelete(
        `/ipam/subnets/${subnetId}/allocations/${encodeURIComponent(ip)}`,
      ),
    onSuccess: () => {
      toast.success("IP资产已删除");
      invalidateIPAMQueries(qc);
      setDeleteTarget(null);
      setSelectedKeys((prev) =>
        deleteTarget
          ? prev.filter((key) => key !== assetKey(deleteTarget))
          : prev,
      );
    },
    onError: (err: Error) => toast.error(`删除失败: ${err.message}`),
  });

  const batchDeleteAssetMut = useMutation({
    mutationFn: (assets: IPAMAsset[]) =>
      apiDelete("/ipam/assets", {
        assets: assets.map((asset) => ({
          subnetId: asset.subnetId,
          ip: asset.ip,
        })),
      }),
    onSuccess: (_res, deletedAssets) => {
      toast.success(`已删除 ${deletedAssets.length} 个 IP资产`);
      invalidateIPAMQueries(qc);
      setBatchDeleteOpen(false);
      const deletedKeys = new Set(deletedAssets.map((asset) => assetKey(asset)));
      setSelectedKeys((prev) => prev.filter((key) => !deletedKeys.has(key)));
    },
    onError: (err: Error) => toast.error(`批量删除失败: ${err.message}`),
  });

  const openCreate = () => {
    setEditingAsset(null);
    setCreateMode("single");
    setAssetForm({
      ...blankAssetForm,
      subnetId:
        subnetFilter !== "all" ? subnetFilter : String(subnets[0]?.id || ""),
    });
    setBatchAssetForm(blankBatchAssetForm);
    setDialogOpen(true);
  };

  const openEdit = (asset: IPAMAsset) => {
    setEditingAsset(asset);
    setCreateMode("single");
    setAssetForm({
      subnetId: String(asset.subnetId),
      ip: asset.ip,
      info: asset.info || "",
      owner: asset.owner || "",
      mac: asset.mac || "",
      note: asset.note || "",
    });
    setDialogOpen(true);
  };

  const toggleAssetSelected = (asset: IPAMAsset, checked: boolean) => {
    const key = assetKey(asset);
    setSelectedKeys((prev) =>
      checked
        ? Array.from(new Set([...prev, key]))
        : prev.filter((item) => item !== key),
    );
  };

  const toggleVisibleSelected = (checked: boolean) => {
    setSelectedKeys((prev) => {
      const visibleSet = new Set(visibleAssetKeys);
      if (checked) {
        return Array.from(new Set([...prev, ...visibleAssetKeys]));
      }
      return prev.filter((key) => !visibleSet.has(key));
    });
  };

  const saveAsset = () => {
    const subnetId = Number(assetForm.subnetId);
    const subnet = subnetById.get(subnetId);
    const ip = assetForm.ip.trim();
    if (!subnet) return toast.error("请选择子网");
    if (!ip) return toast.error("请输入 IP 地址");
    if (!ipInCIDR(ip, subnet.cidr)) {
      return toast.error("IP 不在所选子网范围内");
    }

    const payload = {
      ip,
      info: assetForm.info.trim(),
      owner: assetForm.owner.trim(),
      mac: assetForm.mac.trim(),
      note: assetForm.note.trim(),
    };
    if (editingAsset) {
      updateAssetMut.mutate({
        subnetId: editingAsset.subnetId,
        ip: editingAsset.ip,
        payload: {
          info: payload.info,
          owner: payload.owner,
          mac: payload.mac,
          note: payload.note,
        },
      });
    } else {
      createAssetMut.mutate({ subnetId, payload });
    }
  };

  const saveBatchAssets = () => {
    const subnetId = Number(assetForm.subnetId);
    const subnet = subnetById.get(subnetId);
    const startIp = batchAssetForm.startIp.trim();
    const count = Number(batchAssetForm.count);
    if (!subnet) return toast.error("请选择子网");
    if (!startIp) return toast.error("请输入起始 IP");
    if (!ipInCIDR(startIp, subnet.cidr)) {
      return toast.error("起始 IP 不在所选子网范围内");
    }
    if (!Number.isInteger(count) || count <= 0) {
      return toast.error("执行次数必须是大于 0 的整数");
    }

    createBatchAssetMut.mutate({
      subnetId,
      payload: {
        startIp,
        count,
        infoPrefix: batchAssetForm.infoPrefix.trim(),
        owner: batchAssetForm.owner.trim(),
        note: batchAssetForm.note.trim(),
      },
    });
  };

  const saveDialog = () => {
    if (editingAsset || createMode === "single") {
      saveAsset();
      return;
    }
    saveBatchAssets();
  };

  const loading = subnetsLoading || assetsLoading;

  return (
    <div className="page-shell min-h-0 overflow-hidden">
      <div className="page-header">
        <h2 className="page-title">IP资产</h2>
        {ipamAuthorized && (
          <div className="page-toolbar">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4" />
              <Input
                className="w-[260px] pl-8"
                placeholder="搜索 IP、使用人、MAC、备注"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Button onClick={openCreate} disabled={subnets.length === 0}>
              <Plus className="h-4 w-4" />
              登记资产
            </Button>
            <Button
              variant="destructive"
              size="icon"
              onClick={() => setBatchDeleteOpen(true)}
              disabled={selectedAssets.length === 0}
              title="批量删除"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      {licenseLoading ? (
        <Card className="flex flex-1 items-center justify-center rounded-lg p-10">
          <Loader2 className="h-5 w-5 animate-spin" />
        </Card>
      ) : licenseError ? (
        <Card role="alert" className="p-10 text-destructive">授权状态读取失败：{licenseError.message}</Card>
      ) : !ipamAuthorized ? (
        <Card className="flex flex-1 flex-col items-center justify-center rounded-lg p-10 text-center">
          <LockKeyhole className="mb-3 h-10 w-10" />
          <div className="text-lg">当前模块暂未授权</div>
        </Card>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(220px,20%)_minmax(0,1fr)]">
          <Card className="flex min-h-0 flex-col overflow-hidden rounded-lg">
            <div className="flex items-center gap-2 border-b px-3 py-3">
              <FolderTree className="h-4 w-4" />
              <div className="font-semibold">子网</div>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-2">
                <button
                  type="button"
                  className={`mb-2 flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-muted ${
                    subnetFilter === "all" ? "bg-muted font-medium" : ""
                  }`}
                  onClick={() => setSubnetFilter("all")}
                >
                  <span>全部子网</span>
                  <span className="text-xs text-muted-foreground">
                    {assets.length}
                  </span>
                </button>
                {subnetsByVLAN.map(([vlan, items]) => (
                  <div key={vlan} className="mb-3">
                    <div className="flex items-center gap-2 px-2 py-1 text-xs font-medium text-muted-foreground">
                      <Network className="h-3 w-3" />
                      <span>{vlan}</span>
                    </div>
                    <div className="ml-3 border-l pl-2">
                      {items.map((subnet) => {
                        const active = subnetFilter === String(subnet.id);
                        return (
                          <button
                            key={subnet.id}
                            type="button"
                            className={`mb-1 flex w-full items-start justify-between gap-2 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted ${
                              active ? "bg-muted" : ""
                            }`}
                            onClick={() => setSubnetFilter(String(subnet.id))}
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium">
                                {subnet.name}
                              </span>
                              <span className="block truncate font-mono text-xs text-muted-foreground">
                                {subnet.cidr}
                              </span>
                            </span>
                            <span className="mt-0.5 shrink-0 text-xs text-muted-foreground">
                              {assetCountBySubnetId.get(subnet.id) || 0}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </Card>

          <Card className="flex min-h-0 flex-col overflow-hidden rounded-lg">
            <ScrollArea className="flex-1">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[48px]">
                      <Checkbox
                        checked={
                          allVisibleSelected
                            ? true
                            : someVisibleSelected
                              ? "indeterminate"
                              : false
                        }
                        disabled={filteredAssets.length === 0}
                        onCheckedChange={(checked) =>
                          toggleVisibleSelected(checked === true)
                        }
                      />
                    </TableHead>
                    <TableHead className="w-[150px]">IP</TableHead>
                    <TableHead className="w-[260px]">子网</TableHead>
                    <TableHead className="w-[110px]">VLAN</TableHead>
                    <TableHead>IP信息</TableHead>
                    <TableHead className="w-[160px]">使用人</TableHead>
                    <TableHead className="w-[170px]">MAC信息</TableHead>
                    <TableHead>备注</TableHead>
                    <TableHead className="w-[120px] text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={9} className="h-32 text-center">
                        <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                      </TableCell>
                    </TableRow>
                  ) : filteredAssets.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="h-32 text-center">
                        暂无 IP 资产
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredAssets.map((asset) => {
                      const subnet = subnetById.get(asset.subnetId);
                      const checked = selectedKeySet.has(assetKey(asset));
                      return (
                        <TableRow key={`${asset.subnetId}-${asset.ip}`}>
                          <TableCell>
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(value) =>
                                toggleAssetSelected(asset, value === true)
                              }
                            />
                          </TableCell>
                          <TableCell className="font-mono">
                            {asset.ip}
                          </TableCell>
                          <TableCell>
                            <div className="min-w-0">
                              <div className="truncate font-medium">
                                {subnet?.name || "-"}
                              </div>
                              <div className="font-mono text-xs">
                                {subnet?.cidr || "-"}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            {subnet?.vlanId ? `VLAN ${subnet.vlanId}` : "-"}
                          </TableCell>
                          <TableCell className="max-w-[260px] truncate">
                            {asset.info || "-"}
                          </TableCell>
                          <TableCell>{asset.owner || "-"}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {asset.mac || "-"}
                          </TableCell>
                          <TableCell className="max-w-[260px] truncate">
                            {asset.note || "-"}
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => openEdit(asset)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-destructive hover:text-destructive"
                                onClick={() => setDeleteTarget(asset)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </ScrollArea>
          </Card>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle>
              {editingAsset ? "编辑 IP资产" : "登记 IP资产"}
            </DialogTitle>
            <DialogDescription>
              资产关系写入配置文件，扫描状态仅保存在内存中。
            </DialogDescription>
          </DialogHeader>
          {!editingAsset && (
            <Tabs
              value={createMode}
              onValueChange={(value) =>
                setCreateMode(value as AssetCreateMode)
              }
            >
              <TabsList className="w-fit">
                <TabsTrigger value="single">单个登记</TabsTrigger>
                <TabsTrigger value="batch">批量登记</TabsTrigger>
              </TabsList>
            </Tabs>
          )}
          <div className="grid gap-4 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label>子网</Label>
                <Select
                  value={assetForm.subnetId}
                  onValueChange={(subnetId) =>
                    setAssetForm((prev) => ({ ...prev, subnetId }))
                  }
                  disabled={Boolean(editingAsset)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="选择子网" />
                  </SelectTrigger>
                  <SelectContent>
                    {subnets.map((subnet) => (
                      <SelectItem key={subnet.id} value={String(subnet.id)}>
                        {formatSubnet(subnet)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                {createMode === "batch" && !editingAsset ? (
                  <>
                    <Label>起始 IP</Label>
                    <Input
                      value={batchAssetForm.startIp}
                      onChange={(event) =>
                        setBatchAssetForm((prev) => ({
                          ...prev,
                          startIp: event.target.value,
                        }))
                      }
                      placeholder="192.168.10.20"
                    />
                  </>
                ) : (
                  <>
                    <Label>IP 地址</Label>
                    <Input
                      value={assetForm.ip}
                      onChange={(event) =>
                        setAssetForm((prev) => ({
                          ...prev,
                          ip: event.target.value,
                        }))
                      }
                      disabled={Boolean(editingAsset)}
                      placeholder="192.168.10.12"
                    />
                  </>
                )}
              </div>
            </div>
            {createMode === "batch" && !editingAsset ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <Label>执行次数</Label>
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    value={batchAssetForm.count}
                    onChange={(event) =>
                      setBatchAssetForm((prev) => ({
                        ...prev,
                        count: event.target.value,
                      }))
                    }
                    placeholder="10"
                  />
                </div>
                <div className="grid gap-2">
                  <Label>IP信息前缀</Label>
                  <Input
                    value={batchAssetForm.infoPrefix}
                    onChange={(event) =>
                      setBatchAssetForm((prev) => ({
                        ...prev,
                        infoPrefix: event.target.value,
                      }))
                    }
                    placeholder="server-"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <Label>IP信息</Label>
                  <Input
                    value={assetForm.info}
                    onChange={(event) =>
                      setAssetForm((prev) => ({
                        ...prev,
                        info: event.target.value,
                      }))
                    }
                    placeholder="主机名/用途/资产编号"
                  />
                </div>
                <div className="grid gap-2">
                  <Label>使用人</Label>
                  <Input
                    value={assetForm.owner}
                    onChange={(event) =>
                      setAssetForm((prev) => ({
                        ...prev,
                        owner: event.target.value,
                      }))
                    }
                    placeholder="负责人或部门"
                  />
                </div>
              </div>
            )}
            {createMode === "batch" && !editingAsset ? (
              <div className="grid gap-2">
                <Label>使用人</Label>
                <Input
                  value={batchAssetForm.owner}
                  onChange={(event) =>
                    setBatchAssetForm((prev) => ({
                      ...prev,
                      owner: event.target.value,
                    }))
                  }
                  placeholder="负责人或部门"
                />
              </div>
            ) : (
              <div className="grid gap-2">
                <Label>MAC信息</Label>
                <Input
                  value={assetForm.mac}
                  onChange={(event) =>
                    setAssetForm((prev) => ({
                      ...prev,
                      mac: event.target.value,
                    }))
                  }
                  placeholder="00:11:22:33:44:55"
                />
              </div>
            )}
            <div className="grid gap-2">
              <Label>备注</Label>
              <Textarea
                value={
                  createMode === "batch" && !editingAsset
                    ? batchAssetForm.note
                    : assetForm.note
                }
                onChange={(event) =>
                  createMode === "batch" && !editingAsset
                    ? setBatchAssetForm((prev) => ({
                        ...prev,
                        note: event.target.value,
                      }))
                    : setAssetForm((prev) => ({
                        ...prev,
                        note: event.target.value,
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
              onClick={saveDialog}
              disabled={
                createAssetMut.isPending ||
                updateAssetMut.isPending ||
                createBatchAssetMut.isPending
              }
            >
              {(createAssetMut.isPending ||
                updateAssetMut.isPending ||
                createBatchAssetMut.isPending) && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {createMode === "batch" && !editingAsset ? "批量登记" : "保存"}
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
            <AlertDialogTitle>删除 IP资产</AlertDialogTitle>
            <AlertDialogDescription>
              将删除 {deleteTarget?.ip} 的资产登记关系。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                deleteTarget &&
                deleteAssetMut.mutate({
                  subnetId: deleteTarget.subnetId,
                  ip: deleteTarget.ip,
                })
              }
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={batchDeleteOpen} onOpenChange={setBatchDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>批量删除 IP资产</AlertDialogTitle>
            <AlertDialogDescription>
              将删除已选择的 {selectedAssets.length} 个 IP资产登记关系。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={
                selectedAssets.length === 0 || batchDeleteAssetMut.isPending
              }
              onClick={() => batchDeleteAssetMut.mutate(selectedAssets)}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function invalidateIPAMQueries(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["ipam-assets"] });
  qc.invalidateQueries({ queryKey: ["ipam-subnets"] });
  qc.invalidateQueries({ queryKey: ["ipam-addresses"] });
  qc.invalidateQueries({ queryKey: ["ipam-history"] });
}
