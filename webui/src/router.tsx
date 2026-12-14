import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/queryKeys";
import { useAuthStore, type User } from "@/stores";
import { apiGet } from "@/lib/api";
import { LoginPage } from "@/pages/auth/LoginPage";
const AppLayout = lazyRouteComponent(() => import("@/pages/layout/AppLayout"), "AppLayout");
const OverviewPage = lazyRouteComponent(() => import("@/pages/quality/OverviewPage"), "OverviewPage");
const TaskOverviewPage = lazyRouteComponent(() => import("@/pages/quality/TaskOverviewPage"), "TaskOverviewPage");
const ProbeOverviewPage = lazyRouteComponent(() => import("@/pages/quality/ProbeOverviewPage"), "ProbeOverviewPage");
const TaskDetailPage = lazyRouteComponent(() => import("@/pages/quality/TaskDetailPage"), "TaskDetailPage");
const SiteProfilePage = lazyRouteComponent(() => import("@/pages/quality/SiteProfilePage"), "SiteProfilePage");
const AdvancedChartsPage = lazyRouteComponent(() => import("@/pages/quality/AdvancedChartsPage"), "AdvancedChartsPage");
const DimensionPage = lazyRouteComponent(() => import("@/pages/task-config/DimensionPage"), "DimensionPage");
const TaskScheduledPage = lazyRouteComponent(() => import("@/pages/task-config/TaskScheduledPage"), "TaskScheduledPage");
const TaskOnetimePage = lazyRouteComponent(() => import("@/pages/task-config/TaskOnetimePage"), "TaskOnetimePage");
const PingLogsPage = lazyRouteComponent(() => import("@/pages/logs"), "PingLogsPage");
const HttpLogsPage = lazyRouteComponent(() => import("@/pages/logs"), "HttpLogsPage");
const WebSocketLogsPage = lazyRouteComponent(() => import("@/pages/logs"), "WebSocketLogsPage");
const DnsLogsPage = lazyRouteComponent(() => import("@/pages/logs"), "DnsLogsPage");
const SqlLogsPage = lazyRouteComponent(() => import("@/pages/logs"), "SqlLogsPage");
const MtrLogsPage = lazyRouteComponent(() => import("@/pages/logs"), "MtrLogsPage");
const FileDownloadLogsPage = lazyRouteComponent(() => import("@/pages/logs"), "FileDownloadLogsPage");
const WebSpeedTestLogsPage = lazyRouteComponent(() => import("@/pages/logs"), "WebSpeedTestLogsPage");
const CertLogsPage = lazyRouteComponent(() => import("@/pages/logs"), "CertLogsPage");
const AlertRecordsPage = lazyRouteComponent(() => import("@/pages/alert/AlertRecordsPage"), "AlertRecordsPage");
const ActiveAlertsPage = lazyRouteComponent(() => import("@/pages/alert/ActiveAlertsPage"), "ActiveAlertsPage");
const AlertPolicyPage = lazyRouteComponent(() => import("@/pages/alert/AlertPolicyPage"), "AlertPolicyPage");
const AlertMethodPage = lazyRouteComponent(() => import("@/pages/alert/AlertMethodPage"), "AlertMethodPage");
const AlertActionPage = lazyRouteComponent(() => import("@/pages/alert/AlertActionPage"), "AlertActionPage");
const SitePage = lazyRouteComponent(() => import("@/pages/probe-config/SitePage"), "SitePage");
const ProbePage = lazyRouteComponent(() => import("@/pages/probe-config/ProbePage"), "ProbePage");
const ProbeDiagnosticsPage = lazyRouteComponent(() => import("@/pages/probe-config/ProbeDiagnosticsPage"), "ProbeDiagnosticsPage");
const SubnetPage = lazyRouteComponent(() => import("@/pages/ipam/SubnetPage"), "SubnetPage");
const AssetPage = lazyRouteComponent(() => import("@/pages/ipam/AssetPage"), "AssetPage");
const IPAMSummaryPage = lazyRouteComponent(() => import("@/pages/ipam/OverviewPage"), "OverviewPage");
const VLANPage = lazyRouteComponent(() => import("@/pages/ipam/VLANPage"), "VLANPage");
const UserPage = lazyRouteComponent(() => import("@/pages/system/UserPage"), "UserPage");
const SysPage = lazyRouteComponent(() => import("@/pages/system/SysPage"), "SysPage");
const SystemMonitorPage = lazyRouteComponent(() => import("@/pages/system/SystemMonitorPage"), "SystemMonitorPage");
const OperationLogPage = lazyRouteComponent(() => import("@/pages/system/OperationLogPage"), "OperationLogPage");
const ConfigSnapshotsPage = lazyRouteComponent(() => import("@/pages/system/ConfigSnapshotsPage"), "ConfigSnapshotsPage");
const TimelinePage = lazyRouteComponent(() => import("@/pages/ops/TimelinePage"), "TimelinePage");
const DiagnosticsPage = lazyRouteComponent(() => import("@/pages/ops/DiagnosticsPage"), "DiagnosticsPage");
const IncidentResponsePage = lazyRouteComponent(() => import("@/pages/ops/IncidentResponsePage"), "IncidentResponsePage");
const TopologyPage = lazyRouteComponent(() => import("@/pages/ops/TopologyPage"), "TopologyPage");
const SLOReportPage = lazyRouteComponent(() => import("@/pages/quality/SLOReportPage"), "SLOReportPage");
const SLOManagePage = lazyRouteComponent(() => import("@/pages/quality/SLOManagePage"), "SLOManagePage");
const AlertNoisePage = lazyRouteComponent(() => import("@/pages/alert/AlertNoisePage"), "AlertNoisePage");
const APITokenPage = lazyRouteComponent(() => import("@/pages/system/APITokenPage"), "APITokenPage");
const RetentionPage = lazyRouteComponent(() => import("@/pages/system/RetentionPage"), "RetentionPage");
const SecurityPolicyPage = lazyRouteComponent(() => import("@/pages/system/SecurityPolicyPage"), "SecurityPolicyPage");
import { isAdminRole, homeForRole, canVisitWorkspacePath } from "@/lib/permission";
const TenantTaskPage = lazyRouteComponent(() => import("@/pages/tenant/TenantTaskPage"), "TenantTaskPage");
const TenantManagePage = lazyRouteComponent(() => import("@/pages/system/TenantManagePage"), "TenantManagePage");

