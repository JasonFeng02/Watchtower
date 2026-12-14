import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronDown,
  Clock3,
  LockKeyhole,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  User,
  Users,
} from "lucide-react";
import dayjs from "dayjs";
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
import { TablePagination } from "@/components/common/TablePagination";
import { Badge } from "@/components/ui/badge";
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
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { cn } from "@/lib/utils";

type IPAMSubnet = {
  id: number;
  name: string;
  cidr: string;
  probeIds: number[];
  vlanRefId?: number;
  vlanId?: number;
  remark?: string;
  utilization: number;
  ipUsage: string;
  totalIps: number;
  usableIps: number;
  usedCount: number;
  allocatedCount: number;
  recentCount: number;
  deviationCount: number;
  probeCount: number;
  updatedAt?: string;
};

type ProbeItem = {
  id: number;
  name: string;
  ip?: string;
  status?: string;
};

type IPAMVLAN = {
  id: number;
  vlanId: number;
  device?: string;
  siteId?: number;
  remark?: string;
  subnetCount?: number;
};

type AddressCell = {
  ip: string;
  host: number;
  state: string;
  reserved: boolean;
  allocated: boolean;
  deviation?: boolean;
  assetMac?: string;
  scanMac?: string;
  owner?: string;
  info?: string;
  note?: string;
  lastSeen?: string;
  sourceProbeId?: number;
};

type AddressCard = {
  cidr: string;
  title: string;
  totalIps: number;
  addresses: AddressCell[];
};

type AddressResponse = {
  cards: AddressCard[];
  totalCards: number;
  offset: number;
  limit: number;
  hasMore: boolean;
};

type IPAMHistory = {
  id: number;
  actor: string;
  field: string;
  content: string;
  changedAt: string;
};

type SubnetForm = {
  name: string;
  cidr: string;
  probeIds: number[];
  vlanRefId: string;
  remark: string;
};

type AssetForm = {
  info: string;
  owner: string;
  mac: string;
  note: string;
};

type LicenseInfo = {
  license?: {
    valid?: boolean;
    modules?: {
      ipam?: number;
    };
  };
};

const blankSubnetForm: SubnetForm = {
  name: "",
  cidr: "",
  probeIds: [],
  vlanRefId: "",
  remark: "",
};

const blankAssetForm: AssetForm = {
  info: "",
  owner: "",
  mac: "",
  note: "",
};

function parsePrefixBits(cidr: string) {
  const bits = Number(cidr.split("/")[1]);
  return Number.isFinite(bits) ? bits : 32;
}

function cardFetchLimit(cidr?: string) {
  if (!cidr) return 1;
  return parsePrefixBits(cidr) <= 22 ? 4 : 0;
}

function subnetSortKey(item: IPAMSubnet) {
  return item.cidr
    .split("/")[0]
    .split(".")
    .map((part) => Number(part).toString().padStart(3, "0"))
    .join(".");
}

function formatProbeNames(probeIds: number[] = [], probes: ProbeItem[]) {
  if (probeIds.length === 0) return "未绑定";
  const probeById = new Map(probes.map((probe) => [probe.id, probe]));
  return probeIds.map((id) => probeById.get(id)?.name || `#${id}`).join(", ");
}

function stateText(cell: AddressCell) {
  if (cell.reserved) return "广播/网络地址";
  if (cell.deviation && cell.state === "used") {
    return "已登记，正在使用，MAC 不一致";
  }
  if (cell.deviation && cell.state === "recent") {
    return "已登记，30天内使用过，MAC 不一致";
  }
  if (cell.deviation) return "已登记，MAC 不一致";
  if (cell.allocated && cell.state === "used") return "已登记，正在使用";
  if (cell.allocated && cell.state === "recent") return "已登记，30天内使用过";
  if (cell.allocated) return "已登记资产";
  if (cell.state === "used") return "正在使用";
  if (cell.state === "recent") return "30天内使用过";
  return "未使用";
}

