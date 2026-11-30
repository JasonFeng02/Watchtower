import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Layers3,
  LockKeyhole,
  Loader2,
  Network,
  Route,
} from "lucide-react";

import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { apiGet } from "@/lib/api";

type LicenseInfo = {
  license?: {
    modules?: {
      ipam?: number;
    };
  };
};

type IPAMOverview = {
  subnetCount: number;
  totalIps: number;
  usableIps: number;
  usedIps: number;
  ipUsage: string;
  utilization: number;
  vlanCount: number;
  addressUsage: {
    unused: number;
    recent: number;
    used: number;
  };
  highUtilizationSubnets: Array<{
    id: number;
    name: string;
    cidr: string;
    usedCount: number;
    usableIps: number;
    utilization: number;
  }>;
};

const emptyOverview: IPAMOverview = {
  subnetCount: 0,
  totalIps: 0,
  usableIps: 0,
  usedIps: 0,
  ipUsage: "0/0",
  utilization: 0,
  vlanCount: 0,
  addressUsage: {
    unused: 0,
    recent: 0,
    used: 0,
  },
  highUtilizationSubnets: [],
};

function normalizeOverview(raw?: Partial<IPAMOverview> | null): IPAMOverview {
  if (!raw || typeof raw !== "object") {
    return emptyOverview;
  }
  return {
    ...emptyOverview,
    ...raw,
    ipUsage: raw.ipUsage || emptyOverview.ipUsage,
    addressUsage: {
      ...emptyOverview.addressUsage,
      ...(raw.addressUsage || {}),
    },
    highUtilizationSubnets: Array.isArray(raw.highUtilizationSubnets)
      ? raw.highUtilizationSubnets
      : [],
  };
}

export function OverviewPage() {
  const { data: licenseInfo, isLoading: licenseLoading, error: licenseError } = useQuery({
    queryKey: ["entitlements"],
    queryFn: () => apiGet<LicenseInfo>("/auth/entitlements"),
  });
  const ipamAuthorized = licenseInfo?.license?.modules?.ipam === 1;

  const { data: rawOverview, isLoading: overviewLoading } =
    useQuery({
      queryKey: ["ipam-overview"],
      queryFn: () => apiGet<IPAMOverview>("/ipam/overview"),
      enabled: ipamAuthorized,
    });
  const overview = normalizeOverview(rawOverview);

  const loading = licenseLoading || overviewLoading;

  return (
    <div className="page-shell min-h-0 overflow-hidden">
      <div className="page-header">
        <h2 className="page-title">IPAM概览</h2>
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
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              icon={Network}
              label="当前子网总数"
              value={loading ? "-" : String(overview.subnetCount)}
            />
            <MetricCard
              icon={Route}
              label="IP地址总数"
              value={loading ? "-" : String(overview.totalIps)}
            />
            <MetricCard
              icon={Activity}
              label="IP地址占用数/总数"
              value={loading ? "-" : overview.ipUsage}
            />
            <MetricCard
              icon={Layers3}
              label="总使用率 / VLAN数目"
              value={loading ? "-" : `${overview.utilization}%`}
              footer={loading ? "" : `VLAN ${overview.vlanCount}`}
              progress={overview.utilization}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <AddressUsageChart loading={loading} data={overview.addressUsage} />
            <HighUtilizationChart
              loading={loading}
              items={overview.highUtilizationSubnets}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function AddressUsageChart({
  loading,
  data,
}: {
  loading: boolean;
  data: IPAMOverview["addressUsage"];
}) {
  const bars = [
    {
      key: "unused",
      label: "未使用",
      value: data.unused,
      className: "bg-slate-200",
    },
    {
      key: "recent",
      label: "30天内使用",
      value: data.recent,
      className: "bg-sky-500",
    },
    {
      key: "used",
      label: "正在使用",
      value: data.used,
      className: "bg-emerald-500",
    },
  ];
  const max = Math.max(1, ...bars.map((item) => item.value));

  return (
    <Card className="rounded-lg p-4">
      <div className="mb-4">
        <div className="text-base font-semibold">地址使用情况统计</div>
      </div>
      {loading ? (
        <div className="flex h-64 items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : (
        <div className="flex h-64 items-end gap-4 border-b border-l px-4 pt-4">
          {bars.map((item) => {
            const height = Math.max(6, Math.round((item.value / max) * 100));
            return (
              <div
                key={item.key}
                className="flex min-w-0 flex-1 flex-col items-center gap-2"
              >
                <div className="text-sm font-medium">{item.value}</div>
                <div className="flex h-44 w-full items-end justify-center">
                  <div
                    className={`w-full max-w-[96px] rounded-t-md ${item.className}`}
                    style={{ height: `${height}%` }}
                  />
                </div>
                <div className="text-center text-sm text-muted-foreground">
                  {item.label}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function HighUtilizationChart({
  loading,
  items,
}: {
  loading: boolean;
  items: IPAMOverview["highUtilizationSubnets"];
}) {
  return (
    <Card className="rounded-lg p-4">
      <div className="mb-4">
        <div className="text-base font-semibold">高利用率子网</div>
      </div>
      {loading ? (
        <div className="flex h-64 items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : items.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
          暂无数据
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const label = item.name ? `${item.name}（${item.cidr}）` : item.cidr;
            const utilization = Math.max(0, Math.min(100, item.utilization));
            return (
              <div
                key={item.id}
                className="grid grid-cols-[minmax(140px,220px)_1fr_64px] items-center gap-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium" title={label}>
                    {label}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {item.usedCount}/{item.usableIps}
                  </div>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-amber-500"
                    style={{ width: `${utilization}%` }}
                  />
                </div>
                <div className="text-right text-sm font-medium">{item.utilization}%</div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  footer,
  progress,
}: {
  icon: typeof Network;
  label: string;
  value: string;
  footer?: string;
  progress?: number;
}) {
  return (
    <Card className="rounded-lg p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm text-muted-foreground">{label}</div>
          <div className="mt-2 text-3xl font-semibold">{value}</div>
        </div>
        <div className="rounded-md border p-2 text-muted-foreground">
          <Icon className="h-5 w-5" />
        </div>
      </div>
      {progress !== undefined && <Progress className="mt-4" value={progress} />}
      {footer && <div className="mt-3 text-sm text-muted-foreground">{footer}</div>}
    </Card>
  );
}