const StatusPage = lazyRouteComponent(() => import("@/pages/status/StatusPage"), "StatusPage");
const StatusPagesManagePage = lazyRouteComponent(() => import("@/pages/status/StatusPagesManagePage"), "StatusPagesManagePage");

// Root Route
const rootRoute = createRootRouteWithContext<{queryClient: QueryClient}>()({
  errorComponent: () => <main className="p-8"><p>页面加载失败</p><button className="mt-3 underline" onClick={() => window.location.reload()}>重新加载</button></main>,
  component: () => <Outlet />,
});

// Index Route (Login)
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: LoginPage,
});

// Layout Route
const layoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "layout",
  component: AppLayout,
  beforeLoad: async ({ location, context }) => {
    const {token, user, setAuth} = useAuthStore.getState();
    if (!token) {
      throw redirect({
        to: "/",
      });
    }
    const current = await context.queryClient.fetchQuery({ queryKey: queryKeys.auth.me(), queryFn: () => apiGet<User>("/auth/me"), staleTime: 30_000 });
    if (useAuthStore.getState().token !== token) throw redirect({ to: "/" });
    if (user?.tenantId !== current.tenantId || user?.roleType !== current.roleType || user?.id !== current.id) {
      setAuth(token, current);
    }
    if (!canVisitWorkspacePath(current.roleType, location.pathname)) {
      throw redirect({ to: homeForRole(current.roleType) });
    }
  },
});

// Nested Routes under Layout
const overviewRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/overview",
  component: OverviewPage,
});
const taskOverviewRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/task-overview",
  component: TaskOverviewPage,
});
const probeOverviewRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/probe-overview",
  component: ProbeOverviewPage,
});
const taskDetailRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/task-detail",
  component: TaskDetailPage,
});
const siteProfileRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/site-profile",
  component: SiteProfilePage,
});
const dimensionRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/dimension",
  component: DimensionPage,
});
const chartsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/charts",
  component: AdvancedChartsPage,
});
const sloRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/slo",
  component: SLOReportPage,
});
const sloManageRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/slo-manage",
  component: SLOManagePage,
});
const taskScheduledRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/task-scheduled",
  component: TaskScheduledPage,
});
const taskOnetimeRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/task-onetime",
  component: TaskOnetimePage,
});

