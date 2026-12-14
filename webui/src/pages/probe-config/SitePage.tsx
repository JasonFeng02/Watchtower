import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  Globe,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import dayjs from "dayjs";
import { toast } from "sonner";

type NodeType = "global" | "region" | "site";

interface RegionItem {
  id: number;
  name: string;
  slug: string;
  desc?: string;
  parentId?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

interface SiteItem {
  id: number;
  name: string;
  slug: string;
  desc?: string;
  regionId?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

interface SiteProbeItem {
  probeId: number;
  siteId: number;
}

interface ProbeItem {
  id: number;
  name?: string;
  ip?: string;
  status?: string;
  version?: string;
  updatedAt?: string;
}

const MAX_REGION_DEPTH = 4;

function toPositiveID(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function matchesKeyword(source: string, keyword: string) {
  if (!keyword) return true;
  return source.toLowerCase().includes(keyword);
}

export function SitePage() {
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [selectedType, setSelectedType] = useState<NodeType>("global");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(["global"]));

  const [regionDialogOpen, setRegionDialogOpen] = useState(false);
  const [editingRegion, setEditingRegion] = useState<RegionItem | null>(null);
  const [regionForm, setRegionForm] = useState({
    name: "",
    slug: "",
    desc: "",
    parentId: 0,
  });

  const [siteDialogOpen, setSiteDialogOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<SiteItem | null>(null);
  const [siteForm, setSiteForm] = useState({
    name: "",
    slug: "",
    desc: "",
    regionId: 0,
  });

  const [deleteTarget, setDeleteTarget] = useState<{
    type: "region" | "site";
    id: number;
    name: string;
  } | null>(null);

  const {
    data: rawRegions = [],
    isLoading: regionsLoading,
    refetch: refetchRegions,
  } = useQuery({ queryKey: ["regions"], queryFn: () => apiGet("/regions") });

  const {
    data: rawSites = [],
    isLoading: sitesLoading,
    refetch: refetchSites,
  } = useQuery({ queryKey: ["sites"], queryFn: () => apiGet("/sites") });

  const {
    data: rawSiteProbes = [],
    isLoading: siteProbesLoading,
    refetch: refetchSiteProbes,
  } = useQuery({
    queryKey: ["site-probes"],
    queryFn: () => apiGet("/relation/prober-site"),
  });

  const {
    data: rawProbes = [],
    isLoading: probesLoading,
    refetch: refetchProbes,
  } = useQuery({ queryKey: ["probes"], queryFn: () => apiGet("/prober") });

  const regions = (Array.isArray(rawRegions) ? rawRegions : []) as RegionItem[];
  const sites = (Array.isArray(rawSites) ? rawSites : []) as SiteItem[];
  const siteProbes = (
    Array.isArray(rawSiteProbes) ? rawSiteProbes : []
  ) as SiteProbeItem[];
  const probes = (Array.isArray(rawProbes) ? rawProbes : []) as ProbeItem[];

  const regionById = useMemo(() => {
    const m = new Map<number, RegionItem>();
    for (const r of regions) m.set(r.id, r);
    return m;
  }, [regions]);

  const regionDepthMap = useMemo(() => {
    const m = new Map<number, number>();
    const getDepth = (id: number, path = new Set<number>()): number => {
      if (m.has(id)) return m.get(id)!;
      if (path.has(id)) return 1;
      path.add(id);
      const node = regionById.get(id);
      if (!node) return 1;
      const parentId = toPositiveID(node.parentId);
      const depth = parentId ? getDepth(parentId, path) + 1 : 1;
      m.set(id, depth);
      return depth;
    };
    for (const r of regions) getDepth(r.id);
    return m;
  }, [regions, regionById]);

  const regionsByParent = useMemo(() => {
    const m = new Map<number, RegionItem[]>();
    for (const r of regions) {
      const key = toPositiveID(r.parentId) ?? 0;
      if (!m.has(key)) m.set(key, []);
      m.get(key)!.push(r);
    }
    for (const [, arr] of m) {
      arr.sort((a, b) => a.name.localeCompare(b.name));
    }
    return m;
  }, [regions]);

  const sitesByRegion = useMemo(() => {
    const m = new Map<number, SiteItem[]>();
    for (const s of sites) {
      const key = toPositiveID(s.regionId) ?? 0;
      if (!m.has(key)) m.set(key, []);
      m.get(key)!.push(s);
    }
    for (const [, arr] of m) {
      arr.sort((a, b) => a.name.localeCompare(b.name));
    }
    return m;
  }, [sites]);

  const siteProbeCountMap = useMemo(() => {
    const m = new Map<number, number>();
    for (const rel of siteProbes) {
      m.set(rel.siteId, (m.get(rel.siteId) ?? 0) + 1);
    }
    return m;
  }, [siteProbes]);

  const probeByID = useMemo(() => {
    const m = new Map<number, ProbeItem>();
    for (const p of probes) {
      m.set(Number(p.id), p);
    }
    return m;
  }, [probes]);

  const keyword = search.trim().toLowerCase();

  const isRegionVisible = useMemo(() => {
    const memo = new Map<number, boolean>();

    const visit = (regionId: number): boolean => {
      if (memo.has(regionId)) return memo.get(regionId)!;
      const region = regionById.get(regionId);
      if (!region) return false;

      const selfMatch =
        matchesKeyword(region.name.toLowerCase(), keyword) ||
        matchesKeyword(region.slug.toLowerCase(), keyword);

      const siteMatch = (sitesByRegion.get(regionId) ?? []).some(
        (s) =>
          matchesKeyword(s.name.toLowerCase(), keyword) ||
          matchesKeyword(s.slug.toLowerCase(), keyword),
      );

      const childMatch = (regionsByParent.get(regionId) ?? []).some((child) =>
        visit(child.id),
      );

      const visible = !keyword || selfMatch || siteMatch || childMatch;
      memo.set(regionId, visible);
      return visible;
    };

    return visit;
  }, [keyword, regionById, regionsByParent, sitesByRegion]);

  useEffect(() => {
    if (selectedType === "global") return;
    setExpanded((prev) => {
      const next = new Set(prev);
      let changed = false;
      if (selectedType === "region" && selectedId) {
        let current = regionById.get(selectedId);
        while (current) {
          const key = `region-${current.id}`;
          if (!next.has(key)) {
            next.add(key);
            changed = true;
          }
          const parentId = toPositiveID(current.parentId);
          current = parentId ? regionById.get(parentId) : undefined;
        }
      }
      if (selectedType === "site" && selectedId) {
        const site = sites.find((s) => s.id === selectedId);
        let parentId = toPositiveID(site?.regionId);
        while (parentId) {
          const key = `region-${parentId}`;
          if (!next.has(key)) {
            next.add(key);
            changed = true;
          }
          const parent = regionById.get(parentId);
          parentId = toPositiveID(parent?.parentId);
        }
      }
      return changed ? next : prev;
    });
  }, [selectedType, selectedId, sites, regionById]);

  const refreshAll = () => {
    refetchRegions();
    refetchSites();
    refetchSiteProbes();
    refetchProbes();
  };

  const refreshTreeQueries = () => {
    qc.invalidateQueries({ queryKey: ["regions"] });
    qc.invalidateQueries({ queryKey: ["sites"] });
    qc.invalidateQueries({ queryKey: ["site-probes"] });
    qc.invalidateQueries({ queryKey: ["probes"] });
  };

  const createRegionMut = useMutation({
    mutationFn: (payload: any) => apiPost("/regions", payload),
    onSuccess: () => {
      toast.success("Region created");
      setRegionDialogOpen(false);
      setEditingRegion(null);
      refreshTreeQueries();
    },
    onError: (err: any) => toast.error(err?.message || "Could not create region"),
  });

  const updateRegionMut = useMutation({
    mutationFn: ({ id, ...payload }: any) => apiPut(`/regions/${id}`, payload),
    onSuccess: () => {
      toast.success("Region updated");
      setRegionDialogOpen(false);
      setEditingRegion(null);
      refreshTreeQueries();
    },
    onError: (err: any) => toast.error(err?.message || "Could not update region"),
  });

  const deleteRegionMut = useMutation({
    mutationFn: (id: number) => apiDelete(`/regions/${id}`),
    onSuccess: () => {
      toast.success("Region deleted");
      if (selectedType === "region") {
        setSelectedType("global");
        setSelectedId(null);
      }
      setDeleteTarget(null);
      refreshTreeQueries();
    },
    onError: (err: any) => toast.error(err?.message || "Could not delete region"),
  });

  const createSiteMut = useMutation({
    mutationFn: (payload: any) => apiPost("/sites", payload),
    onSuccess: () => {
      toast.success("Site created");
      setSiteDialogOpen(false);
      setEditingSite(null);
      refreshTreeQueries();
    },
    onError: (err: any) => toast.error(err?.message || "Could not create site"),
  });

  const updateSiteMut = useMutation({
    mutationFn: ({ id, ...payload }: any) => apiPut(`/sites/${id}`, payload),
    onSuccess: () => {
      toast.success("Site updated");
      setSiteDialogOpen(false);
      setEditingSite(null);
      refreshTreeQueries();
    },
    onError: (err: any) => toast.error(err?.message || "Could not update site"),
  });

  const deleteSiteMut = useMutation({
    mutationFn: (id: number) => apiDelete(`/sites/${id}`),
    onSuccess: () => {
      toast.success("Site deleted");
      if (selectedType === "site") {
        setSelectedType("global");
        setSelectedId(null);
      }
      setDeleteTarget(null);
      refreshTreeQueries();
    },
    onError: (err: any) => toast.error(err?.message || "Could not delete site"),
  });

  const openCreateRegion = (parentId: number | null) => {
    const parentDepth = parentId ? (regionDepthMap.get(parentId) ?? 1) : 0;
    if (parentDepth >= MAX_REGION_DEPTH) {
      toast.error(`Global supports up to ${MAX_REGION_DEPTH} levels of subregions`);
      return;
    }
    setEditingRegion(null);
    setRegionForm({ name: "", slug: "", desc: "", parentId: parentId ?? 0 });
    setRegionDialogOpen(true);
  };

  const openEditRegion = (region: RegionItem) => {
    setEditingRegion(region);
    setRegionForm({
      name: region.name,
      slug: region.slug,
      desc: region.desc || "",
      parentId: toPositiveID(region.parentId) ?? 0,
    });
    setRegionDialogOpen(true);
  };

  const openCreateSite = (regionId: number | null) => {
    setEditingSite(null);
    setSiteForm({ name: "", slug: "", desc: "", regionId: regionId ?? 0 });
    setSiteDialogOpen(true);
  };

  const openEditSite = (site: SiteItem) => {
    setEditingSite(site);
    setSiteForm({
      name: site.name,
      slug: site.slug,
      desc: site.desc || "",
      regionId: toPositiveID(site.regionId) ?? 0,
    });
    setSiteDialogOpen(true);
  };

  const submitRegion = () => {
    const payload = {
      name: regionForm.name.trim(),
      slug: regionForm.slug.trim(),
      desc: regionForm.desc.trim(),
      parentId: regionForm.parentId > 0 ? regionForm.parentId : null,
    };
    if (!payload.name || !payload.slug) {
      toast.error("Enter a region name and slug");
      return;
    }
    if (editingRegion) {
      updateRegionMut.mutate({ id: editingRegion.id, ...payload });
      return;
    }
    createRegionMut.mutate(payload);
  };

  const submitSite = () => {
    const payload = {
      name: siteForm.name.trim(),
      slug: siteForm.slug.trim(),
      desc: siteForm.desc.trim(),
      regionId: siteForm.regionId > 0 ? siteForm.regionId : null,
    };
    if (!payload.name || !payload.slug) {
      toast.error("Enter a site name and slug");
      return;
    }
    if (editingSite) {
      updateSiteMut.mutate({ id: editingSite.id, ...payload });
      return;
    }
    createSiteMut.mutate(payload);
  };

  const siteRegionOptions = useMemo(() => {
    const out: { id: number; label: string; depth: number }[] = [];
    const walk = (parentId: number, depth: number) => {
      for (const region of regionsByParent.get(parentId) ?? []) {
        out.push({ id: region.id, label: region.name, depth });
        walk(region.id, depth + 1);
      }
    };
    walk(0, 1);
    return out;
  }, [regionsByParent]);

  const regionParentOptions = useMemo(() => {
    const base = siteRegionOptions.filter(
      (option) => (regionDepthMap.get(option.id) ?? 1) < MAX_REGION_DEPTH,
    );
    if (!editingRegion) return base;

    return base.filter((option) => {
      if (option.id === editingRegion.id) return false;
      let parentID = toPositiveID(regionById.get(option.id)?.parentId);
      while (parentID) {
        if (parentID === editingRegion.id) return false;
        parentID = toPositiveID(regionById.get(parentID)?.parentId);
      }
      return true;
    });
  }, [siteRegionOptions, regionDepthMap, editingRegion, regionById]);

  const selectedLabel = useMemo(() => {
    if (selectedType === "global") return "Global";
    if (selectedType === "region") {
      const region = selectedId ? regionById.get(selectedId) : undefined;
      return region ? `Region / ${region.name}` : "Region";
    }
    const site = selectedId
      ? sites.find((s) => s.id === selectedId)
      : undefined;
    return site ? `Site / ${site.name}` : "Site";
  }, [selectedType, selectedId, regionById, sites]);

  const selectedSite = useMemo(() => {
    if (selectedType !== "site" || !selectedId) return undefined;
    return sites.find((s) => s.id === selectedId);
  }, [selectedType, selectedId, sites]);

  const selectedSubtreeRegionIDs = useMemo(() => {
    const out = new Set<number>();
    const walk = (parentID: number) => {
      for (const region of regionsByParent.get(parentID) ?? []) {
        if (out.has(region.id)) continue;
        out.add(region.id);
        walk(region.id);
      }
    };

    if (selectedType === "global") {
      walk(0);
    } else if (selectedType === "region" && selectedId) {
      out.add(selectedId);
      walk(selectedId);
    }
    return out;
  }, [selectedType, selectedId, regionsByParent]);

  const visibleDescendantRegions = useMemo(() => {
    if (selectedType === "site") return [] as RegionItem[];

    const list =
      selectedType === "global"
        ? regions
        : selectedType === "region" && selectedId
          ? regions.filter(
              (r) => selectedSubtreeRegionIDs.has(r.id) && r.id !== selectedId,
            )
          : ([] as RegionItem[]);

    const filtered = keyword
      ? list.filter(
          (r) =>
            matchesKeyword(r.name.toLowerCase(), keyword) ||
            matchesKeyword(r.slug.toLowerCase(), keyword),
        )
      : list;

    return filtered
      .slice()
      .sort(
        (a, b) =>
          (regionDepthMap.get(a.id) ?? 1) - (regionDepthMap.get(b.id) ?? 1) ||
          a.name.localeCompare(b.name),
      );
  }, [
    selectedType,
    selectedId,
    regions,
    selectedSubtreeRegionIDs,
    keyword,
    regionDepthMap,
  ]);

  const visibleDescendantSites = useMemo(() => {
    if (selectedType === "site") return [] as SiteItem[];

    const list =
      selectedType === "global"
        ? sites
        : selectedType === "region" && selectedId
          ? sites.filter((s) => {
              const regionID = toPositiveID(s.regionId);
              return regionID ? selectedSubtreeRegionIDs.has(regionID) : false;
            })
          : ([] as SiteItem[]);

    const filtered = keyword
      ? list.filter(
          (s) =>
            matchesKeyword(s.name.toLowerCase(), keyword) ||
            matchesKeyword(s.slug.toLowerCase(), keyword),
        )
      : list;

    return filtered.slice().sort((a, b) => a.name.localeCompare(b.name));
  }, [selectedType, selectedId, sites, selectedSubtreeRegionIDs, keyword]);

  const selectedSiteProbes = useMemo(() => {
    if (!selectedSite) return [] as ProbeItem[];
    const probeIDs = new Set<number>();
    for (const rel of siteProbes) {
      if (rel.siteId === selectedSite.id) {
        probeIDs.add(rel.probeId);
      }
    }
    const out: ProbeItem[] = [];
    for (const probeID of probeIDs) {
      out.push(
        probeByID.get(probeID) ?? { id: probeID, name: `Probe #${probeID}` },
      );
    }
    return out
      .slice()
      .sort((a, b) =>
        (a.name || `Probe #${a.id}`).localeCompare(b.name || `Probe #${b.id}`),
      );
  }, [selectedSite, siteProbes, probeByID]);

  const allRegionKeys = useMemo(
    () => regions.map((region) => `region-${region.id}`),
    [regions],
  );

  const isTreeFullyExpanded = useMemo(
    () =>
      allRegionKeys.length > 0 &&
      allRegionKeys.every((key) => expanded.has(key)),
    [allRegionKeys, expanded],
  );

  const toggleRegionExpand = (regionId: number) => {
    const key = `region-${regionId}`;
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleExpandAll = () => {
    setExpanded((prev) => {
      const next = new Set(prev);
      const fullyExpanded =
        allRegionKeys.length > 0 && allRegionKeys.every((key) => next.has(key));

      if (fullyExpanded) {
        for (const key of allRegionKeys) {
          next.delete(key);
        }
      } else {
        for (const key of allRegionKeys) {
          next.add(key);
        }
      }
      return next;
    });
  };

  const renderNodeActions = (
    nodeType: NodeType,
    region?: RegionItem,
    site?: SiteItem,
  ) => {
    if (nodeType === "global") {
      return (
        <div className="ml-auto hidden items-center gap-1 group-hover:flex">
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={(e) => {
              e.stopPropagation();
              openCreateRegion(null);
            }}
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={(e) => {
              e.stopPropagation();
              openCreateSite(null);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
      );
    }

    if (nodeType === "region" && region) {
      const depth = regionDepthMap.get(region.id) ?? 1;
      return (
        <div className="ml-auto hidden items-center gap-1 group-hover:flex">
          {depth < MAX_REGION_DEPTH && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={(e) => {
                e.stopPropagation();
                openCreateRegion(region.id);
              }}
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={(e) => {
              e.stopPropagation();
              openCreateSite(region.id);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={(e) => {
              e.stopPropagation();
              openEditRegion(region);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-destructive"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteTarget({
                type: "region",
                id: region.id,
                name: region.name,
              });
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      );
    }

    if (nodeType === "site" && site) {
      return (
        <div className="ml-auto hidden items-center gap-1 group-hover:flex">
          <Badge
            variant="outline"
            className="h-5 px-1.5 text-[10px] font-normal"
          >
            Probes: {siteProbeCountMap.get(site.id) ?? 0}
          </Badge>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={(e) => {
              e.stopPropagation();
              openEditSite(site);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-destructive"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteTarget({ type: "site", id: site.id, name: site.name });
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      );
    }

    return null;
  };

  const renderSiteNode = (site: SiteItem, level: number) => {
    const visible =
      !keyword ||
      matchesKeyword(site.name.toLowerCase(), keyword) ||
      matchesKeyword(site.slug.toLowerCase(), keyword);
    if (!visible) return null;

    const selected = selectedType === "site" && selectedId === site.id;
    return (
      <div
        key={`site-${site.id}`}
        className={cn(
          "group flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent",
          selected && "bg-accent font-medium text-accent-foreground",
        )}
        style={{ paddingLeft: `${level * 18 + 12}px` }}
        onClick={() => {
          setSelectedType("site");
          setSelectedId(site.id);
        }}
      >
        <LayoutGrid className="h-4 w-4 text-muted-foreground" />
        <span className="truncate">{site.name}</span>
        {renderNodeActions("site", undefined, site)}
      </div>
    );
  };

  const renderRegionNode = (region: RegionItem, level: number) => {
    if (!isRegionVisible(region.id)) return null;

    const key = `region-${region.id}`;
    const children = regionsByParent.get(region.id) ?? [];
    const regionSites = sitesByRegion.get(region.id) ?? [];
    const hasChildren = children.length > 0 || regionSites.length > 0;
    const isExpanded = keyword ? true : expanded.has(key);
    const selected = selectedType === "region" && selectedId === region.id;

    return (
      <div key={key} className="space-y-0.5">
        <div
          className={cn(
            "group flex cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-sm hover:bg-accent",
            selected && "bg-accent font-medium text-accent-foreground",
          )}
          style={{ paddingLeft: `${level * 18 + 8}px` }}
          onClick={() => {
            setSelectedType("region");
            setSelectedId(region.id);
          }}
        >
          <button
            type="button"
            className={cn(
              "inline-flex h-5 w-5 items-center justify-center rounded-sm text-muted-foreground",
              !hasChildren && "invisible",
            )}
            onClick={(e) => {
              e.stopPropagation();
              if (hasChildren) toggleRegionExpand(region.id);
            }}
          >
            {isExpanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>
          <Folder className="h-4 w-4 text-muted-foreground" />
          <span className="truncate">{region.name}</span>
          {renderNodeActions("region", region)}
        </div>

        {isExpanded && (
          <div className="space-y-0.5">
            {children.map((child) => renderRegionNode(child, level + 1))}
            {regionSites.map((site) => renderSiteNode(site, level + 1))}
          </div>
        )}
      </div>
    );
  };

  const isBusy =
    createRegionMut.isPending ||
    updateRegionMut.isPending ||
    createSiteMut.isPending ||
    updateSiteMut.isPending;

  return (
    <div className="page-shell min-h-0">
      <div className="page-header">
        <div>
          <h2 className="page-title">Sites</h2>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9"
            onClick={refreshAll}
          >
            <RotateCw className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            className="gap-2"
            onClick={() =>
              openCreateRegion(selectedType === "region" ? selectedId : null)
            }
          >
            <FolderPlus className="h-4 w-4" />
            Add subregion
          </Button>
          <Button
            className="gap-2"
            onClick={() =>
              openCreateSite(
                selectedType === "region"
                  ? selectedId
                  : selectedType === "site"
                    ? toPositiveID(selectedSite?.regionId)
                    : null,
              )
            }
          >
            <Plus className="h-4 w-4" />
            Add site
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-4 overflow-hidden">
        <Card className="w-[340px] shrink-0 overflow-hidden">
          <div className="border-b p-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-9 pl-8"
                  placeholder="Search regions or sites"
                />
              </div>
              <Button
                variant="outline"
                size="icon"
                className="h-9 w-9 shrink-0"
                title={isTreeFullyExpanded ? "Collapse all" : "Expand all"}
                onClick={toggleExpandAll}
              >
                {isTreeFullyExpanded ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
          <ScrollArea className="h-[calc(100vh-280px)]">
            <div className="space-y-1 p-2">
              {(regionsLoading ||
                sitesLoading ||
                siteProbesLoading ||
                probesLoading) && (
                <div className="flex justify-center py-6">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              )}

              <div
                className={cn(
                  "group flex cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-sm hover:bg-accent",
                  selectedType === "global" &&
                    "bg-accent font-medium text-accent-foreground",
                )}
                onClick={() => {
                  setSelectedType("global");
                  setSelectedId(null);
                }}
              >
                <Globe className="h-4 w-4 text-muted-foreground" />
                <span>Global</span>
                {renderNodeActions("global")}
              </div>

              {(regionsByParent.get(0) ?? []).map((root) =>
                renderRegionNode(root, 0),
              )}
              {(sitesByRegion.get(0) ?? []).map((site) =>
                renderSiteNode(site, 0),
              )}
            </div>
          </ScrollArea>
        </Card>

        <div className="min-h-0 flex-1 overflow-hidden">
          {selectedType === "site" && selectedSite ? (
            <Card className="h-full overflow-auto p-4">
              <div className="mb-4 flex items-start justify-between">
                <div>
                  <h3 className="text-lg font-semibold">{selectedSite.name}</h3>
                  <p className="text-sm text-muted-foreground">Site details</p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openEditSite(selectedSite)}
                  >
                    <Pencil className="mr-1 h-3.5 w-3.5" />
                    Edit
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() =>
                      setDeleteTarget({
                        type: "site",
                        id: selectedSite.id,
                        name: selectedSite.name,
                      })
                    }
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-md border p-3">
                  <div className="text-xs text-muted-foreground">Slug</div>
                  <div className="mt-1 font-mono text-sm">
                    {selectedSite.slug}
                  </div>
                </div>
                <div className="rounded-md border p-3">
                  <div className="text-xs text-muted-foreground">
                    Assigned probes
                  </div>
                  <div className="mt-1 text-sm">
                    {siteProbeCountMap.get(selectedSite.id) ?? 0}
                  </div>
                </div>
                <div className="col-span-2 rounded-md border p-3">
                  <div className="text-xs text-muted-foreground">Region</div>
                  <div className="mt-1 text-sm">
                    {(() => {
                      const regionID = toPositiveID(selectedSite.regionId);
                      if (!regionID) return "Global";
                      return regionById.get(regionID)?.name || "Unknown region";
                    })()}
                  </div>
                </div>
                <div className="col-span-2 rounded-md border p-3">
                  <div className="text-xs text-muted-foreground">Description</div>
                  <div className="mt-1 whitespace-pre-wrap text-sm">
                    {selectedSite.desc || "-"}
                  </div>
                </div>
                <div className="rounded-md border p-3">
                  <div className="text-xs text-muted-foreground">Created</div>
                  <div className="mt-1 text-sm">
                    {selectedSite.createdAt
                      ? dayjs(selectedSite.createdAt).format(
                          "YYYY-MM-DD HH:mm:ss",
                        )
                      : "-"}
                  </div>
                </div>
                <div className="rounded-md border p-3">
                  <div className="text-xs text-muted-foreground">Updated</div>
                  <div className="mt-1 text-sm">
                    {selectedSite.updatedAt
                      ? dayjs(selectedSite.updatedAt).format(
                          "YYYY-MM-DD HH:mm:ss",
                        )
                      : "-"}
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-md border">
                <div className="border-b px-3 py-2">
                  <h4 className="text-sm font-semibold">Assigned probes</h4>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>ID</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>IP</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Version</TableHead>
                      <TableHead>Updated</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedSiteProbes.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={6}
                          className="h-16 text-center text-muted-foreground"
                        >
                          No probes assigned
                        </TableCell>
                      </TableRow>
                    ) : (
                      selectedSiteProbes.map((probe) => (
                        <TableRow key={probe.id}>
                          <TableCell>{probe.id}</TableCell>
                          <TableCell>
                            {probe.name || `Probe #${probe.id}`}
                          </TableCell>
                          <TableCell>{probe.ip || "-"}</TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                probe.status === "online"
                                  ? "default"
                                  : "secondary"
                              }
                              className="capitalize"
                            >
                              {probe.status || "unknown"}
                            </Badge>
                          </TableCell>
                          <TableCell>{probe.version || "-"}</TableCell>
                          <TableCell>
                            {probe.updatedAt
                              ? dayjs(probe.updatedAt).format(
                                  "YYYY-MM-DD HH:mm:ss",
                                )
                              : "-"}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          ) : (
            <div className="grid h-full grid-rows-[1fr_1fr] gap-4">
              <Card className="min-h-0 overflow-hidden">
                <div className="border-b px-4 py-3">
                  <h3 className="text-sm font-semibold">
                    Subregions at all levels
                  </h3>
                </div>
                <ScrollArea className="h-[calc(50vh-200px)]">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Slug</TableHead>
                        <TableHead>Level</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleDescendantRegions.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={4}
                            className="h-20 text-center text-muted-foreground"
                          >
                            No subregions
                          </TableCell>
                        </TableRow>
                      ) : (
                        visibleDescendantRegions.map((r) => (
                          <TableRow key={r.id}>
                            <TableCell>
                              <button
                                className="font-medium hover:underline"
                                onClick={() => {
                                  setSelectedType("region");
                                  setSelectedId(r.id);
                                }}
                              >
                                {r.name}
                              </button>
                            </TableCell>
                            <TableCell className="font-mono text-xs">
                              {r.slug}
                            </TableCell>
                            <TableCell>
                              L{regionDepthMap.get(r.id) ?? 1}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => openEditRegion(r)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive"
                                  onClick={() =>
                                    setDeleteTarget({
                                      type: "region",
                                      id: r.id,
                                      name: r.name,
                                    })
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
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

              <Card className="min-h-0 overflow-hidden">
                <div className="border-b px-4 py-3">
                  <h3 className="text-sm font-semibold">
                    Sites at all levels
                  </h3>
                </div>
                <ScrollArea className="h-[calc(50vh-200px)]">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Slug</TableHead>
                        <TableHead>Probes</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleDescendantSites.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={4}
                            className="h-20 text-center text-muted-foreground"
                          >
                            No sites
                          </TableCell>
                        </TableRow>
                      ) : (
                        visibleDescendantSites.map((s) => (
                          <TableRow key={s.id}>
                            <TableCell>
                              <button
                                className="font-medium hover:underline"
                                onClick={() => {
                                  setSelectedType("site");
                                  setSelectedId(s.id);
                                }}
                              >
                                {s.name}
                              </button>
                            </TableCell>
                            <TableCell className="font-mono text-xs">
                              {s.slug}
                            </TableCell>
                            <TableCell>
                              {siteProbeCountMap.get(s.id) ?? 0}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => openEditSite(s)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive"
                                  onClick={() =>
                                    setDeleteTarget({
                                      type: "site",
                                      id: s.id,
                                      name: s.name,
                                    })
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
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
            </div>
          )}
        </div>
      </div>

      <Dialog open={regionDialogOpen} onOpenChange={setRegionDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingRegion ? "Edit region" : "Create region"}</DialogTitle>
            <DialogDescription>
              Global supports up to {MAX_REGION_DEPTH} levels of subregions.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 py-2">
            <div className="space-y-1">
              <Label>Region name</Label>
              <Input
                value={regionForm.name}
                onChange={(e) =>
                  setRegionForm((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g. East China"
              />
            </div>
            <div className="space-y-1">
              <Label>Slug</Label>
              <Input
                value={regionForm.slug}
                onChange={(e) =>
                  setRegionForm((prev) => ({ ...prev, slug: e.target.value }))
                }
                placeholder="e.g. east-china"
              />
            </div>
            <div className="space-y-1">
              <Label>Parent region</Label>
              <Select
                value={String(regionForm.parentId)}
                onValueChange={(v) =>
                  setRegionForm((prev) => ({ ...prev, parentId: Number(v) }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Global</SelectItem>
                  {regionParentOptions.map((option) => (
                    <SelectItem key={option.id} value={String(option.id)}>
                      {option.depth > 1
                        ? `${"　".repeat(option.depth - 1)}└ ${option.label}`
                        : option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Textarea
                value={regionForm.desc}
                onChange={(e) =>
                  setRegionForm((prev) => ({ ...prev, desc: e.target.value }))
                }
                placeholder="Optional"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRegionDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={submitRegion} disabled={isBusy}>
              {isBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={siteDialogOpen} onOpenChange={setSiteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingSite ? "Edit site" : "Create site"}</DialogTitle>
            <DialogDescription>
              Sites can belong to Global or to a region up to {MAX_REGION_DEPTH}{" "}
              levels deep. Only sites can have probes.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 py-2">
            <div className="space-y-1">
              <Label>Site name</Label>
              <Input
                value={siteForm.name}
                onChange={(e) =>
                  setSiteForm((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g. Shanghai DC 1"
              />
            </div>
            <div className="space-y-1">
              <Label>Slug</Label>
              <Input
                value={siteForm.slug}
                onChange={(e) =>
                  setSiteForm((prev) => ({ ...prev, slug: e.target.value }))
                }
                placeholder="e.g. shanghai-1"
              />
            </div>
            <div className="space-y-1">
              <Label>Region</Label>
              <Select
                value={String(siteForm.regionId)}
                onValueChange={(v) =>
                  setSiteForm((prev) => ({ ...prev, regionId: Number(v) }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Global</SelectItem>
                  {siteRegionOptions.map((option) => (
                    <SelectItem key={option.id} value={String(option.id)}>
                      {option.depth > 1
                        ? `${"　".repeat(option.depth - 1)}└ ${option.label}`
                        : option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Textarea
                value={siteForm.desc}
                onChange={(e) =>
                  setSiteForm((prev) => ({ ...prev, desc: e.target.value }))
                }
                placeholder="Optional"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSiteDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submitSite} disabled={isBusy}>
              {isBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete this {deleteTarget?.type === "region" ? "region" : "site"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              You are about to delete “{deleteTarget?.name}”. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              onClick={() => {
                if (!deleteTarget) return;
                if (deleteTarget.type === "region") {
                  deleteRegionMut.mutate(deleteTarget.id);
                } else {
                  deleteSiteMut.mutate(deleteTarget.id);
                }
              }}
            >
              Confirm deletion
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
