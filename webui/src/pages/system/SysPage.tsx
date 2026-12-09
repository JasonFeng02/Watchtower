import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IpDatabaseCard } from "./IpDatabaseCard";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader as UITableHeader,
  TableRow,
} from "@/components/ui/table";
import { api, apiGet, apiPost, apiPut } from "@/lib/api";
import { toast } from "sonner";
import { useEffect, useState, type ChangeEvent } from "react";
import dayjs from "dayjs";
import {
  Server,
  Cpu,
  HardDrive,
  MemoryStick,
  CheckCircle2,
  XCircle,
  Globe,
  Settings,
  Clock,
  Download,
  Upload,
  FileJson,
  Copy,
  AlertTriangle,
} from "lucide-react";

function parseTimestampMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1_000_000_000_000 ? value * 1000 : value;
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return 0;
    if (/^\d+$/.test(text)) {
      const num = Number(text);
      if (!Number.isFinite(num)) return 0;
      return num < 1_000_000_000_000 ? num * 1000 : num;
    }
    const normalized = text.includes(" ") ? text.replace(" ", "T") : text;
    const parsed = dayjs(normalized).valueOf();
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function formatDateTime(value: unknown): string {
  const ts = parseTimestampMs(value);
  if (ts <= 0) return "-";
  return dayjs(ts).format("YYYY-MM-DD HH:mm:ss");
}

function extractIssuerCommonName(value: unknown): string {
  const issuer = String(value || "").trim();
  if (!issuer) return "";

  const parts = issuer
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  for (const part of parts) {
    if (part.startsWith("CN=")) {
      return part.slice(3).trim();
    }
  }
  return "";
}

type UpgradeStatusData = {
  batch?: {
    id: number;
    version: string;
    buildTime: string;
    triggeredAt: string;
  };
  summary?: {
    total: number;
    pendingOffline: number;
    dispatched: number;
    dispatchFailed: number;
    success: number;
    failed: number;
  };
  targets?: Array<{
    id: number;
    probeId: number;
    probeName: string;
    onlineAtDispatch: boolean;
    status: string;
    oldVersion?: string;
    newVersion?: string;
    error?: string;
    lastDispatchAt?: string;
    lastReportAt?: string;
    retryCount?: number;
  }>;
};

type LicenseInfo = {
  status?: string;
  valid?: boolean;
  message?: string;
  installId?: string;
  customerName?: string;
  licenseId?: string;
  serialNumber?: string;
  issuer?: string;
  subject?: string;
  issuedAt?: string;
  notBefore?: string;
  notAfter?: string;
  validityDays?: number;
  expiresAt?: string;
  remainingDays?: number;
  reserved?: {
    reserved1?: string;
    reserved2?: string;
    reserved3?: string;
    reserved4?: string;
  };
  limits?: {
    maxProbes?: number;
    maxTasks?: number;
    minTaskIntervalSeconds?: number;
    maxBoundProbesPerTask?: number;
  };
  usage?: {
    currentProbes?: number;
    currentTasks?: number;
    currentMaxBoundProbesPerTask?: number;
  };
  violations?: string[];
  overLimit?: boolean;
  cleanupMode?: boolean;
  expiryWarning?: {
    thresholdDays?: number;
    remainingDays?: number;
    level?: string;
    title?: string;
    message?: string;
    dataId?: string;
    timestamp?: string;
    expiresAt?: string;
  };
  invalidProbes?: Array<{
    id: number;
    name?: string;
    reason?: string;
  }>;
  invalidTasks?: Array<{
    id: number;
    name?: string;
    reason?: string;
  }>;
  invalidBindings?: Array<{
    taskId: number;
    taskName?: string;
    probeId: number;
    probeName?: string;
    reason?: string;
  }>;
  source?: {
    license?: string;
    issuer?: string;
  };
  hardware?: {
    hostId?: string;
    platform?: string;
    platformVersion?: string;
    kernelArch?: string;
    cpuModels?: string[];
    physicalCpuCount?: number;
    logicalCpuCount?: number;
    memoryTotalBytes?: number;
    diskTotalBytes?: number[];
    macAddresses?: string[];
  };
};

type ImportConfigResult = {
  license?: LicenseInfo;
};

function formatUpgradeStatus(status?: string) {
  switch (status) {
    case "pending_offline":
      return "离线待升级";
    case "dispatched":
      return "已下发";
    case "dispatch_failed":
      return "下发失败";
    case "success":
      return "升级成功";
    case "failed":
      return "升级失败";
    default:
      return status || "未知";
  }
}

function upgradeBadgeVariant(
  status?: string,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "success":
      return "default";
    case "failed":
    case "dispatch_failed":
      return "destructive";
    case "dispatched":
      return "secondary";
    default:
      return "outline";
  }
}

function licenseBadgeVariant(
  status?: string,
  valid?: boolean,
): "default" | "secondary" | "destructive" | "outline" {
  if (valid) return "default";
  switch (status) {
    case "missing":
      return "secondary";
    case "invalid":
      return "destructive";
    default:
      return "outline";
  }
}

