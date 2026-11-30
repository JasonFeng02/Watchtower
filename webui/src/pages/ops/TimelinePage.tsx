import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import {
  AlertTriangle,
  Activity,
  History,
  Loader2,
  RotateCw,
  Settings,
} from "lucide-react";

import { apiGet } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useState } from "react";

function eventIcon(type: string) {
  if (type === "alert") return AlertTriangle;
  if (type === "probe") return Activity;
  return Settings;
}

export function TimelinePage() {
  const [limit, setLimit] = useState("100");
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["timeline", limit],
    queryFn: () => apiGet("/timeline", { limit: Number(limit) || 100 }),
    refetchInterval: 30000,
  });
  const items = Array.isArray((data as any)?.items) ? (data as any).items : [];

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">事件时间线</h2>
        </div>
        <div className="page-toolbar">
          <Input
            className="w-28"
            type="number"
            min={20}
            max={500}
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
          />
          <Button variant="outline" size="icon" onClick={() => refetch()}>
            <RotateCw
              className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
            />
          </Button>
        </div>
      </div>

      <Card className="p-0">
        {isLoading ? (
          <div className="flex h-40 items-center justify-center text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-muted-foreground">
            暂无事件
          </div>
        ) : (
          <div className="divide-y">
            {items.map((item: any, index: number) => {
              const Icon = eventIcon(item.type);
              return (
                <div
                  key={`${item.type}-${item.time}-${index}`}
                  className="grid gap-3 p-4 md:grid-cols-[190px_1fr]"
                >
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <History className="h-4 w-4" />
                    {dayjs(item.time).format("YYYY-MM-DD HH:mm:ss")}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Icon className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">{item.title || "-"}</span>
                      <Badge
                        variant={
                          item.type === "alert" ? "destructive" : "outline"
                        }
                      >
                        {item.type}
                      </Badge>
                      {item.status ? (
                        <Badge variant="secondary">{item.status}</Badge>
                      ) : null}
                    </div>
                    <div className="mt-1 text-sm text-muted-foreground">
                      {item.resource || "-"}
                      {item.target ? ` / ${item.target}` : ""}
                      {item.taskName ? ` / ${item.taskName}` : ""}
                      {item.probeName ? ` / ${item.probeName}` : ""}
                      {item.actor ? ` / ${item.actor}` : ""}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
