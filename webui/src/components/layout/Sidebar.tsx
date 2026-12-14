import * as React from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import {
  Globe,
  Clock,
  FileText,
  Bell,
  LogOut,
  Server,
  Cpu,
  Settings,
  ChevronRight,
  Wrench,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarHeader,
  SidebarFooter,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LanguageToggle } from "@/components/layout/LanguageToggle";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { toast } from "sonner";
import { useAuthStore } from "@/stores";
import { isAdminRole, isTenantFeature } from "@/lib/permission";

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const isAdmin = isAdminRole(user?.roleType);
  const isPathActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);
  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      toast.error("本机登录信息已清除，未能确认服务器会话已吊销");
    }
    if (!localStorage.getItem("wt_token")) await navigate({ to: "/" });
  };

  const navGroups = [
    {
      label: t("nav.quality"),
      icon: Globe,
      items: [
        { label: t("nav.overview"), path: "/overview" },
        { label: t("nav.taskOverview"), path: "/task-overview" },
        { label: t("nav.probeOverview", { lng: "en-US" }), path: "/probe-overview" },
        { label: t("nav.siteProfile"), path: "/site-profile" },
      ],
    },
    {
      label: t("nav.taskConfig"),
      icon: Clock,
      items: [
        { label: t("nav.dimension"), path: "/dimension" },
        { label: t("nav.taskScheduled"), path: "/task-scheduled" },
        { label: t("nav.taskOnetime"), path: "/task-onetime" },
        { label: t("nav.statusPages"), path: "/status-pages" },
      ],
    },
    {
      label: "运维工具",
      icon: Wrench,
      items: [
        { label: "诊断工作台", path: "/diagnostics" },
        { label: "事件响应", path: "/incident-response" },
        { label: "拓扑影响面", path: "/topology" },
        { label: "事件时间线", path: "/timeline" },
      ],
    },
    {
      label: t("nav.logCenter"),
      icon: FileText,
      items: [
        { label: t("nav.logsPing"), path: "/logs/ping" },
        { label: t("nav.logsHttp"), path: "/logs/http" },
        { label: t("nav.logsWebsocket"), path: "/logs/websocket" },
        { label: t("nav.logsDns"), path: "/logs/dns" },
        { label: t("nav.logsSql"), path: "/logs/sql" },
        { label: t("nav.logsMtr"), path: "/logs/mtr" },
        { label: t("nav.logsFileDownload") || "FileDownload", path: "/logs/filedownload" },
        { label: t("nav.logsWebSpeedTest") || "WebSpeedTest", path: "/logs/webspeedtest" },
        { label: t("nav.logsCert") || "Cert", path: "/logs/cert" },
      ],
    },
    {
      label: t("nav.alertConfig"),
      icon: Bell,
      items: [
        { label: "活跃告警", path: "/alert-active" },
        { label: t("nav.alertRecords"), path: "/alert-records" },
        { label: t("nav.alertPolicy"), path: "/alert-policy" },
        { label: t("nav.alertMethod"), path: "/alert-method" },
        { label: t("nav.alertAction"), path: "/alert-action" },
      ],
    },
    {
      label: t("nav.probeConfig", { lng: "en-US" }),
      icon: Cpu,
      items: [
        { label: t("nav.siteManage", { lng: "en-US" }), path: "/site" },
        { label: t("nav.probeManage", { lng: "en-US" }), path: "/prober" },
      ],
    },
    {
      label: t("nav.ipam"),
      icon: Server,
      items: [
        { label: t("nav.ipamOverview"), path: "/ipam-overview" },
        { label: t("nav.ipamVlans"), path: "/ipam-vlans" },
        { label: t("nav.ipamSubnet"), path: "/ipam" },
        { label: t("nav.ipamAssets"), path: "/ipam-assets" },
      ],
    },
    {
      label: t("nav.systemConfig"),
      icon: Settings,
      items: [
        { label: t("nav.userManage"), path: "/user" },
        { label: "租户管理", path: "/tenants" },
        { label: t("nav.sysManage"), path: "/sys" },
        { label: t("nav.systemMonitor"), path: "/sys/monitor" },
        { label: "安全治理", path: "/security-policies" },
        { label: "MCP", path: "/api-tokens" },
        { label: "数据保留", path: "/retention" },
        { label: "配置版本", path: "/config-snapshots" },
        { label: t("nav.operationLogs"), path: "/operation-logs" },
      ],
    },
  ];

  const tenantLabels: Record<string, string> = {
    "/user": "租户成员",
    "/operation-logs": "操作日志",
  };
  const visibleNavGroups = isAdmin ? navGroups : navGroups.map(group => ({
    ...group,
    label: group.icon === Settings ? "租户设置" : group.label,
    items: group.items.filter(item => isTenantFeature(item.path.slice(1))).map(item => ({
      label: tenantLabels[item.path] || item.label, path: "/tenant" + item.path,
    })),
  })).filter(group => group.items.length);

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <a href="#" aria-label="WatchTower">
                <img
                  src="/watchtower-logo.svg"
                  alt="WatchTower"
                  className="size-8 rounded-md"
                />
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {visibleNavGroups.map((group) => {
              const activeItem = group.items
                .filter(item => isPathActive(item.path))
                .sort((a, b) => b.path.length - a.path.length)[0];

              return (
                <Collapsible
                  key={group.label}
                  asChild
                  defaultOpen={Boolean(activeItem)}
                  className="group/collapsible"
                >
                  <SidebarMenuItem>
                    <CollapsibleTrigger asChild>
                      <SidebarMenuButton tooltip={group.label}>
                        <group.icon />
                        <span>{group.label}</span>
                        <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                      </SidebarMenuButton>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <SidebarMenuSub>
                        {group.items.map((subItem) => {
                          const isActive = subItem === activeItem;
                          return (
                            <SidebarMenuSubItem key={subItem.path}>
                              {/* @ts-ignore Router issue */}
                              <SidebarMenuSubButton asChild isActive={isActive}>
                                <Link to={subItem.path} activeOptions={{ exact: true }}>
                                  <span>{subItem.label}</span>
                                </Link>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          );
                        })}
                      </SidebarMenuSub>
                    </CollapsibleContent>
                  </SidebarMenuItem>
                </Collapsible>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <div className="grid grid-cols-4 gap-1 group-data-[collapsible=icon]:grid-cols-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-9 w-full">
                <Avatar className="h-7 w-7 rounded-lg">
                  <AvatarFallback className="rounded-lg bg-primary/10 text-xs text-primary">
                    {user?.username?.substring(0, 2)?.toUpperCase() || "U"}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              side="right"
              className="w-56 rounded-lg"
              sideOffset={8}
            >
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium leading-none">
                    {t("common.userInfo")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {user?.username || "-"}
                  </p>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuItem asChild><Link to="/account">我的账户</Link></DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleLogout}>
                <LogOut className="mr-2 h-4 w-4 text-muted-foreground" />
                {t("common.logout")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <LanguageToggle />
          <ThemeToggle />
          <SidebarTrigger className="h-9 w-full" />
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