// Logs
const pingLogsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/logs/ping",
  component: PingLogsPage,
});
const httpLogsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/logs/http",
  component: HttpLogsPage,
});
const websocketLogsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/logs/websocket",
  component: WebSocketLogsPage,
});
const dnsLogsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/logs/dns",
  component: DnsLogsPage,
});
const sqlLogsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/logs/sql",
  component: SqlLogsPage,
});
const mtrLogsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/logs/mtr",
  component: MtrLogsPage,
});
const fileDownloadLogsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/logs/filedownload",
  component: FileDownloadLogsPage,
});
const webSpeedTestLogsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/logs/webspeedtest",
  component: WebSpeedTestLogsPage,
});
const certLogsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/logs/cert",
  component: CertLogsPage,
});

// Alerts
const alertRecordsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/alert-records",
  component: AlertRecordsPage,
});
const activeAlertsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/alert-active",
  component: ActiveAlertsPage,
});
const alertPolicyRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/alert-policy",
  component: AlertPolicyPage,
});
const alertMethodRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/alert-method",
  component: AlertMethodPage,
});
const alertActionRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/alert-action",
  component: AlertActionPage,
});
const alertNoiseRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/alert-noise",
  component: AlertNoisePage,
});

// Management
const siteRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/site",
  component: SitePage,
});
const probeRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/prober",
  component: ProbePage,
});
const probeDiagnosticsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/prober-diagnostics",
  component: ProbeDiagnosticsPage,
});
const ipamRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/ipam",
  component: SubnetPage,
});
const ipamOverviewRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/ipam-overview",
  component: IPAMSummaryPage,
});
const ipamVLANRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/ipam-vlans",
  component: VLANPage,
});
const ipamAssetsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/ipam-assets",
  component: AssetPage,
});
const userRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/user",
  component: UserPage,
});
const sysRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/sys",
  component: SysPage,
  beforeLoad: () => {
    const roleType = useAuthStore.getState().user?.roleType;
    if (!isAdminRole(roleType)) {
      throw redirect({ to: "/overview" });
    }
  },
});
const systemMonitorRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/sys/monitor",
  component: SystemMonitorPage,
});
const operationLogRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/operation-logs",
  component: OperationLogPage,
  beforeLoad: () => {
    const roleType = useAuthStore.getState().user?.roleType;
    if (!isAdminRole(roleType)) {
      throw redirect({ to: "/overview" });
    }
  },
});
const configSnapshotsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/config-snapshots",
  component: ConfigSnapshotsPage,
  beforeLoad: () => {
    const roleType = useAuthStore.getState().user?.roleType;
    if (!isAdminRole(roleType)) {
      throw redirect({ to: "/overview" });
    }
  },
});
const timelineRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/timeline",
  component: TimelinePage,
});
const diagnosticsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/diagnostics",
  component: DiagnosticsPage,
});
const incidentResponseRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/incident-response",
  component: IncidentResponsePage,
});
const topologyRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/topology",
  component: TopologyPage,
});
const securityPoliciesRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/security-policies",
  component: SecurityPolicyPage,
  beforeLoad: () => {
    const roleType = useAuthStore.getState().user?.roleType;
    if (!isAdminRole(roleType)) {
      throw redirect({ to: "/overview" });
    }
  },
});
const apiTokenRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/api-tokens",
  component: APITokenPage,
  beforeLoad: () => {
    const roleType = useAuthStore.getState().user?.roleType;
    if (!isAdminRole(roleType)) {
      throw redirect({ to: "/overview" });
    }
  },
});
const retentionRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/retention",
  component: RetentionPage,
  beforeLoad: () => {
    const roleType = useAuthStore.getState().user?.roleType;
    if (!isAdminRole(roleType)) {
      throw redirect({ to: "/overview" });
    }
  },
});

