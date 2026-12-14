import { parseTimestampMs } from "@/lib/data-utils";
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
import { api, apiResponse, apiGet, apiPost, apiPut } from "@/lib/api";
import { toast } from "sonner";
import { useState, type ChangeEvent } from "react";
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
      return "Pending offline";
    case "dispatched":
      return "Sent";
    case "dispatch_failed":
      return "Delivery failed";
    case "success":
      return "Upgraded";
    case "failed":
      return "Upgrade failed";
    default:
      return status || "Unknown";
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

function SystemHardware() {
  const { data: sysInfo } = useQuery({
    queryKey: ["sysInfo"],
    queryFn: () => apiGet("/sys/monitor"),
    refetchInterval: 5000,
  });

  const formatPercent = (value?: number) => `${Number(value || 0).toFixed(1)}%`;
  const formatGB = (value?: number) =>
    `${(Number(value || 0) / 1024 / 1024 / 1024).toFixed(2)} GB`;

  return (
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
  );
}

export function SysPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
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

  const [configDraft, setConfigDraft] = useState<{
    server_base_url: string;
    nats_url: string;
    probe_offline_seconds: string;
  } | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [isLicenseOpen, setIsLicenseOpen] = useState(false);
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

  const openConfig = () => {
    if (!licenseInfo) return;
    setConfigDraft({
      server_base_url: licenseInfo.server_base_url ?? "",
      nats_url: licenseInfo.nats_url ?? "",
      probe_offline_seconds: String(licenseInfo.probe_offline_seconds ?? 180),
    });
  };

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
    if (!configDraft || savingConfig) return;
    const offlineSeconds = Number(configDraft.probe_offline_seconds);
    if (!Number.isSafeInteger(offlineSeconds) || offlineSeconds <= 0) {
      toast.error("The probe offline threshold must be a positive integer in seconds");
      return;
    }
    setSavingConfig(true);
    try {
      await apiPut("/sys/config", {
        values: {
          server_base_url: configDraft.server_base_url.trim(),
          nats_url: configDraft.nats_url.trim(),
          probe_offline_seconds: String(offlineSeconds),
        },
      });
      await refetchLicense();
      setConfigDraft(null);
      toast.success("Connection settings saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save connection settings");
    } finally {
      setSavingConfig(false);
    }
  };

  const handleOtaUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    const file = e.target.files[0];
    if (!file.name.endsWith(".tar.gz")) {
      toast.error("Only .tar.gz files are supported");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    setUploadProgress(10);
    try {
      await api("/prober/upload", { method: "POST", body: formData });
      setUploadProgress(100);
      toast.success("OTA package uploaded and verified");
      setTimeout(() => setUploadProgress(0), 1000);
      refetchProber();
    } catch (err: any) {
      toast.error(err.message || "Network error");
      setUploadProgress(0);
    }
    e.target.value = "";
  };

  const handleBroadcastUpgrade = async () => {
    try {
      const res = await apiPost<any>("/prober/upgrade", {});
      toast.success(
        `Upgrade batch #${res?.batchId ?? "-"} created. Sent: ${res?.successCount ?? 0}. Not sent: ${res?.failCount ?? 0}.`,
      );
      const batchId = Number(res?.batchId || 0) || null;
      if (!batchId) {
        toast.error("Upgrade sent, but no valid batch ID was returned");
        return;
      }
      setSelectedBatchId(batchId);
      setIsOtaOpen(false);
      setIsUpgradeStatusOpen(true);
    } catch (e: any) {
      toast.error(`Could not send upgrade: ${e.response?.data?.message || e.message}`);
    }
  };

  const handleRetryUpgrade = async () => {
    try {
      const batchId = upgradeStatus?.batch?.id || selectedBatchId;
      if (!batchId) {
        toast.error("No upgrade batch to retry");
        return;
      }
      const res = await apiPost<any>("/prober/upgrade/retry", { batchId });
      toast.success(
        `Retried batch #${batchId}. Commands resent: ${res?.retried ?? 0}.`,
      );
      refetchUpgradeStatus();
    } catch (e: any) {
      toast.error(`Retry failed: ${e.response?.data?.message || e.message}`);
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
        toast.error("No upgrade batches found");
        return;
      }
      setSelectedBatchId(batchId);
      setIsUpgradeStatusOpen(true);
    } catch {
      toast.error("No upgrade batches found");
    }
  };

  const handleExportConfig = async () => {
    if (isExportingConfig) return;
    setIsExportingConfig(true);
    try {
      const res = await apiResponse("/sys/config/export");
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

  return (
    <div className="page-shell">
      <div className="page-header">
        <h2 className="page-title">系统管理</h2>
      </div>

      <SystemHardware />

      <section className="space-y-4">
        <h3 className="text-lg font-semibold tracking-tight">Probe OTA</h3>
        <Card className="border-primary/20 shadow-sm bg-primary/5">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Server className="h-6 w-6 text-primary" />
                <div>
                  <CardTitle className="text-lg">Probe updates</CardTitle>
                  <CardDescription>
                    Upload a multi-platform package and update online probes.
                  </CardDescription>
                </div>
              </div>
              <Badge variant={latestProber ? "default" : "secondary"}>
                {latestProber
                  ? `Latest probe v${latestProber.version}`
                  : "No OTA package uploaded"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              {latestProber ? (
                <>
                  <p>
                    Uploaded version:{" "}
                    <span className="font-semibold">
                      v{latestProber.version}
                    </span>
                  </p>
                  <p>Built: {formatDateTime(latestProber.buildTime)}</p>
                  <p className="text-muted-foreground">
                    Uploaded: {formatDateTime(latestProber.lastUpdateAt)}
                  </p>
                </>
              ) : (
                <p className="text-muted-foreground">
                  Upload a signed OTA package to update online probes.
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:pl-4">
              <Button
                variant="outline"
                onClick={handleOpenUpgradeStatus}
                className="w-full sm:w-auto"
              >
                View upgrade status
              </Button>
              <Button
                variant="outline"
                onClick={() => setIsOtaOpen(true)}
                className="w-full sm:w-auto"
              >
                {latestProber ? "Review and deploy" : "Upload OTA package"}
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
                  <span className="text-muted-foreground">Probe limit: </span>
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
                    Probe limit per task:
                  </span>
                  <span className="font-medium text-right">
                    {currentLicense?.limits?.maxBoundProbesPerTask || 0}
                  </span>
                </div>
              </div>

              <div className="flex-1 rounded-lg border bg-muted/30 p-4 space-y-2">
                <h4 className="text-sm font-semibold mb-3">当前资源使用</h4>
                <div className="grid grid-cols-2 gap-y-2 text-sm">
                  <span className="text-muted-foreground">Current probes: </span>
                  <span className="font-medium text-right">
                    {currentLicense?.usage?.currentProbes || 0}
                  </span>

                  <span className="text-muted-foreground">当前任务数：</span>
                  <span className="font-medium text-right">
                    {currentLicense?.usage?.currentTasks || 0}
                  </span>

                  <span className="text-muted-foreground">
                    Most probes assigned to a task:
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
                      <p className="font-medium">Inactive probes</p>
                      {currentLicense.invalidProbes.map((item) => (
                        <p key={`probe-${item.id}`} className="text-muted-foreground">
                          {item.name || `Probe #${item.id}`} (ID: {item.id}) · {item.reason}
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
                          {item.probeName || `Probe #${item.probeId}`} · {item.reason}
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
        <h3 className="text-lg font-semibold tracking-tight">Connection settings</h3>
        <Card className="border-primary/20 shadow-sm">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="text-base flex items-center">
                <Settings className="h-5 w-5 mr-2 text-primary" /> Controller connections
              </CardTitle>
              <CardDescription>Manage the API and NATS endpoints used by probes.</CardDescription>
            </div>
            <Button
              disabled={!licenseInfo}
              onClick={openConfig}
              variant="outline"
              className="w-full sm:w-auto"
            >
              Edit connections
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 pt-0 text-sm">
            <p>
              API endpoint:{" "}
              <code className="ml-1 text-xs bg-muted px-2 py-1 rounded">
                {licenseInfo?.server_base_url || "Not configured"}
              </code>
            </p>
            <p>
              NATS endpoint:{" "}
              <code className="ml-1 text-xs bg-muted px-2 py-1 rounded">
                {licenseInfo?.nats_url || "Not configured"}
              </code>
            </p>
            <p>
              Probe offline threshold:{" "}
              <code className="ml-1 text-xs bg-muted px-2 py-1 rounded">
                {licenseInfo?.probe_offline_seconds ?? 180}s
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

      <Dialog open={!!configDraft} onOpenChange={open => { if (!open && !savingConfig) setConfigDraft(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Connection settings</DialogTitle>
            <DialogDescription>
              Update the controller API, NATS endpoint, and probe offline threshold.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Controller API endpoint</Label>
              <Input
                disabled={savingConfig}
                value={configDraft?.server_base_url ?? ""}
                onChange={(e) => configDraft && setConfigDraft({ ...configDraft, server_base_url: e.target.value })}
                placeholder="https://api.example.com/api/v1"
              />
            </div>
            <div className="space-y-2">
              <Label>NATS endpoint</Label>
              <Input
                disabled={savingConfig}
                value={configDraft?.nats_url ?? ""}
                onChange={(e) => configDraft && setConfigDraft({ ...configDraft, nats_url: e.target.value })}
                placeholder="tls://mq.example.com:4222"
              />
            </div>
            <div className="space-y-2">
              <Label>Probe offline threshold (seconds)</Label>
              <Input
                type="number"
                min={1}
                step={1}
                disabled={savingConfig}
                value={configDraft?.probe_offline_seconds ?? ""}
                onChange={(e) => configDraft && setConfigDraft({ ...configDraft, probe_offline_seconds: e.target.value })}
                placeholder="180"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={savingConfig} onClick={() => setConfigDraft(null)}>
              Cancel
            </Button>
            <Button disabled={savingConfig} onClick={handleSaveConfigs}>{savingConfig ? "Saving..." : "Save settings"}</Button>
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
            <DialogTitle>Manage probe updates</DialogTitle>
            <DialogDescription>
              Upload a multi-platform package and send upgrade commands to online probes.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            <div className="grid gap-6">
              <div className="flex w-full items-center gap-4">
                <Label htmlFor="proberUpload" className="w-[120px]">
                  OTA archive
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
                    <h4 className="font-semibold text-sm">Current package</h4>
                    <p className="text-2xl font-bold mt-1 tracking-tight">
                      v{latestProber.version}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Built: {formatDateTime(latestProber.buildTime)}
                    </p>
                  </div>

                  <div>
                    <h4 className="font-semibold text-sm mb-2">Available platforms</h4>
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
              Online probes will download and install the matching package.
            </div>
            <div className="flex flex-none items-center gap-2 whitespace-nowrap">
              <Button variant="outline" onClick={() => setIsOtaOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={handleBroadcastUpgrade}
                disabled={!latestProber}
                className="min-w-[140px]"
              >
                <CheckCircle2 className="mr-2 h-4 w-4" /> Deploy update
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isUpgradeStatusOpen} onOpenChange={setIsUpgradeStatusOpen}>
        <DialogContent className="flex max-h-[90vh] w-[98vw] max-w-[98vw] xl:max-w-[1400px] flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>Upgrade status</DialogTitle>
            <DialogDescription>
              {upgradeStatus?.batch
                ? `Batch #${upgradeStatus.batch.id} (v${upgradeStatus.batch.version})`
                : selectedBatchId
                  ? `Batch #${selectedBatchId}`
                  : "No batches"}
            </DialogDescription>
          </DialogHeader>

          {upgradeStatus?.batch ? (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-sm">
                    Upgrade batch #{upgradeStatus.batch.id}
                  </h4>
                  <p className="text-xs text-muted-foreground mt-1">
                    Version v{upgradeStatus.batch.version} · Built:{" "}
                    {formatDateTime(upgradeStatus.batch.buildTime)} · Started:{" "}
                    {formatDateTime(upgradeStatus.batch.triggeredAt)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleRetryUpgrade}
                >
                  Retry unsuccessful probes
                </Button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs">
                <div className="rounded border p-2">
                  Total: {upgradeStatus.summary?.total ?? 0}
                </div>
                <div className="rounded border p-2">
                  Pending offline: {upgradeStatus.summary?.pendingOffline ?? 0}
                </div>
                <div className="rounded border p-2">
                  Sent: {upgradeStatus.summary?.dispatched ?? 0}
                </div>
                <div className="rounded border p-2">
                  Delivery failed: {upgradeStatus.summary?.dispatchFailed ?? 0}
                </div>
                <div className="rounded border p-2">
                  Upgraded: {upgradeStatus.summary?.success ?? 0}
                </div>
                <div className="rounded border p-2">
                  Upgrade failed: {upgradeStatus.summary?.failed ?? 0}
                </div>
              </div>

              <div className="rounded border overflow-x-auto">
                <Table>
                  <UITableHeader>
                    <TableRow>
                      <TableHead>Probe</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Version</TableHead>
                      <TableHead>Last sent</TableHead>
                      <TableHead>Last response</TableHead>
                      <TableHead>Retries</TableHead>
                      <TableHead>Error</TableHead>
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
              Upgrade status unavailable. Try again later.
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => refetchUpgradeStatus()}>
              Refresh
            </Button>
            <Button onClick={() => setIsUpgradeStatusOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
