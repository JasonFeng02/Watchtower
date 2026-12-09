import { useMutation, useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { Database, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api, apiGet, apiPost, apiPut } from "@/lib/api";

const databaseNames = { city: "GeoLite2 City", asn: "GeoLite2 ASN" } as const;
type DatabaseKind = keyof typeof databaseNames;
type DatabaseInfo = {
  buildEpoch: number;
  release?: string;
  source: "online" | "offline";
};
type DatabaseStatus = {
  databases: Record<DatabaseKind, DatabaseInfo | null>;
  checking: boolean;
  autoUpdate: boolean;
  lastError?: string;
};

function describeDatabase(info: DatabaseInfo) {
  const built = dayjs.unix(info.buildEpoch).format("YYYY-MM-DD HH:mm");
  const source = info.source === "online" ? "在线更新" : "离线导入";
  return [`构建时间 ${built}`, source, info.release].filter(Boolean).join(" · ");
}

export function IpDatabaseCard() {
  const status = useQuery({
    queryKey: ["ip-database"],
    queryFn: () => apiGet<DatabaseStatus>("/sys/ipdb"),
    refetchInterval: (query) => query.state.data?.checking ? 2000 : false,
  });
  const update = useMutation({
    mutationFn: () => apiPost("/sys/ipdb/check"),
    onSuccess: () => toast.success("已开始检查数据库更新"),
    onSettled: () => status.refetch(),
    onError: (error) => toast.error(error.message),
  });
  const upload = useMutation({
    mutationFn: ({ kind, file }: { kind: DatabaseKind; file: File }) => {
      const body = new FormData();
      body.append("file", file);
      return api(`/sys/ipdb/${kind}/upload`, { method: "POST", body });
    },
    onSuccess: (_, { kind }) => toast.success(`${databaseNames[kind]} 已导入`),
    onSettled: () => status.refetch(),
    onError: (error) => toast.error(error.message),
  });
  const setAutoUpdate = useMutation({
    mutationFn: (autoUpdate: boolean) => apiPut("/sys/ipdb", { autoUpdate }),
    onSettled: () => status.refetch(),
    onError: (error) => toast.error(error.message),
  });
  const checking = !!status.data?.checking || update.isPending;
  const busy = checking || upload.isPending;
  const missingStatus = status.data ? "尚未安装" : status.isPending ? "正在读取…" : "状态未知";

  return (
    <Card className="border-primary/20 shadow-sm">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Database className="h-4 w-4" /> IP 数据库
          </CardTitle>
        </div>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => update.mutate()}>
          <Download className="h-4 w-4" /> {checking ? "正在检查更新…" : "检查并更新"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-2">
          <Switch
            id="ipdb-auto-update"
            checked={setAutoUpdate.isPending ? setAutoUpdate.variables : status.data?.autoUpdate ?? true}
            disabled={!status.data || setAutoUpdate.isPending}
            onCheckedChange={(enabled) => setAutoUpdate.mutate(enabled)}
          />
          <Label htmlFor="ipdb-auto-update">每日自动检查更新</Label>
        </div>
        {status.error && <p role="alert" className="text-sm text-destructive">无法读取数据库状态：{status.error.message}</p>}
        {status.data?.lastError && <p role="alert" className="text-sm text-destructive">最近更新失败：{status.data.lastError}</p>}
        {(["city", "asn"] as const).map((kind) => {
          const info = status.data?.databases[kind];
          return (
            <div key={kind} className="grid gap-2 border-t pt-3 sm:grid-cols-2 sm:items-center">
              <div>
                <div className="text-sm font-medium">{databaseNames[kind]}</div>
                <div className="text-sm text-muted-foreground">
                  {info ? describeDatabase(info) : missingStatus}
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`ipdb-${kind}-file`}>
                  {upload.isPending && upload.variables?.kind === kind ? "正在导入…" : "离线导入 .mmdb"}
                  <span className="sr-only">（{databaseNames[kind]}）</span>
                </Label>
                <Input
                  id={`ipdb-${kind}-file`}
                  type="file"
                  accept=".mmdb"
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) upload.mutate({ kind, file });
                  }}
                />
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
