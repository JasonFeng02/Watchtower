import { useMemo, useState } from "react";
import { escapeHTML } from "@/lib/html";
import ReactECharts from "echarts-for-react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Network, RotateCw, Search } from "lucide-react";

import { apiGet } from "@/lib/api";
import { chartTheme } from "@/lib/echarts-theme";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

const TYPE_OPTIONS = ["region", "site", "probe", "task", "dimension", "alert_policy", "action"];

function statusColor(status: string) {
  if (status === "critical" || status === "firing" || status === "offline") return "#ef4444";
  if (status === "warning") return "#f59e0b";
  if (status === "healthy" || status === "online") return "#10b981";
  return "#64748b";
}

export function TopologyPage() {
  const [targetType, setTargetType] = useState("task");
  const [targetId, setTargetId] = useState("");

  const graphQuery = useQuery({
    queryKey: ["topology", "graph"],
    queryFn: () => apiGet("/topology/graph"),
    refetchInterval: 60000,
  });
  const impactQuery = useQuery({
    queryKey: ["topology", "impact", targetType, targetId],
    queryFn: () => apiGet("/topology/impact", { type: targetType, id: Number(targetId) }),
    enabled: Number(targetId) > 0,
  });

  const active = (impactQuery.data as any) || (graphQuery.data as any) || {};
  const nodes = Array.isArray(active.nodes) ? active.nodes : [];
  const edges = Array.isArray(active.edges) ? active.edges : [];
  const summary = active.summary || {};
  const theme = chartTheme();

  const option = useMemo(() => {
    return {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "item",
        formatter: (params: any) => {
          if (params.dataType === "edge") return escapeHTML(params.data?.label || params.data?.type || "");
          const node = params.data || {};
          return `${escapeHTML(node.name)}<br/>${escapeHTML(node.categoryName || node.type)}<br/>${escapeHTML(node.status || "")}`;
        },
      },
      legend: [{ top: 0, textStyle: { color: theme.mutedForeground } }],
      series: [
        {
          type: "graph",
          layout: "force",
          roam: true,
          draggable: true,
          top: 36,
          label: { show: true, color: theme.foreground, fontSize: 11 },
          force: { repulsion: 180, edgeLength: 90 },
          categories: TYPE_OPTIONS.map((name) => ({ name })),
          data: nodes.map((node: any) => ({
            id: node.id,
            name: node.label,
            type: node.type,
            category: Math.max(TYPE_OPTIONS.indexOf(node.type), 0),
            categoryName: node.type,
            status: node.status,
            symbolSize: node.alertCount ? 34 : 26,
            itemStyle: { color: statusColor(node.status) },
          })),
          links: edges.map((edge: any) => ({
            source: edge.from,
            target: edge.to,
            label: edge.label,
            type: edge.type,
            lineStyle: { color: theme.border },
          })),
          emphasis: { focus: "adjacency" },
        },
      ],
    };
  }, [edges, nodes, theme.border, theme.foreground, theme.mutedForeground]);

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">拓扑影响面</h2>
        </div>
        <div className="page-toolbar">
          <Select value={targetType} onValueChange={setTargetType}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              {TYPE_OPTIONS.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="w-32 pl-8" type="number" min={1} placeholder="ID" value={targetId} onChange={(e) => setTargetId(e.target.value)} />
          </div>
          <Button variant="outline" size="icon" onClick={() => { graphQuery.refetch(); impactQuery.refetch(); }}>
            <RotateCw className={`h-4 w-4 ${graphQuery.isFetching || impactQuery.isFetching ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Network className="h-4 w-4" />
              {impactQuery.data ? "影响面子图" : "全量资源图"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {graphQuery.isLoading ? (
              <div className="flex h-[560px] items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : nodes.length === 0 ? (
              <div className="flex h-[560px] items-center justify-center text-muted-foreground">暂无拓扑数据</div>
            ) : (
              <ReactECharts option={option} style={{ height: 560, width: "100%" }} notMerge />
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">摘要</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {Object.entries(summary).length === 0 ? (
                <div className="text-sm text-muted-foreground">暂无摘要</div>
              ) : (
                Object.entries(summary).map(([key, value]) => (
                  <div key={key} className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">{key}</span>
                    <Badge variant="secondary">{String(value)}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>类型</TableHead>
                  <TableHead>节点</TableHead>
                  <TableHead>状态</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {nodes.slice(0, 20).map((node: any) => (
                  <TableRow key={node.id}>
                    <TableCell className="text-xs">{node.type}</TableCell>
                    <TableCell className="max-w-[150px] truncate text-xs" title={node.label}>{node.label}</TableCell>
                    <TableCell><Badge variant="outline">{node.status || "-"}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </div>
      </div>
    </div>
  );
}