function stateClass(cell: AddressCell) {
  if (cell.reserved)
    return "border-slate-300 bg-slate-300 text-slate-700 dark:border-slate-600 dark:bg-slate-600";
  if (cell.state === "used")
    return "border-emerald-500 bg-emerald-500 text-white";
  if (cell.state === "recent") return "border-sky-500 bg-sky-500 text-white";
  if (cell.allocated)
    return "border-amber-400 bg-amber-50 text-amber-700 dark:bg-amber-950/40";
  return "border-border bg-background text-muted-foreground";
}

function ProbePicker({
  probes,
  selectedIds,
  onChange,
}: {
  probes: ProbeItem[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
}) {
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  return (
    <div className="rounded-lg border">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <div className="text-sm font-medium">绑定探针</div>
        <div className="text-xs text-muted-foreground">
          {selectedIds.length} 个
        </div>
      </div>
      <ScrollArea className="h-44">
        {probes.length === 0 ? (
          <div className="p-4 text-sm text-muted-foreground">暂无探针</div>
        ) : (
          <div className="divide-y">
            {probes.map((probe) => {
              const checked = selectedSet.has(probe.id);
              return (
                <label
                  key={probe.id}
                  className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(value) => {
                      const next = new Set(selectedSet);
                      if (value === true) next.add(probe.id);
                      else next.delete(probe.id);
                      onChange(Array.from(next).sort((a, b) => a - b));
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {probe.name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {probe.ip || "-"}
                    </span>
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[10px]",
                      probe.status === "online" &&
                        "border-emerald-500/40 text-emerald-600",
                    )}
                  >
                    {probe.status === "online" ? "在线" : "离线"}
                  </Badge>
                </label>
              );
            })}
          </div>
        )}
      </ScrollArea>
    </div>
  );
}

function AddressGrid({
  card,
  onAddressClick,
}: {
  card: AddressCard;
  onAddressClick: (cell: AddressCell) => void;
}) {
  return (
    <div className="overflow-hidden rounded-lg border bg-background">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <div>
          <div className="font-mono text-sm font-semibold">{card.title}</div>
          <div className="text-xs text-muted-foreground">
            {card.totalIps} IP
          </div>
        </div>
      </div>
      <div className="grid grid-cols-16 gap-1 p-3 [grid-template-columns:repeat(16,minmax(0,1fr))]">
        {card.addresses.map((cell) => (
          <Tooltip key={cell.ip}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-disabled={cell.reserved}
                onClick={() => {
                  if (!cell.reserved) onAddressClick(cell);
                }}
                className={cn(
                  "relative flex aspect-square min-h-5 items-center justify-center rounded-sm border p-0 text-[9px] leading-none transition-shadow hover:ring-2 hover:ring-primary/30",
                  stateClass(cell),
                  cell.reserved && "cursor-not-allowed hover:ring-0",
                )}
              >
                {cell.allocated ? (
                  <User className="size-3" />
                ) : (
                  <span>{cell.host}</span>
                )}
                {cell.deviation && !cell.reserved && (
                  <AlertTriangle className="absolute -right-1 -top-1 size-3 rounded-full bg-background text-red-600" />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent sideOffset={6}>
              <div className="space-y-1">
                <div className="font-mono">{cell.ip}</div>
                <div>{stateText(cell)}</div>
                {cell.info && <div>IP信息: {cell.info}</div>}
                {cell.owner && <div>使用人: {cell.owner}</div>}
                {cell.assetMac && <div>登记MAC: {cell.assetMac}</div>}
                {cell.scanMac && <div>扫描MAC: {cell.scanMac}</div>}
                {cell.note && <div>备注: {cell.note}</div>}
                {cell.lastSeen && (
                  <div>
                    最近发现:{" "}
                    {dayjs(cell.lastSeen).format("YYYY-MM-DD HH:mm:ss")}
                  </div>
                )}
              </div>
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </div>
  );
}

export function SubnetPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(50);
  const [visibleCards, setVisibleCards] = useState(4);
  const [subnetDialogOpen, setSubnetDialogOpen] = useState(false);
  const [editingSubnet, setEditingSubnet] = useState<IPAMSubnet | null>(null);
  const [subnetForm, setSubnetForm] = useState<SubnetForm>(blankSubnetForm);
  const [assetDialogOpen, setAssetDialogOpen] = useState(false);
  const [assetCell, setAssetCell] = useState<AddressCell | null>(null);
  const [assetForm, setAssetForm] = useState<AssetForm>(blankAssetForm);
  const [deleteTarget, setDeleteTarget] = useState<IPAMSubnet | null>(null);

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
  const { data: rawProbes = [] } = useQuery({
    queryKey: ["probes"],
    queryFn: () => apiGet("/prober"),
    enabled: ipamAuthorized,
  });
  const { data: rawVLANs = [], isLoading: vlansLoading } = useQuery({
    queryKey: ["ipam-vlans"],
    queryFn: () => apiGet("/ipam/vlans"),
    enabled: ipamAuthorized,
  });

  const subnets = useMemo(() => {
    const items = (Array.isArray(rawSubnets) ? rawSubnets : []) as IPAMSubnet[];
    return [...items].sort((a, b) =>
      subnetSortKey(a).localeCompare(subnetSortKey(b)),
    );
  }, [rawSubnets]);
  const probes = (Array.isArray(rawProbes) ? rawProbes : []) as ProbeItem[];
  const vlans = useMemo(() => {
    const items = (Array.isArray(rawVLANs) ? rawVLANs : []) as IPAMVLAN[];
    return [...items].sort((a, b) => a.vlanId - b.vlanId || a.id - b.id);
  }, [rawVLANs]);

  const selectedSubnet = useMemo(
    () => subnets.find((item) => item.id === selectedId) || subnets[0] || null,
    [selectedId, subnets],
  );
  const activeSubnetId = selectedSubnet?.id ?? null;

  const filteredSubnets = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return subnets;
    return subnets.filter(
      (subnet) =>
        subnet.name.toLowerCase().includes(q) ||
        subnet.cidr.toLowerCase().includes(q) ||
        String(subnet.vlanId || "").includes(q),
    );
  }, [search, subnets]);

  const addressLimit = cardFetchLimit(selectedSubnet?.cidr);
  const { data: addressData, isFetching: addressesFetching } = useQuery({
    queryKey: ["ipam-addresses", activeSubnetId, visibleCards, addressLimit],
    queryFn: () =>
      apiGet<AddressResponse>(`/ipam/subnets/${activeSubnetId}/addresses`, {
        offset: 0,
        limit: addressLimit ? Math.max(visibleCards, addressLimit) : 0,
      }),
    enabled: ipamAuthorized && Boolean(activeSubnetId),
  });
  const { data: historyData, isLoading: historyLoading } = useQuery({
    queryKey: ["ipam-history", activeSubnetId, historyPage, historyPageSize],
    queryFn: () =>
      apiGet<{ items: IPAMHistory[]; total: number }>(`/ipam/subnets/${activeSubnetId}/history`, {
        page: historyPage, pageSize: historyPageSize,
      }),
    enabled: ipamAuthorized && Boolean(activeSubnetId),
  });
  const histories = historyData?.items ?? [];

  const createSubnetMut = useMutation({
    mutationFn: (payload: unknown) => apiPost("/ipam/subnets", payload),
    onSuccess: (created: IPAMSubnet) => {
      toast.success("子网已创建");
      qc.invalidateQueries({ queryKey: ["ipam-subnets"] });
      setHistoryPage(1);
      setSelectedId(created?.id ?? null);
      setSubnetDialogOpen(false);
    },
    onError: (err: Error) => toast.error(`创建失败: ${err.message}`),
  });

  const updateSubnetMut = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: unknown }) =>
      apiPut(`/ipam/subnets/${id}`, payload),
    onSuccess: () => {
      toast.success("子网已更新");
      qc.invalidateQueries({ queryKey: ["ipam-subnets"] });
      qc.invalidateQueries({ queryKey: ["ipam-history"] });
      setSubnetDialogOpen(false);
    },
    onError: (err: Error) => toast.error(`更新失败: ${err.message}`),
  });

  const deleteSubnetMut = useMutation({
    mutationFn: (id: number) => apiDelete(`/ipam/subnets/${id}`),
    onSuccess: () => {
      toast.success("子网已删除");
      qc.invalidateQueries({ queryKey: ["ipam-subnets"] });
      setDeleteTarget(null);
      setHistoryPage(1);
      setSelectedId(null);
    },
    onError: (err: Error) => toast.error(`删除失败: ${err.message}`),
  });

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
      setAssetDialogOpen(false);
      setAssetCell(null);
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
      setAssetDialogOpen(false);
      setAssetCell(null);
    },
    onError: (err: Error) => toast.error(`更新失败: ${err.message}`),
  });

  const openCreateSubnet = () => {
    setEditingSubnet(null);
    setSubnetForm({
      ...blankSubnetForm,
      vlanRefId: vlans[0]?.id ? String(vlans[0].id) : "",
    });
    setSubnetDialogOpen(true);
  };

  const openEditSubnet = (subnet: IPAMSubnet) => {
    setEditingSubnet(subnet);
    setSubnetForm({
      name: subnet.name,
      cidr: subnet.cidr,
      probeIds: subnet.probeIds || [],
      vlanRefId: subnet.vlanRefId ? String(subnet.vlanRefId) : "",
      remark: subnet.remark || "",
    });
    setSubnetDialogOpen(true);
  };

  const openAssetDialog = (cell: AddressCell) => {
    if (!selectedSubnet || cell.reserved) return;
    setAssetCell(cell);
    setAssetForm({
      info: cell.info || "",
      owner: cell.owner || "",
      mac: cell.assetMac || cell.scanMac || "",
      note: cell.note || "",
    });
    setAssetDialogOpen(true);
  };

  const saveSubnet = () => {
    const payload = {
      name: subnetForm.name.trim(),
      cidr: subnetForm.cidr.trim(),
      probeIds: subnetForm.probeIds,
      vlanRefId: subnetForm.vlanRefId.trim()
        ? Number(subnetForm.vlanRefId)
        : 0,
      remark: subnetForm.remark.trim(),
    };
    if (!payload.name) return toast.error("请输入子网名称");
    if (!payload.cidr) return toast.error("请输入 CIDR");
    if (!payload.vlanRefId) return toast.error("请先选择 VLAN");
    if (editingSubnet) {
      updateSubnetMut.mutate({ id: editingSubnet.id, payload });
    } else {
      createSubnetMut.mutate(payload);
    }
  };

  const saveAsset = () => {
    if (!selectedSubnet || !assetCell) return;
    const payload = {
      ip: assetCell.ip,
      info: assetForm.info.trim(),
      owner: assetForm.owner.trim(),
      mac: assetForm.mac.trim(),
      note: assetForm.note.trim(),
    };
    if (assetCell.allocated) {
      updateAssetMut.mutate({
        subnetId: selectedSubnet.id,
        ip: assetCell.ip,
        payload: {
          info: payload.info,
          owner: payload.owner,
          mac: payload.mac,
          note: payload.note,
        },
      });
      return;
    }
    createAssetMut.mutate({
      subnetId: selectedSubnet.id,
      payload,
    });
  };

  const totalCards = addressData?.totalCards ?? 0;
  const cards = addressData?.cards ?? [];
  const canLoadMore =
    selectedSubnet &&
    parsePrefixBits(selectedSubnet.cidr) <= 22 &&
    cards.length < totalCards;

  return (
    <div className="page-shell min-h-0 overflow-hidden">
      <div className="page-header">
        <div>
          <h2 className="page-title">IPAM</h2>
        </div>
        {ipamAuthorized && (
          <div className="page-toolbar">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="w-[240px] pl-8"
                placeholder="搜索子网、CIDR、VLAN"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Button onClick={openCreateSubnet} disabled={vlans.length === 0}>
              <Plus className="h-4 w-4" />
              新建子网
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
        <div className="grid min-h-0 flex-1 grid-cols-[340px_minmax(0,1fr)] gap-4">
          <Card className="flex min-h-0 flex-col overflow-hidden rounded-lg">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div className="font-semibold">子网范围</div>
              <Badge variant="outline">{filteredSubnets.length}</Badge>
            </div>
            <ScrollArea className="flex-1">
              {subnetsLoading ? (
                <div className="flex h-40 items-center justify-center text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : filteredSubnets.length === 0 ? (
                <div className="p-6 text-sm text-muted-foreground">
                  暂无子网
                </div>
              ) : (
                <div className="divide-y">
                  {filteredSubnets.map((subnet) => {
                    const active = subnet.id === selectedSubnet?.id;
                    return (
                      <button
                        key={subnet.id}
                        type="button"
                        className={cn(
                          "w-full px-4 py-3 text-left transition-colors hover:bg-muted/60",
                          active && "bg-muted",
                        )}
                        onClick={() => {
                          setHistoryPage(1);
                          setSelectedId(subnet.id);
                          setVisibleCards(4);
                        }}
                      >
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-medium">
                              {subnet.name}
                            </div>
                            <div className="font-mono text-xs text-muted-foreground">
                              {subnet.cidr}
                            </div>
                          </div>
                          {subnet.deviationCount > 0 && (
                            <Badge
                              className="bg-red-500/15 text-red-600"
                              variant="outline"
                            >
                              {subnet.deviationCount} MAC 不一致
                            </Badge>
                          )}
                        </div>
                        <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                          <span>{subnet.ipUsage}</span>
                          <span>{subnet.utilization}%</span>
                        </div>
                        <Progress value={subnet.utilization} />
                        <div className="mt-2 flex flex-wrap gap-1">
                          <Badge variant="outline">
                            VLAN {subnet.vlanId || "-"}
                          </Badge>
                          <Badge variant="outline">
                            <Users className="h-3 w-3" />
                            {subnet.probeCount}
                          </Badge>
                          <Badge variant="outline">
                            {subnet.allocatedCount} 已登记
                          </Badge>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </Card>

          <div className="flex min-h-0 flex-col overflow-hidden">
            {!selectedSubnet ? (
              <Card className="flex flex-1 items-center justify-center rounded-lg p-10 text-muted-foreground">
                暂无 IPAM 子网
              </Card>
            ) : (
              <>
                <Card className="mb-4 rounded-lg p-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-xl font-semibold">
                          {selectedSubnet.name}
                        </h3>
                        <Badge variant="outline" className="font-mono">
                          {selectedSubnet.cidr}
                        </Badge>
                        <Badge variant="outline">
                          VLAN {selectedSubnet.vlanId || "-"}
                        </Badge>
                      </div>
                      <div className="mt-2 text-sm text-muted-foreground">
                        {formatProbeNames(selectedSubnet.probeIds, probes)}
                      </div>
                      {selectedSubnet.remark && (
                        <div className="mt-1 text-sm text-muted-foreground">
                          {selectedSubnet.remark}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" asChild>
                        <Link to="/ipam-assets">
                          <User className="h-4 w-4" />
                          IP资产
                        </Link>
                      </Button>
                      <Button
                        variant="outline"
                        size="icon-sm"
                        onClick={() => openEditSubnet(selectedSubnet)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon-sm"
                        onClick={() => {
                          qc.invalidateQueries({ queryKey: ["ipam-subnets"] });
                          qc.invalidateQueries({
                            queryKey: ["ipam-addresses"],
                          });
                          qc.invalidateQueries({ queryKey: ["ipam-history"] });
                        }}
                      >
                        <RefreshCw className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon-sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setDeleteTarget(selectedSubnet)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
                    {[
                      ["利用率", `${selectedSubnet.utilization}%`],
                      ["IP 用量", selectedSubnet.ipUsage],
                      ["正在使用", String(selectedSubnet.usedCount)],
                      ["30天内使用", String(selectedSubnet.recentCount)],
                      ["MAC 不一致", String(selectedSubnet.deviationCount)],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg border px-3 py-2">
                        <div className="text-xs text-muted-foreground">
                          {label}
                        </div>
                        <div className="mt-1 text-lg font-semibold">
                          {value}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>

                <Tabs
                  defaultValue="map"
                  className="flex min-h-0 flex-1 flex-col"
                >
                  <TabsList className="mb-3 w-fit">
                    <TabsTrigger value="map">地址图</TabsTrigger>
                    <TabsTrigger value="history">操作历史</TabsTrigger>
                  </TabsList>
                  <TabsContent
                    value="map"
                    className="mt-0 min-h-0 flex-1 overflow-hidden"
                  >
                    <Card className="flex min-h-0 flex-col overflow-hidden rounded-lg">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <span className="inline-flex items-center gap-1">
                            <span className="size-3 rounded-sm bg-slate-300" />
                            广播/网络
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="size-3 rounded-sm bg-emerald-500" />
                            正在使用
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="size-3 rounded-sm bg-sky-500" />
                            30天内使用
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <User className="size-3 text-amber-600" />
                            已登记资产
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <AlertTriangle className="size-3 text-red-600" />
                            MAC 不一致
                          </span>
                        </div>
                        {addressesFetching && (
                          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                        )}
                      </div>
                      <ScrollArea className="flex-1">
                        <div className="grid gap-4 p-4 xl:grid-cols-2">
                          {cards.map((card) => (
                            <AddressGrid
                              key={card.cidr}
                              card={card}
                              onAddressClick={openAssetDialog}
                            />
                          ))}
                        </div>
                        {canLoadMore && (
                          <div className="flex justify-center border-t p-4">
                            <Button
                              variant="outline"
                              onClick={() =>
                                setVisibleCards((value) => value + 4)
                              }
                              disabled={addressesFetching}
                            >
                              <ChevronDown className="h-4 w-4" />
                              加载更多
                            </Button>
                          </div>
                        )}
                      </ScrollArea>
                    </Card>
                  </TabsContent>
                  <TabsContent
                    value="history"
                    className="mt-0 min-h-0 flex-1 overflow-hidden"
                  >
                    <Card className="min-h-0 overflow-hidden rounded-lg">
                      <ScrollArea className="h-full max-h-[calc(100vh-310px)]">
                        {historyLoading ? (
                          <div className="flex h-40 items-center justify-center">
                            <Loader2 className="h-5 w-5 animate-spin" />
                          </div>
                        ) : histories.length === 0 ? (
                          <div className="p-6 text-sm text-muted-foreground">
                            暂无操作历史
                          </div>
                        ) : (
                          <div className="divide-y">
                            {histories.map((history) => (
                              <div
                                key={history.id}
                                className="grid gap-1 px-4 py-3 md:grid-cols-[180px_120px_120px_minmax(0,1fr)]"
                              >
                                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                  <Clock3 className="h-4 w-4" />
                                  {dayjs(history.changedAt).format(
                                    "YYYY-MM-DD HH:mm:ss",
                                  )}
                                </div>
                                <div className="text-sm font-medium">
                                  {history.actor}
                                </div>
                                <div className="text-sm text-muted-foreground">
                                  {history.field}
                                </div>
                                <div className="text-sm">
                                  {history.content}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </ScrollArea>
                      {historyData && (historyData.total > historyPageSize || historyPage > 1) && (
                        <TablePagination
                          className="border-t p-3"
                          page={historyPage}
                          pageSize={historyPageSize}
                          total={historyData.total}
                          totalPages={Math.max(1, Math.ceil(historyData.total / historyPageSize))}
                          pageSizeOptions={[25, 50, 100, 200]}
                          onPageChange={setHistoryPage}
                          onPageSizeChange={(size) => {
                            setHistoryPageSize(size);
                            setHistoryPage(1);
                          }}
                        />
                      )}
                    </Card>
                  </TabsContent>
                </Tabs>
              </>
            )}
          </div>
        </div>
      )}

      <Dialog open={subnetDialogOpen} onOpenChange={setSubnetDialogOpen}>
        <DialogContent className="sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle>{editingSubnet ? "编辑子网" : "新建子网"}</DialogTitle>
            <DialogDescription>
              子网范围最大支持 /16，保存后写入配置文件。
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label>子网名称</Label>
                <Input
                  value={subnetForm.name}
                  onChange={(event) =>
                    setSubnetForm((prev) => ({
                      ...prev,
                      name: event.target.value,
                    }))
                  }
                  placeholder="办公网段"
                />
              </div>
              <div className="grid gap-2">
                <Label>CIDR</Label>
                <Input
                  value={subnetForm.cidr}
                  onChange={(event) =>
                    setSubnetForm((prev) => ({
                      ...prev,
                      cidr: event.target.value,
                    }))
                  }
                  placeholder="192.168.10.0/24"
                />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>VLAN</Label>
              <Select
                value={subnetForm.vlanRefId}
                onValueChange={(vlanRefId) =>
                  setSubnetForm((prev) => ({ ...prev, vlanRefId }))
                }
                disabled={vlansLoading}
              >
                <SelectTrigger>
                  <SelectValue placeholder="选择 VLAN" />
                </SelectTrigger>
                <SelectContent>
                  {vlans.map((vlan) => (
                    <SelectItem key={vlan.id} value={String(vlan.id)}>
                      VLAN {vlan.vlanId}
                      {vlan.device ? ` · ${vlan.device}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {vlans.length === 0 && (
                <div className="text-xs text-muted-foreground">
                  添加子网前请先在 VLAN 页面创建 VLAN。
                </div>
              )}
            </div>
            <ProbePicker
              probes={probes}
              selectedIds={subnetForm.probeIds}
              onChange={(probeIds) =>
                setSubnetForm((prev) => ({ ...prev, probeIds }))
              }
            />
            <div className="grid gap-2">
              <Label>备注</Label>
              <Textarea
                value={subnetForm.remark}
                onChange={(event) =>
                  setSubnetForm((prev) => ({
                    ...prev,
                    remark: event.target.value,
                  }))
                }
                className="min-h-20 resize-none"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSubnetDialogOpen(false)}
            >
              取消
            </Button>
            <Button
              onClick={saveSubnet}
              disabled={createSubnetMut.isPending || updateSubnetMut.isPending}
            >
              {(createSubnetMut.isPending || updateSubnetMut.isPending) && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={assetDialogOpen}
        onOpenChange={(open) => {
          setAssetDialogOpen(open);
          if (!open) {
            setAssetCell(null);
            setAssetForm(blankAssetForm);
          }
        }}
      >
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>
              {assetCell?.allocated ? "编辑 IP资产" : "登记 IP资产"}
            </DialogTitle>
            <DialogDescription>
              从地址图选择的子网与 IP 已自动填入。
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label>子网</Label>
                <Input
                  value={
                    selectedSubnet
                      ? `${selectedSubnet.name} (${selectedSubnet.cidr})`
                      : ""
                  }
                  disabled
                />
              </div>
              <div className="grid gap-2">
                <Label>IP 地址</Label>
                <Input value={assetCell?.ip || ""} disabled />
              </div>
            </div>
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
            <div className="grid gap-2">
              <Label>备注</Label>
              <Textarea
                value={assetForm.note}
                onChange={(event) =>
                  setAssetForm((prev) => ({
                    ...prev,
                    note: event.target.value,
                  }))
                }
                className="min-h-20 resize-none"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setAssetDialogOpen(false)}
            >
              取消
            </Button>
            <Button
              onClick={saveAsset}
              disabled={createAssetMut.isPending || updateAssetMut.isPending}
            >
              {(createAssetMut.isPending || updateAssetMut.isPending) && (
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
            <AlertDialogTitle>删除子网</AlertDialogTitle>
            <AlertDialogDescription>
              将删除 {deleteTarget?.name} 及其 IP资产
              记录，操作历史会保留在配置中。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                deleteTarget && deleteSubnetMut.mutate(deleteTarget.id)
              }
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