export function SysPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: sysInfo } = useQuery({
    queryKey: ["sysInfo"],
    queryFn: () => apiGet("/sys/monitor"),
    refetchInterval: 5000,
  });

  const { data: licenseInfo, refetch: refetchLicense } = useQuery({
    queryKey: ["licenseInfo"],
    queryFn: () =>
      apiGet<{
        server_base_url?: string;
        nats_url?: string;
        probe_offline_seconds?: number;
        license?: LicenseInfo;
      }>("/sys/license"),
  });

  const { data: latestProber, refetch: refetchProber } = useQuery({
    queryKey: ["latestProber"],
    queryFn: () => apiGet("/prober/latest"),
    retry: false,
  });

  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isLicenseOpen, setIsLicenseOpen] = useState(false);
  const [serverUrl, setServerUrl] = useState("");
  const [natsUrl, setNatsUrl] = useState("");
  const [probeOfflineSeconds, setProbeOfflineSeconds] = useState("180");
  const [licensePem, setLicensePem] = useState("");
  const [licenseFileName, setLicenseFileName] = useState("");
  const [isInstallingLicense, setIsInstallingLicense] = useState(false);
  const [licenseImportError, setLicenseImportError] = useState("");

  const [isOtaOpen, setIsOtaOpen] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUpgradeStatusOpen, setIsUpgradeStatusOpen] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [isExportingConfig, setIsExportingConfig] = useState(false);
  const [isImportingConfig, setIsImportingConfig] = useState(false);
  const [pendingImportText, setPendingImportText] = useState<string>("");
  const [pendingImportName, setPendingImportName] = useState<string>("");
  const [isImportConfirmOpen, setIsImportConfirmOpen] = useState(false);

  const { data: upgradeStatus, refetch: refetchUpgradeStatus } = useQuery({
    queryKey: ["prober-upgrade-status", selectedBatchId],
    queryFn: async () => {
      try {
        if (!selectedBatchId) return null;
        return await apiGet<UpgradeStatusData>(
          `/prober/upgrade/status/${selectedBatchId}`,
        );
      } catch {
        return null;
      }
    },
    enabled: isUpgradeStatusOpen && !!selectedBatchId,
    retry: false,
    refetchInterval: isUpgradeStatusOpen && selectedBatchId ? 5000 : false,
  });

  useEffect(() => {
    if (licenseInfo) {
      setServerUrl(licenseInfo.server_base_url || "");
      setNatsUrl(licenseInfo.nats_url || "");
      setProbeOfflineSeconds(String(licenseInfo.probe_offline_seconds || 180));
    }
  }, [licenseInfo]);

  const resetLicenseUploadState = () => {
    setLicensePem("");
    setLicenseFileName("");
    setIsInstallingLicense(false);
    setLicenseImportError("");
  };

  const handleLicenseDialogChange = (open: boolean) => {
    setIsLicenseOpen(open);
    if (!open) {
      resetLicenseUploadState();
      return;
    }
    setLicensePem("");
    setLicenseFileName("");
    setLicenseImportError("");
  };

  const installLicense = async (nextLicensePem: string) => {
    if (!nextLicensePem.trim()) {
      return;
    }
    setIsInstallingLicense(true);
    setLicenseImportError("");
    try {
      const nextState = await apiPut<LicenseInfo>("/sys/license", {
        licensePem: nextLicensePem.trim(),
      });
      qc.setQueryData(
        ["licenseInfo"],
        (
          prev:
            | {
                server_base_url?: string;
                nats_url?: string;
                probe_offline_seconds?: number;
                license?: LicenseInfo;
              }
            | undefined,
        ) => ({
          ...(prev || {}),
          license: nextState,
        }),
      );
      toast.success("授权证书校验通过，已即时生效");
      setIsLicenseOpen(false);
      resetLicenseUploadState();
      void refetchLicense();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setLicenseImportError(message);
      toast.error(`授权安装失败：${message}`);
    } finally {
      setIsInstallingLicense(false);
    }
  };

  const readTextFile = async (file: File) => {
    const body = (await file.text()).trim();
    if (!body) {
      throw new Error(`文件 ${file.name} 为空`);
    }
    return body;
  };

  const handleSelectLicenseFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const nextLicensePem = await readTextFile(file);
      setLicensePem(nextLicensePem);
      setLicenseFileName(file.name);
      setLicenseImportError("");
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setLicenseImportError(`读取授权证书失败：${message}`);
      toast.error(`读取授权证书失败：${message}`);
    }
  };

  const handleConfirmInstallLicense = async () => {
    if (!licensePem.trim()) {
      const message = "请先选择授权证书文件";
      setLicenseImportError(message);
      toast.error(message);
      return;
    }
    await installLicense(licensePem);
  };

  const handleSaveConfigs = async () => {
    const offlineSeconds = Number(probeOfflineSeconds || 0);
    if (!Number.isInteger(offlineSeconds) || offlineSeconds <= 0) {
      toast.error("探针离线判定秒数必须是大于 0 的整数");
      return;
    }
    try {
      await apiPut("/sys/config", { key: "server_base_url", value: serverUrl });
      await apiPut("/sys/config", { key: "nats_url", value: natsUrl });
      await apiPut("/sys/config", {
        key: "probe_offline_seconds",
        value: String(offlineSeconds),
      });
      toast.success("系统配置更新成功");
      setIsConfigOpen(false);
      refetchLicense();
    } catch (e: any) {
      toast.error(`保存失败：${e.response?.data?.message || e.message}`);
    }
  };

  const handleOtaUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    const file = e.target.files[0];
    if (!file.name.endsWith(".tar.gz")) {
      toast.error("仅支持上传 .tar.gz 文件");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    setUploadProgress(10);
    try {
      const token = localStorage.getItem("wt_token");
      const API_BASE = (import.meta as any).env.VITE_API_BASE || "/api/v1";

      const res = await fetch(`${API_BASE}/prober/upload`, {
        method: "POST",
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
        },
        body: formData,
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "上传失败");
      }

      setUploadProgress(100);
      toast.success("OTA 包上传并解析成功");
      setTimeout(() => setUploadProgress(0), 1000);
      refetchProber();
    } catch (err: any) {
      toast.error(err.message || "网络异常");
      setUploadProgress(0);
    }
    e.target.value = "";
  };

  const handleBroadcastUpgrade = async () => {
    try {
      const res = await apiPost<any>("/prober/upgrade", {});
      toast.success(
        `升级批次 #${res?.batchId ?? "-"} 已创建：下发 ${res?.successCount ?? 0} 台，未下发 ${res?.failCount ?? 0} 台`,
      );
      const batchId = Number(res?.batchId || 0) || null;
      if (!batchId) {
        toast.error("下发成功，但未返回有效批次 ID");
        return;
      }
      setSelectedBatchId(batchId);
      setIsOtaOpen(false);
      setIsUpgradeStatusOpen(true);
    } catch (e: any) {
      toast.error(`升级下发失败：${e.response?.data?.message || e.message}`);
    }
  };

  const handleRetryUpgrade = async () => {
    try {
      const batchId = upgradeStatus?.batch?.id || selectedBatchId;
      if (!batchId) {
        toast.error("暂无可重试的升级批次");
        return;
      }
      const res = await apiPost<any>("/prober/upgrade/retry", { batchId });
      toast.success(
        `批次 #${batchId} 重试完成，重新下发 ${res?.retried ?? 0} 台`,
      );
      refetchUpgradeStatus();
    } catch (e: any) {
      toast.error(`重试失败：${e.response?.data?.message || e.message}`);
    }
  };

  const handleOpenUpgradeStatus = async () => {
    if (selectedBatchId) {
      setIsUpgradeStatusOpen(true);
      return;
    }

    try {
      const latest = await apiGet<UpgradeStatusData>("/prober/upgrade/status");
      const batchId = Number(latest?.batch?.id || 0) || null;
      if (!batchId) {
        toast.error("暂无升级批次记录");
        return;
      }
      setSelectedBatchId(batchId);
      setIsUpgradeStatusOpen(true);
    } catch {
      toast.error("暂无升级批次记录");
    }
  };

  const handleExportConfig = async () => {
    if (isExportingConfig) return;
    setIsExportingConfig(true);
    try {
      const token = localStorage.getItem("wt_token");
      const API_BASE = (import.meta as any).env.VITE_API_BASE || "/api/v1";
      const res = await fetch(`${API_BASE}/sys/config/export`, {
        method: "GET",
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        throw new Error(`导出失败（HTTP ${res.status}）`);
      }

      const raw = await res.text();
      const blob = new Blob([raw], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "config.json";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("配置已导出为 config.json");
    } catch (e: any) {
      toast.error(`导出失败：${e.message || "网络异常"}`);
    } finally {
      setIsExportingConfig(false);
    }
  };

  const handleCopyInstallID = async () => {
    const installID = String(currentLicense?.installId || "").trim();
    if (!installID) {
      toast.error("当前没有可复制的安装 ID");
      return;
    }
    try {
      await navigator.clipboard.writeText(installID);
      toast.success("安装 ID 已复制");
    } catch {
      toast.error("复制安装 ID 失败");
    }
  };

  const handleSelectImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".json")) {
      toast.error("仅支持导入 .json 文件");
      return;
    }

    try {
      const text = await file.text();
      JSON.parse(text);
      setPendingImportText(text);
      setPendingImportName(file.name);
      setIsImportConfirmOpen(true);
    } catch {
      toast.error("文件内容不是合法 JSON");
    }
  };

  const handleConfirmImportConfig = async () => {
    if (!pendingImportText.trim()) return;
    setIsImportingConfig(true);
    try {
      const result = await api<ImportConfigResult>("/sys/config/import", {
        method: "POST",
        body: pendingImportText,
      });
      setIsImportConfirmOpen(false);
      setPendingImportText("");
      setPendingImportName("");
      const importedLicense = result?.license;
      const invalidCount =
        (importedLicense?.invalidProbes?.length || 0) +
        (importedLicense?.invalidTasks?.length || 0) +
        (importedLicense?.invalidBindings?.length || 0);
      if (importedLicense?.overLimit) {
        toast.warning(
          `配置已导入，但授权已超配：${invalidCount} 个资源或绑定已失效，页面即将刷新`,
        );
      } else if (importedLicense?.cleanupMode) {
        toast.warning("配置已导入，但当前授权已超期，管理员仅允许执行删减操作");
      } else {
        toast.success("配置导入成功，页面即将刷新");
      }
      setTimeout(() => {
        window.location.reload();
      }, 800);
    } catch (e: any) {
      toast.error(`导入失败：${e.message || "网络异常"}`);
    } finally {
      setIsImportingConfig(false);
    }
  };

  const currentLicense = licenseInfo?.license;
  const isLicenseValid = !!currentLicense?.valid;
  const isBaseEntitlement = currentLicense?.status === "missing";
  const issuerCommonName = extractIssuerCommonName(currentLicense?.issuer);
  const invalidResourceCount =
    (currentLicense?.invalidProbes?.length || 0) +
    (currentLicense?.invalidTasks?.length || 0) +
    (currentLicense?.invalidBindings?.length || 0);

  const formatPercent = (value?: number) => `${Number(value || 0).toFixed(1)}%`;
  const formatGB = (value?: number) =>
    `${(Number(value || 0) / 1024 / 1024 / 1024).toFixed(2)} GB`;

  return (
    <div className="page-shell">
      <div className="page-header">
        <h2 className="page-title">系统管理</h2>
      </div>

      <section className="space-y-4">
        <h3 className="text-lg font-semibold tracking-tight">硬件信息</h3>
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">CPU 使用率</CardTitle>
              <Cpu className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {formatPercent(sysInfo?.cpu?.usage)}
              </div>
              <p
                className="text-xs text-muted-foreground mt-1 truncate"
                title={sysInfo?.cpu?.model || "未知型号"}
              >
                {sysInfo?.cpu?.model || "未知型号"}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                物理核心 {sysInfo?.cpu?.physicalCores ?? "-"} / 逻辑核心{" "}
                {sysInfo?.cpu?.logicalCores ?? sysInfo?.cpu?.cores ?? "-"}
              </p>
              <Progress value={sysInfo?.cpu?.usage || 0} className="h-2 mt-3" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">内存使用率</CardTitle>
              <MemoryStick className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {formatPercent(sysInfo?.memory?.usagePercent)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {formatGB(sysInfo?.memory?.used)} /{" "}
                {formatGB(sysInfo?.memory?.total)}
              </p>
              <Progress
                value={sysInfo?.memory?.usagePercent || 0}
                className="h-2 mt-3"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                磁盘使用率 (/)
              </CardTitle>
              <HardDrive className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {formatPercent(sysInfo?.disk?.usagePercent)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {formatGB(sysInfo?.disk?.used)} /{" "}
                {formatGB(sysInfo?.disk?.total)}
              </p>
              <Progress
                value={sysInfo?.disk?.usagePercent || 0}
                className="h-2 mt-3"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">运行与版本</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {sysInfo?.uptime
                  ? `${Math.floor(sysInfo.uptime / 86400)}天 ${Math.floor((sysInfo.uptime % 86400) / 3600)}小时`
                  : "-"}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                版本: v{sysInfo?.version || "-"} (
                {sysInfo?.gitHash?.substring(0, 7) || "unknown"})
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                构建时间: {formatDateTime(sysInfo?.buildTime)}
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="space-y-4">
        <h3 className="text-lg font-semibold tracking-tight">探针 OTA</h3>
        <Card className="border-primary/20 shadow-sm bg-primary/5">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Server className="h-6 w-6 text-primary" />
                <div>
                  <CardTitle className="text-lg">探针 OTA 升级</CardTitle>
                  <CardDescription>
                    上传多架构探针并联动在线探针自动升级
                  </CardDescription>
                </div>
              </div>
              <Badge variant={latestProber ? "default" : "secondary"}>
                {latestProber
                  ? `最新探针 v${latestProber.version}`
                  : "尚未上传 OTA 包"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              {latestProber ? (
                <>
                  <p>
                    当前已上传版本:{" "}
                    <span className="font-semibold">
                      v{latestProber.version}
                    </span>
                  </p>
                  <p>构建时间: {formatDateTime(latestProber.buildTime)}</p>
                  <p className="text-muted-foreground">
                    上传时间: {formatDateTime(latestProber.lastUpdateAt)}
                  </p>
                </>
              ) : (
                <p className="text-muted-foreground">
                  请先上传探针 OTA 包，上传后可一键联动在线探针自动升级。
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:pl-4">
              <Button
                variant="outline"
                onClick={handleOpenUpgradeStatus}
                className="w-full sm:w-auto"
              >
                查看升级情况
              </Button>
              <Button
                variant="outline"
                onClick={() => setIsOtaOpen(true)}
                className="w-full sm:w-auto"
              >
                {latestProber ? "查看与下发" : "上传 OTA 包"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4">
        <h3 className="text-lg font-semibold tracking-tight">授权管理</h3>
        <Card className="border-primary/20 shadow-sm">
          <CardHeader className="border-b bg-primary/5 pb-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <Globe className="h-6 w-6 text-primary" />
                <div>
                  <CardTitle className="text-lg">授权信息</CardTitle>
                </div>
              </div>
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <Badge
                  variant={licenseBadgeVariant(
                    currentLicense?.status,
                    currentLicense?.valid,
                  )}
                  className="text-sm"
                >
                  {isLicenseValid || isBaseEntitlement ? (
                    <>
                      <CheckCircle2 className="mr-1 h-4 w-4" />{" "}
                      {isBaseEntitlement ? t("license.baseEntitlement") : t("license.valid")}
                    </>
                  ) : (
                    <>
                      <XCircle className="mr-1 h-4 w-4" />{" "}
                      {t("license.invalid")}
                    </>
                  )}
                </Badge>
                <Button
                  onClick={() => setIsLicenseOpen(true)}
                  size="sm"
                  className="whitespace-nowrap"
                >
                  {isLicenseValid ? "更新授权证书" : "安装授权证书"}
                </Button>
              </div>
            </div>
          </CardHeader>
          {isBaseEntitlement && (
            <p className="border-b px-6 py-4 text-sm text-muted-foreground">
              {t("license.baseEntitlementDescription")}
            </p>
          )}
          {currentLicense?.status === "invalid" && currentLicense.message && (
            <p className="border-b px-6 py-4 text-sm text-destructive" role="alert">
              {currentLicense.message}
            </p>
          )}
          {(currentLicense?.expiryWarning || currentLicense?.cleanupMode) && (
            <div className="space-y-3 border-b px-6 py-4">
              {currentLicense?.expiryWarning && (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600" />
                    <div className="space-y-1">
                      <p className="font-medium text-amber-700 dark:text-amber-300">
                        {currentLicense.expiryWarning.title ||
                          `授权进入 ${currentLicense.expiryWarning.thresholdDays || 30} 天到期预警`}
                      </p>
                      <p className="text-muted-foreground">
                        {currentLicense.expiryWarning.message}
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {currentLicense?.cleanupMode && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" />
                    <div className="space-y-1">
                      <p className="font-medium text-destructive">
                        {currentLicense?.overLimit
                          ? `当前授权已超配，已有 ${invalidResourceCount} 个资源或绑定失效`
                          : "当前授权已超期，管理员仅允许执行删减操作"}
                      </p>
                      <p className="text-muted-foreground">
                        管理员当前仅允许执行删减操作；普通用户继续保持只读。
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          <CardContent className="grid items-stretch gap-6 pt-6 md:grid-cols-2">
            <div className="flex h-full flex-col rounded-lg border bg-muted/20 p-4">
              <div className="mb-4 border-b pb-4">
                <div className="mb-2 flex items-center gap-2">
                  <p className="text-sm font-medium text-muted-foreground">
                    安装 ID
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={handleCopyInstallID}
                    disabled={!currentLicense?.installId}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <code className="block rounded bg-muted px-2 py-1 text-xs break-all">
                  {currentLicense?.installId || "待生成"}
                </code>
              </div>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-muted-foreground mb-1">序列号</p>
                  <p className="font-medium break-all">
                    {currentLicense?.serialNumber || "-"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground mb-1">授权客户</p>
                  <p className="font-medium break-all">
                    {currentLicense?.customerName || "-"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground mb-1">授权编号</p>
                  <p className="font-medium break-all">
                    {currentLicense?.licenseId || "-"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground mb-1">生效时间</p>
                  <p className="font-medium">
                    {formatDateTime(currentLicense?.notBefore)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground mb-1">到期时间</p>
                  <p className="font-medium">
                    {isBaseEntitlement ? t("license.permanent") : formatDateTime(
                      currentLicense?.expiresAt || currentLicense?.notAfter,
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground mb-1">授权天数</p>
                  <p className="font-medium">
                    {isBaseEntitlement ? t("license.permanent") : currentLicense?.validityDays
                      ? `${currentLicense.validityDays} 天`
                      : "-"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground mb-1">剩余天数</p>
                  <p className="font-medium">
                    {isBaseEntitlement ? t("license.permanent") : currentLicense?.valid
                      ? `${currentLicense?.remainingDays || 0} 天`
                      : "-"}
                  </p>
                </div>
                {issuerCommonName && (
                  <div className="col-span-2">
                    <p className="text-muted-foreground mb-1">证书发行来源</p>
                    <p className="font-medium break-all">{issuerCommonName}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex h-full flex-col gap-4">
              <div className="flex-1 rounded-lg border bg-muted/30 p-4 space-y-2">
                <h4 className="text-sm font-semibold mb-3 flex items-center">
                  <Server className="h-4 w-4 mr-2" /> 授权配额
                </h4>
                <div className="grid grid-cols-2 gap-y-2 text-sm">
                  <span className="text-muted-foreground">最大探针数：</span>
                  <span className="font-medium text-right">
                    {currentLicense?.limits?.maxProbes || 0}
                  </span>

                  <span className="text-muted-foreground">最大任务数：</span>
                  <span className="font-medium text-right">
                    {currentLicense?.limits?.maxTasks || 0}
                  </span>

                  <span className="text-muted-foreground">最小任务间隔：</span>
                  <span className="font-medium text-right">
                    {currentLicense?.limits?.minTaskIntervalSeconds || 0}s
                  </span>

                  <span className="text-muted-foreground">
                    单任务绑定探针上限：
                  </span>
                  <span className="font-medium text-right">
                    {currentLicense?.limits?.maxBoundProbesPerTask || 0}
                  </span>
                </div>
              </div>

              <div className="flex-1 rounded-lg border bg-muted/30 p-4 space-y-2">
                <h4 className="text-sm font-semibold mb-3">当前资源使用</h4>
                <div className="grid grid-cols-2 gap-y-2 text-sm">
                  <span className="text-muted-foreground">当前探针数：</span>
                  <span className="font-medium text-right">
                    {currentLicense?.usage?.currentProbes || 0}
                  </span>

                  <span className="text-muted-foreground">当前任务数：</span>
                  <span className="font-medium text-right">
                    {currentLicense?.usage?.currentTasks || 0}
                  </span>

                  <span className="text-muted-foreground">
                    当前单任务最大绑定探针数：
                  </span>
                  <span className="font-medium text-right">
                    {currentLicense?.usage?.currentMaxBoundProbesPerTask || 0}
                  </span>
                </div>
                {!!currentLicense?.violations?.length && (
                  <div className="mt-3 space-y-2 rounded-md border border-destructive/20 bg-destructive/5 p-3 text-sm">
                    {currentLicense.violations.map((item) => (
                      <p key={item} className="text-destructive">
                        {item}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {currentLicense?.overLimit && (
                <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
                  <h4 className="text-sm font-semibold">已失效资源</h4>
                  {!!currentLicense?.invalidProbes?.length && (
                    <div className="space-y-1 text-sm">
                      <p className="font-medium">失效探针</p>
                      {currentLicense.invalidProbes.map((item) => (
                        <p key={`probe-${item.id}`} className="text-muted-foreground">
                          {item.name || `探针#${item.id}`} (ID: {item.id})，{item.reason}
                        </p>
                      ))}
                    </div>
                  )}
                  {!!currentLicense?.invalidTasks?.length && (
                    <div className="space-y-1 text-sm">
                      <p className="font-medium">失效任务</p>
                      {currentLicense.invalidTasks.map((item) => (
                        <p key={`task-${item.id}`} className="text-muted-foreground">
                          {item.name || `任务#${item.id}`} (ID: {item.id})，{item.reason}
                        </p>
                      ))}
                    </div>
                  )}
                  {!!currentLicense?.invalidBindings?.length && (
                    <div className="space-y-1 text-sm">
                      <p className="font-medium">失效绑定</p>
                      {currentLicense.invalidBindings.map((item, index) => (
                        <p
                          key={`binding-${item.taskId}-${item.probeId}-${index}`}
                          className="text-muted-foreground"
                        >
                          {item.taskName || `任务#${item.taskId}`} {" -> "}
                          {item.probeName || `探针#${item.probeId}`}，{item.reason}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4">
        <h3 className="text-lg font-semibold tracking-tight">系统配置</h3>
        <Card className="border-primary/20 shadow-sm">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="text-base flex items-center">
                <Settings className="h-5 w-5 mr-2 text-primary" /> 服务通信配置
              </CardTitle>
              <CardDescription>维护服务端 API 地址与 NATS 地址</CardDescription>
            </div>
            <Button
              onClick={() => setIsConfigOpen(true)}
              variant="outline"
              className="w-full sm:w-auto"
            >
              编辑系统配置
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 pt-0 text-sm">
            <p>
              服务地址:{" "}
              <code className="ml-1 text-xs bg-muted px-2 py-1 rounded">
                {serverUrl || "未配置"}
              </code>
            </p>
            <p>
              NATS 地址:{" "}
              <code className="ml-1 text-xs bg-muted px-2 py-1 rounded">
                {natsUrl || "未配置"}
              </code>
            </p>
            <p>
              探针离线判定:{" "}
              <code className="ml-1 text-xs bg-muted px-2 py-1 rounded">
                {probeOfflineSeconds || "180"}s
              </code>
            </p>
          </CardContent>
        </Card>

        <Card className="border-primary/20 shadow-sm">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="text-base flex items-center">
                <FileJson className="h-5 w-5 mr-2 text-primary" /> 配置管理
              </CardTitle>
              <CardDescription>
                导入或导出系统完整配置（config.json）
              </CardDescription>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <Button
                variant="outline"
                onClick={handleExportConfig}
                disabled={isExportingConfig}
                className="w-full sm:w-auto"
              >
                {isExportingConfig ? (
                  <>导出中...</>
                ) : (
                  <>
                    <Download className="mr-2 h-4 w-4" /> 导出 config.json
                  </>
                )}
              </Button>
              <Label
                htmlFor="importConfigFile"
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                <Upload className="mr-2 h-4 w-4" /> 导入 config.json
              </Label>
              <Input
                id="importConfigFile"
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleSelectImportFile}
              />
            </div>
          </CardHeader>
          <CardContent className="pt-0 text-sm text-muted-foreground space-y-1">
            <p>导入会覆盖当前配置数据，请先导出备份再执行导入。</p>
            <p>建议仅导入由本系统导出的 config.json 文件。</p>
          </CardContent>
        </Card>
      </section>

      <IpDatabaseCard />

      <Dialog open={isConfigOpen} onOpenChange={setIsConfigOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>系统配置</DialogTitle>
            <DialogDescription>
              更新服务端 API、NATS 地址与探针离线判定阈值。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>服务端 API 地址</Label>
              <Input
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="https://api.example.com/api/v1"
              />
            </div>
            <div className="space-y-2">
              <Label>NATS 地址</Label>
              <Input
                value={natsUrl}
                onChange={(e) => setNatsUrl(e.target.value)}
                placeholder="nats://localhost:4222"
              />
            </div>
            <div className="space-y-2">
              <Label>探针离线判定秒数</Label>
              <Input
                type="number"
                min={1}
                step={1}
                value={probeOfflineSeconds}
                onChange={(e) => setProbeOfflineSeconds(e.target.value)}
                placeholder="180"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsConfigOpen(false)}>
              取消
            </Button>
            <Button onClick={handleSaveConfigs}>保存配置</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isLicenseOpen} onOpenChange={handleLicenseDialogChange}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>安装授权证书</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>当前安装 ID</Label>
              <code className="block rounded-md bg-muted px-3 py-2 text-xs break-all">
                {currentLicense?.installId || "-"}
              </code>
            </div>
            <div className="space-y-2">
              <Label htmlFor="licenseFile">授权证书文件</Label>
              <Input
                id="licenseFile"
                type="file"
                accept=".pem,.crt,.cer,application/x-pem-file"
                onChange={handleSelectLicenseFile}
                disabled={isInstallingLicense}
              />
              <p className="text-xs text-muted-foreground">
                {licenseFileName
                  ? `已选择: ${licenseFileName}`
                  : "请选择授权证书文件，例如 license.pem"}
              </p>
            </div>
            {!!licenseImportError && (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                导入失败原因：{licenseImportError}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => handleLicenseDialogChange(false)}
              disabled={isInstallingLicense}
            >
              取消
            </Button>
            <Button
              onClick={handleConfirmInstallLicense}
              disabled={isInstallingLicense || !licensePem.trim()}
            >
              {isInstallingLicense ? "导入中..." : "导入授权"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={isImportConfirmOpen}
        onOpenChange={(open) => {
          if (!isImportingConfig) {
            setIsImportConfirmOpen(open);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认导入配置</AlertDialogTitle>
            <AlertDialogDescription>
              即将导入文件{" "}
              <span className="font-medium text-foreground">
                {pendingImportName || "config.json"}
              </span>
              。 此操作会覆盖当前系统配置，是否继续？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isImportingConfig}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmImportConfig}
              disabled={isImportingConfig}
            >
              {isImportingConfig ? "导入中..." : "确认导入"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={isOtaOpen} onOpenChange={setIsOtaOpen}>
        <DialogContent className="flex max-h-[90vh] w-[92vw] max-w-3xl flex-col overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b px-6 pt-6 pb-4">
            <DialogTitle>探针 OTA 管理</DialogTitle>
            <DialogDescription>
              上传多架构探针包并向在线探针下发自动升级指令。
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            <div className="grid gap-6">
              <div className="flex w-full items-center gap-4">
                <Label htmlFor="proberUpload" className="w-[120px]">
                  OTA 压缩包
                </Label>
                <Input
                  id="proberUpload"
                  type="file"
                  accept=".tar.gz"
                  onChange={handleOtaUpload}
                  className="flex-1 cursor-pointer"
                />
              </div>

              {uploadProgress > 0 && (
                <div className="w-full space-y-2">
                  <Progress value={uploadProgress} />
                  <p className="text-xs text-right text-muted-foreground">
                    {uploadProgress}%
                  </p>
                </div>
              )}

              {latestProber && (
                <div className="border rounded-md p-4 bg-muted/40 space-y-4">
                  <div>
                    <h4 className="font-semibold text-sm">当前托管版本</h4>
                    <p className="text-2xl font-bold mt-1 tracking-tight">
                      v{latestProber.version}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      构建时间: {formatDateTime(latestProber.buildTime)}
                    </p>
                  </div>

                  <div>
                    <h4 className="font-semibold text-sm mb-2">可用架构</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {Object.entries(latestProber.platforms || {}).map(
                        ([platform, md5]) => (
                          <div
                            key={platform}
                            className="bg-background border rounded px-3 py-2 text-xs flex justify-between items-center"
                          >
                            <Badge variant="outline">{platform}</Badge>
                            <span
                              className="font-mono text-[10px] text-muted-foreground truncate max-w-[120px]"
                              title={String(md5)}
                            >
                              {String(md5)}
                            </span>
                          </div>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="mt-0 shrink-0 !flex-row items-center justify-between gap-3 border-t px-6 py-4">
            <div className="min-w-0 flex-1 text-xs text-muted-foreground">
              下发后，在线探针会按自身平台自动下载并升级。
            </div>
            <div className="flex flex-none items-center gap-2 whitespace-nowrap">
              <Button variant="outline" onClick={() => setIsOtaOpen(false)}>
                取消
              </Button>
              <Button
                onClick={handleBroadcastUpgrade}
                disabled={!latestProber}
                className="min-w-[140px]"
              >
                <CheckCircle2 className="mr-2 h-4 w-4" /> 下发升级
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isUpgradeStatusOpen} onOpenChange={setIsUpgradeStatusOpen}>
        <DialogContent className="flex max-h-[90vh] w-[98vw] max-w-[98vw] xl:max-w-[1400px] flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>升级情况</DialogTitle>
            <DialogDescription>
              {upgradeStatus?.batch
                ? `批次 #${upgradeStatus.batch.id}（v${upgradeStatus.batch.version}）`
                : selectedBatchId
                  ? `批次 #${selectedBatchId}`
                  : "暂无批次"}
            </DialogDescription>
          </DialogHeader>

          {upgradeStatus?.batch ? (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-sm">
                    升级批次 #{upgradeStatus.batch.id}
                  </h4>
                  <p className="text-xs text-muted-foreground mt-1">
                    版本 v{upgradeStatus.batch.version}，构建时间{" "}
                    {formatDateTime(upgradeStatus.batch.buildTime)}，触发时间{" "}
                    {formatDateTime(upgradeStatus.batch.triggeredAt)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleRetryUpgrade}
                >
                  重试未成功探针
                </Button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs">
                <div className="rounded border p-2">
                  总数: {upgradeStatus.summary?.total ?? 0}
                </div>
                <div className="rounded border p-2">
                  离线待升级: {upgradeStatus.summary?.pendingOffline ?? 0}
                </div>
                <div className="rounded border p-2">
                  已下发: {upgradeStatus.summary?.dispatched ?? 0}
                </div>
                <div className="rounded border p-2">
                  下发失败: {upgradeStatus.summary?.dispatchFailed ?? 0}
                </div>
                <div className="rounded border p-2">
                  升级成功: {upgradeStatus.summary?.success ?? 0}
                </div>
                <div className="rounded border p-2">
                  升级失败: {upgradeStatus.summary?.failed ?? 0}
                </div>
              </div>

              <div className="rounded border overflow-x-auto">
                <Table>
                  <UITableHeader>
                    <TableRow>
                      <TableHead>探针</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>版本</TableHead>
                      <TableHead>最近下发</TableHead>
                      <TableHead>最近回执</TableHead>
                      <TableHead>重试次数</TableHead>
                      <TableHead>错误信息</TableHead>
                    </TableRow>
                  </UITableHeader>
                  <TableBody>
                    {(upgradeStatus.targets || []).map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          {item.probeName || `Probe-${item.probeId}`}
                        </TableCell>
                        <TableCell>
                          <Badge variant={upgradeBadgeVariant(item.status)}>
                            {formatUpgradeStatus(item.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          {item.oldVersion || "-"} {" -> "}{" "}
                          {item.newVersion || "-"}
                        </TableCell>
                        <TableCell className="text-xs">
                          {formatDateTime(item.lastDispatchAt)}
                        </TableCell>
                        <TableCell className="text-xs">
                          {formatDateTime(item.lastReportAt)}
                        </TableCell>
                        <TableCell>{item.retryCount ?? 0}</TableCell>
                        <TableCell className="text-xs text-destructive max-w-[220px] break-all">
                          {item.error || "-"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ) : (
            <div className="text-sm text-muted-foreground py-8">
              暂无升级状态数据，请稍后重试。
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => refetchUpgradeStatus()}>
              刷新
            </Button>
            <Button onClick={() => setIsUpgradeStatusOpen(false)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
