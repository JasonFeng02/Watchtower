import React, { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import {
  ChevronRight,
  ChevronDown,
  Globe,
  MapPin,
  Search,
  Folder,
  Loader2,
  Plus,
  Pencil,
  PlusSquare,
  LayoutGrid,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface ResourceTreeProps {
  onSelect: (type: "global" | "region" | "site", id: number | null) => void;
  onAddRegion?: (parentId: number | null) => void;
  onAddSite?: (regionId: number | null) => void;
  onEdit?: (type: "region" | "site", id: number) => void;
  selectedId: number | null;
  selectedType: "global" | "region" | "site";
  showSites?: boolean;
}

export function ResourceTree({
  onSelect,
  onAddRegion,
  onAddSite,
  onEdit,
  selectedId,
  selectedType,
  showSites = true,
}: ResourceTreeProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set(["global"]));

  const { data: regions = [], isLoading: loadingRegions } = useQuery({
    queryKey: ["regions"],
    queryFn: () => apiGet("/regions"),
  });

  const { data: sites = [], isLoading: loadingSites } = useQuery({
    queryKey: ["sites"],
    queryFn: () => apiGet("/sites"),
  });

  // Auto-expand parents of selected node
  useEffect(() => {
    if (selectedId === null) return;
    
    const newExpanded = new Set(expandedIds);
    if (selectedType === "site") {
      const site = (Array.isArray(sites) ? sites : []).find(s => s.id === selectedId);
      if (site?.regionId) {
        let currentRegId = site.regionId;
        while (currentRegId) {
          newExpanded.add(`region-${currentRegId}`);
          const reg = (Array.isArray(regions) ? regions : []).find(r => r.id === currentRegId);
          currentRegId = reg?.parentId;
        }
      }
    } else if (selectedType === "region") {
      let currentRegId = selectedId;
      while (currentRegId) {
        newExpanded.add(`region-${currentRegId}`);
        const reg = (Array.isArray(regions) ? regions : []).find(r => r.id === currentRegId);
        currentRegId = reg?.parentId;
      }
    }
    
    if (newExpanded.size !== expandedIds.size) {
      setExpandedIds(newExpanded);
    }
  }, [selectedId, selectedType, regions, sites]);

  const toggleExpand = (e: React.MouseEvent, key: string) => {
    e.stopPropagation();
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const treeData = useMemo(() => {
    if (!Array.isArray(regions)) return { regions: [], sites: [] };

    const buildTree = (parentId: number | null = null): any[] => {
      return regions
        .filter((r: any) => r.parentId === (parentId || 0) || r.parentId === parentId) // Handle 0 or null
        .map((r: any) => {
          const children = buildTree(r.id);
          const childSites = (Array.isArray(sites) ? sites : []).filter((s: any) => s.regionId === r.id);
          return {
            ...r,
            type: "region",
            children,
            sites: childSites,
          };
        });
    };

    // Root level: Regions with no parent
    const rootRegions = buildTree(null);
    // Root level: Sites with no region
    const rootSites = (Array.isArray(sites) ? sites : []).filter((s: any) => !s.regionId || s.regionId === 0);

    return { regions: rootRegions, sites: rootSites };
  }, [regions, sites]);

  const renderActionButtons = (item: any, type: "global" | "region" | "site") => {
    return (
      <div className="hidden group-hover:flex items-center gap-0.5 ml-auto">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onClick={(e) => {
                e.stopPropagation();
                if (type === "global") onAddRegion?.(null);
                else if (type === "region") onAddRegion?.(item.id);
              }}
            >
              <PlusSquare className="h-3.5 w-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">添加子区域</TooltipContent>
        </Tooltip>

        {type !== "global" && (
           <Tooltip>
           <TooltipTrigger asChild>
             <Button
               variant="ghost"
               size="icon"
               className="h-6 w-6 text-muted-foreground hover:text-foreground"
               onClick={(e) => {
                 e.stopPropagation();
                 onEdit?.(type as "region" | "site", item.id);
               }}
             >
               <Pencil className="h-3.5 w-3.5" />
             </Button>
           </TooltipTrigger>
           <TooltipContent side="top">编辑</TooltipContent>
         </Tooltip>
        )}

        {(type === "global" || type === "region") && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground hover:text-foreground"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddSite?.(type === "global" ? null : item.id);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">添加站点</TooltipContent>
          </Tooltip>
        )}
      </div>
    );
  };

  const renderSite = (site: any, level: number) => {
    const isSiteSelected = selectedType === "site" && selectedId === site.id;
    if (searchQuery && !site.name.toLowerCase().includes(searchQuery.toLowerCase())) return null;

    return (
      <div
        key={`site-${site.id}`}
        className={cn(
          "flex items-center gap-2 py-1.5 px-3 rounded-md cursor-pointer text-sm hover:bg-accent hover:text-accent-foreground transition-colors group",
          isSiteSelected && "bg-accent text-accent-foreground font-medium",
        )}
        style={{ paddingLeft: `${level * 16 + 24}px` }}
        onClick={() => onSelect("site", site.id)}
      >
        <LayoutGrid className="h-4 w-4 text-muted-foreground shrink-0" />
        <span className="truncate">{site.name}</span>
        {renderActionButtons(site, "site")}
      </div>
    );
  };

  const renderRegion = (item: any, level: number) => {
    const key = `region-${item.id}`;
    const isExpanded = expandedIds.has(key) || !!searchQuery;
    const hasChildren = item.children.length > 0 || (showSites && item.sites.length > 0);
    const isSelected = selectedType === "region" && selectedId === item.id;

    // Simplistic recursive check if any child/site matches
    const hasMatchingChild = (node: any): boolean => {
      if (node.name.toLowerCase().includes(searchQuery.toLowerCase())) return true;
      if (node.children.some((c: any) => hasMatchingChild(c))) return true;
      if (showSites && node.sites.some((s: any) => s.name.toLowerCase().includes(searchQuery.toLowerCase()))) return true;
      return false;
    };

    if (searchQuery && !hasMatchingChild(item)) return null;

    return (
      <div key={key} className="mt-0.5">
        <div
          className={cn(
            "flex items-center gap-1 py-1.5 px-2 rounded-md cursor-pointer text-sm hover:bg-accent hover:text-accent-foreground transition-colors group",
            isSelected && "bg-accent text-accent-foreground font-medium",
          )}
          style={{ paddingLeft: `${level * 16 + 8}px` }}
          onClick={() => onSelect("region", item.id)}
        >
          <div
            onClick={(e) => hasChildren ? toggleExpand(e, key) : e.stopPropagation()}
            className={cn(
              "p-0.5 hover:bg-muted rounded text-muted-foreground group-hover:text-foreground shrink-0",
              !hasChildren && "opacity-0 cursor-default"
            )}
          >
            {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </div>
          <Folder className="h-4 w-4 text-muted-foreground shrink-0" />
          <span className="truncate">{item.name}</span>
          {renderActionButtons(item, "region")}
        </div>

        {isExpanded && (
          <div className="space-y-0.5">
            {item.children.map((c: any) => renderRegion(c, level + 1))}
            {showSites && item.sites.map((s: any) => renderSite(s, level + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-full w-[280px] shrink-0 flex-col rounded-xl border bg-card">
        <div className="space-y-4 p-4">
          <div className="flex items-center justify-between px-2">
            <span className="text-sm font-semibold text-foreground">
              站点管理
            </span>
          </div>
          <div className="relative px-2">
            <Search className="absolute left-5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="搜索"
              className="h-9 pl-9"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <ScrollArea className="flex-1">
          <div className="px-3 pb-4 space-y-1">
            {(loadingRegions || loadingSites) && (
              <div className="flex justify-center p-4">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            )}

            {/* Root: Global Node */}
            <div
              className={cn(
                "flex items-center gap-2 py-1.5 px-3 rounded-md cursor-pointer text-sm hover:bg-accent hover:text-accent-foreground transition-colors group",
                selectedType === "global" && "bg-accent text-accent-foreground font-medium",
              )}
              onClick={() => onSelect("global", null)}
            >
              <Globe className="h-4 w-4 text-muted-foreground shrink-0" />
              <span>全局</span>
              {renderActionButtons(null, "global")}
            </div>

            <div className="mt-1">
              {treeData.regions.map((root: any) => renderRegion(root, 0))}
              {showSites && treeData.sites.map((site: any) => renderSite(site, 0))}
            </div>
          </div>
        </ScrollArea>
      </div>
    </TooltipProvider>
  );
}