const publicTenantStatusRoute = createRoute({ getParentRoute: () => rootRoute, path: "/status/$tenantIdentifier/$slug", component: StatusPage });
const publicStatusRoute = createRoute({ getParentRoute: () => rootRoute, path: "/status/$slug", component: StatusPage });
const tenantOverviewRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/overview", component: OverviewPage });
const tenantTaskOverviewRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/task-overview", component: TaskOverviewPage });
const tenantProbeOverviewRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/probe-overview", component: ProbeOverviewPage });
const tenantTaskDetailRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/task-detail", component: TaskDetailPage });
const tenantDimensionRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/dimension", component: DimensionPage });
const tenantTaskScheduledRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/task-scheduled", component: TaskScheduledPage });
const tenantTaskOnetimeRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/task-onetime", component: TaskOnetimePage });
const tenantStatusManageRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/status-pages", component: StatusPagesManagePage });
const tenantPingLogsRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/logs/ping", component: PingLogsPage });
const tenantHttpLogsRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/logs/http", component: HttpLogsPage });
const tenantWebsocketLogsRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/logs/websocket", component: WebSocketLogsPage });
const tenantDnsLogsRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/logs/dns", component: DnsLogsPage });
const tenantSqlLogsRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/logs/sql", component: SqlLogsPage });
const tenantMtrLogsRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/logs/mtr", component: MtrLogsPage });
const tenantFileDownloadLogsRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/logs/filedownload", component: FileDownloadLogsPage });
const tenantWebSpeedTestLogsRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/logs/webspeedtest", component: WebSpeedTestLogsPage });
const tenantCertLogsRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/logs/cert", component: CertLogsPage });
const tenantActiveAlertsRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/alert-active", component: ActiveAlertsPage });
const tenantAlertRecordsRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/alert-records", component: AlertRecordsPage });
const tenantAlertPolicyRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/alert-policy", component: AlertPolicyPage });
const tenantAlertMethodRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/alert-method", component: AlertMethodPage });
const tenantAlertActionRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/alert-action", component: AlertActionPage });
const tenantUserRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/user", component: UserPage });
const tenantApiTokenRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/api-tokens", component: APITokenPage });
const tenantOperationLogRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenant/operation-logs", component: OperationLogPage });
const tenantTasksRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/tenant/tasks",
  beforeLoad: () => {
    throw redirect({ to: "/tenant/task-scheduled" });
  },
});
const tenantManageRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenants", component: TenantManagePage });
const adminTenantTasksRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/tenants/$tenantId/tasks", component: TenantTaskPage });
const accountRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/account", component: UserPage });
const statusManageRoute = createRoute({ getParentRoute: () => layoutRoute, path: "/status-pages", component: StatusPagesManagePage });

// Build Route Tree
const routeTree = rootRoute.addChildren([
  indexRoute,
  publicStatusRoute,
  publicTenantStatusRoute,
  layoutRoute.addChildren([
    tenantOverviewRoute,
    tenantTaskOverviewRoute,
    tenantProbeOverviewRoute,
    tenantTaskDetailRoute,
    tenantDimensionRoute,
    tenantTaskScheduledRoute,
    tenantTaskOnetimeRoute,
    tenantStatusManageRoute,
    tenantPingLogsRoute,
    tenantHttpLogsRoute,
    tenantWebsocketLogsRoute,
    tenantDnsLogsRoute,
    tenantSqlLogsRoute,
    tenantMtrLogsRoute,
    tenantFileDownloadLogsRoute,
    tenantWebSpeedTestLogsRoute,
    tenantCertLogsRoute,
    tenantActiveAlertsRoute,
    tenantAlertRecordsRoute,
    tenantAlertPolicyRoute,
    tenantAlertMethodRoute,
    tenantAlertActionRoute,
    tenantUserRoute,
    tenantApiTokenRoute,
    tenantOperationLogRoute,
    tenantTasksRoute,
    tenantManageRoute,
    adminTenantTasksRoute,
    accountRoute,
    statusManageRoute,
    overviewRoute,
    taskOverviewRoute,
    probeOverviewRoute,
    siteProfileRoute,
    dimensionRoute,
    chartsRoute,
    sloRoute,
    sloManageRoute,
    taskScheduledRoute,
    taskOnetimeRoute,
    pingLogsRoute,
    httpLogsRoute,
    websocketLogsRoute,
    dnsLogsRoute,
    sqlLogsRoute,
    mtrLogsRoute,
    fileDownloadLogsRoute,
    webSpeedTestLogsRoute,
    certLogsRoute,
    activeAlertsRoute,
    alertRecordsRoute,
    alertPolicyRoute,
    alertMethodRoute,
    alertActionRoute,
    alertNoiseRoute,
    siteRoute,
    probeRoute,
    probeDiagnosticsRoute,
    ipamOverviewRoute,
    ipamVLANRoute,
    ipamRoute,
    ipamAssetsRoute,
    userRoute,
    sysRoute,
    systemMonitorRoute,
    operationLogRoute,
    configSnapshotsRoute,
    timelineRoute,
    diagnosticsRoute,
    incidentResponseRoute,
    topologyRoute,
    securityPoliciesRoute,
    apiTokenRoute,
    retentionRoute,
    taskDetailRoute,
  ]),
]);

// Final Router
export const router = createRouter({ routeTree, context: { queryClient: undefined! } });

// Type Safety
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
