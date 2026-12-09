import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  KeyRound,
  Loader2,
  Plus,
  RotateCw,
  Search,
  ShieldCheck,
  Shield,
  User as UserIcon,
} from "lucide-react";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { isAdminRole, isReadOnlyUser } from "@/lib/permission";
import { useWorkspace } from "@/lib/workspace";
import { useAuthStore } from "@/stores";
import { toast } from "sonner";
import { TablePagination } from "@/components/common/TablePagination";
import { TenantIdentifierField } from "@/components/TenantIdentifierField";
import { useTablePagination } from "@/hooks/use-table-pagination";

import type { Tenant } from "@/pages/system/TenantManagePage";

type UserRole = "Admin" | "User" | "Auditor";

interface UserItem {
  id: number;
  username: string;
  roleType: UserRole | string;
  tenantId?: number;
  createdAt?: string;
  updatedAt?: string;
  lastLoginAt?: string;
  lastLoginIp?: string;
}

interface CreateUserForm {
  username: string;
  password: string;
  confirmPassword: string;
  roleType: UserRole;
  tenantId: number;
}

interface RoleForm {
  roleType: UserRole;
  tenantId: number;
}

interface SelfPasswordForm {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}

interface ResetPasswordForm {
  password: string;
  confirmPassword: string;
}

const initialForm: CreateUserForm = {
  username: "",
  password: "",
  confirmPassword: "",
  roleType: "User",
  tenantId: 0,
};

const initialRoleForm: RoleForm = {
  roleType: "User",
  tenantId: 0,
};

const initialSelfPasswordForm: SelfPasswordForm = {
  oldPassword: "",
  newPassword: "",
  confirmPassword: "",
};

const initialResetPasswordForm: ResetPasswordForm = {
  password: "",
  confirmPassword: "",
};

function roleLabel(roleType: string) {
  if (isAdminRole(roleType)) return "系统管理员";
  if (isReadOnlyUser(roleType)) return "租户只读用户";
  return "租户管理员";
}

function formatDateTime(dateStr?: string) {
  if (!dateStr) return "-";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleString("zh-CN", { hour12: false });
}

function validateNewPassword(password: string, confirmPassword: string) {
  if (!password) {
    toast.error("请输入新密码");
    return false;
  }
  if (password.length < 6) {
    toast.error("密码长度不能少于 6 位");
    return false;
  }
  if (!confirmPassword) {
    toast.error("请输入确认密码");
    return false;
  }
  if (password !== confirmPassword) {
    toast.error("两次输入的密码不一致");
    return false;
  }
  return true;
}

function UserRoleBadge({ roleType }: { roleType: string }) {
  if (isAdminRole(roleType)) {
    return (
      <Badge variant="default" className="font-medium">
        <Shield className="mr-1 h-3 w-3" /> 系统管理员
      </Badge>
    );
  }
  if (isReadOnlyUser(roleType)) {
    return (
      <Badge variant="outline" className="font-medium">
        <ShieldCheck className="mr-1 h-3 w-3" /> 租户只读用户
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="font-medium">
      租户管理员
    </Badge>
  );
}

function RoleSelect({
  value,
  onChange,
  includeAdmin = true,
}: {
  value: UserRole;
  onChange: (value: UserRole) => void;
  includeAdmin?: boolean;
}) {
  return (
    <Select value={value} onValueChange={(value) => onChange(value as UserRole)}>
      <SelectTrigger>
        <SelectValue placeholder="请选择用户类型" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="User">租户管理员</SelectItem>
        <SelectItem value="Auditor">租户只读用户</SelectItem>
        {includeAdmin && <SelectItem value="Admin">系统管理员</SelectItem>}
      </SelectContent>
    </Select>
  );
}

function TenantSelect({ tenants, value, onChange }: {
  tenants: Tenant[];
  value: number;
  onChange: (id: number) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label>所属租户</Label>
      <Select value={value ? String(value) : ""} onValueChange={v => onChange(Number(v))}>
        <SelectTrigger><SelectValue placeholder="请选择租户" /></SelectTrigger>
        <SelectContent>
          {tenants.map(tenant => <SelectItem key={tenant.id} value={String(tenant.id)}>
            {tenant.name}{!tenant.enabled && "（停用）"}
          </SelectItem>)}
        </SelectContent>
      </Select>
      {!tenants.length && <p className="text-sm text-muted-foreground">请先在租户管理中创建租户。</p>}
    </div>
  );
}

function AccountInfoCard({
  user,
  isLoading,
  isError,
  error,
}: {
  user?: UserItem;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
}) {
  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>账户信息</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex h-32 items-center justify-center text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : isError ? (
          <div className="h-32 text-center text-destructive">
            获取账户信息失败：{(error as any)?.message || "未知错误"}
          </div>
        ) : user ? (
          <dl className="grid gap-4 md:grid-cols-2">
            <div className="rounded-md border p-4">
              <dt className="text-sm text-muted-foreground">用户名</dt>
              <dd className="mt-1 font-medium">{user.username}</dd>
            </div>
            <div className="rounded-md border p-4">
              <dt className="text-sm text-muted-foreground">用户类型</dt>
              <dd className="mt-1">
                <UserRoleBadge roleType={String(user.roleType)} />
              </dd>
            </div>
            <div className="rounded-md border p-4">
              <dt className="text-sm text-muted-foreground">最后登录时间</dt>
              <dd className="mt-1 font-medium">
                {formatDateTime(user.lastLoginAt)}
              </dd>
            </div>
            <div className="rounded-md border p-4">
              <dt className="text-sm text-muted-foreground">最后登录 IP</dt>
              <dd className="mt-1 font-medium">{user.lastLoginIp || "-"}</dd>
            </div>
            <div className="rounded-md border p-4">
              <dt className="text-sm text-muted-foreground">创建时间</dt>
              <dd className="mt-1 font-medium">
                {formatDateTime(user.createdAt)}
              </dd>
            </div>
            <div className="rounded-md border p-4">
              <dt className="text-sm text-muted-foreground">更新时间</dt>
              <dd className="mt-1 font-medium">
                {formatDateTime(user.updatedAt)}
              </dd>
            </div>
          </dl>
        ) : (
          <div className="h-32 text-center text-muted-foreground">暂无数据</div>
        )}
      </CardContent>
    </Card>
  );
}

export function UserPage() {
  const qc = useQueryClient();
  const location = useLocation();
  const storedUser = useAuthStore((state) => state.user);
  const { canWrite } = useWorkspace();
  const isAccountView = location.pathname === "/account";
  const [searchQuery, setSearchQuery] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selfPasswordOpen, setSelfPasswordOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<UserItem | null>(null);
  const [roleTarget, setRoleTarget] = useState<UserItem | null>(null);
  const [form, setForm] = useState<CreateUserForm>(initialForm);
  const [roleForm, setRoleForm] = useState<RoleForm>(initialRoleForm);
  const [selfPasswordForm, setSelfPasswordForm] = useState<SelfPasswordForm>(
    initialSelfPasswordForm,
  );
  const [resetPasswordForm, setResetPasswordForm] = useState<ResetPasswordForm>(
    initialResetPasswordForm,
  );

  const {
    data: currentUser,
    isLoading: isMeLoading,
    isFetching: isMeFetching,
    isError: isMeError,
    error: meError,
    refetch: refetchMe,
  } = useQuery({
    queryKey: ["users", "me"],
    queryFn: () => apiGet<UserItem>("/users/me"),
  });

  const isAdmin = isAdminRole(currentUser?.roleType ?? storedUser?.roleType);
  const isTenant = !isAdmin && !!(currentUser ?? storedUser);
  const isManageView = !isAccountView && (isAdmin || isTenant);
  const canManageMembers = isAdmin || (isTenant && canWrite);

  const {
    data: usersData = [],
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["users", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet<UserItem[]>(isTenant ? "/tenant/members" : "/users"),
    enabled: isManageView,
  });

  const tenants = useQuery({
    queryKey: ["tenants"],
    queryFn: () => apiGet<Tenant[]>("/tenants"),
    enabled: isAdmin,
  });

  const tenantProfile = useQuery({
    queryKey: ["tenant", "profile"],
    queryFn: () =>
      apiGet<{
        name: string;
        identifier: string;
        usedTasks: number;
        assignedProbes: number;
        limits: {
          maxTasks: number;
          maxProbes: number;
          maxBoundProbesPerTask: number;
          minTaskIntervalSeconds: number;
        };
      }>("/tenant/profile"),
    enabled: isTenant && isAccountView,
  });

  const [identifierDraft, setIdentifierDraft] = useState<string | null>(null);
  const saveIdentifier = useMutation({
    mutationFn: (identifier: string) => apiPut("/tenant/profile/identifier", { identifier }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["tenant", "profile"] });
      setIdentifierDraft(null);
      toast.success("租户标识符已保存");
    },
  });

  const createMut = useMutation({
    mutationFn: (payload: {
      username: string;
      password: string;
      roleType: UserRole;
      tenantId: number;
    }) =>
      isTenant
        ? apiPost("/tenant/members", {
            username: payload.username,
            password: payload.password,
            roleType: payload.roleType,
          })
        : apiPost("/users", payload),
    onSuccess: () => {
      toast.success("用户创建成功");
      qc.invalidateQueries({ queryKey: ["users"] });
      setForm(initialForm);
      setDialogOpen(false);
    },
    onError: (err: any) => {
      toast.error(`创建失败：${err?.message || "请求失败"}`);
    },
  });

  const updateRoleMut = useMutation({
    mutationFn: (payload: { userId: number; roleType: UserRole; tenantId: number }) =>
      isTenant
        ? apiPut(`/tenant/members/${payload.userId}/role`, {
            roleType: payload.roleType,
          })
        : apiPut(`/users/${payload.userId}/role`, {
            roleType: payload.roleType,
            tenantId: payload.tenantId,
          }),
    onSuccess: () => {
      toast.success("用户类型已更新");
      setRoleTarget(null);
      setRoleForm(initialRoleForm);
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["users", "me"] });
    },
    onError: (err: any) => {
      toast.error(`保存失败：${err?.message || "请求失败"}`);
    },
  });

  const changeOwnPasswordMut = useMutation({
    mutationFn: (payload: { oldPassword: string; newPassword: string }) =>
      apiPut("/users/me/password", payload),
    onSuccess: () => {
      toast.success("密码修改成功");
      setSelfPasswordForm(initialSelfPasswordForm);
      setSelfPasswordOpen(false);
    },
    onError: (err: any) => {
      toast.error(`修改失败：${err?.message || "请求失败"}`);
    },
  });

  const resetPasswordMut = useMutation({
    mutationFn: (payload: { userId: number; password: string }) =>
      apiPut(
        isTenant
          ? `/tenant/members/${payload.userId}/password`
          : `/users/${payload.userId}/password`,
        {
          password: payload.password,
        },
      ),
    onSuccess: () => {
      toast.success("密码重置成功");
      setResetPasswordForm(initialResetPasswordForm);
      setResetTarget(null);
    },
    onError: (err: any) => {
      toast.error(`重置失败：${err?.message || "请求失败"}`);
    },
  });

  const users = Array.isArray(usersData) ? usersData : [];

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const roleText = roleLabel(String(u.roleType));
      return (
        String(u.username || "").toLowerCase().includes(q) ||
        roleText.includes(searchQuery.trim()) ||
        String(u.lastLoginIp || "").includes(q)
      );
    });
  }, [users, searchQuery]);

  const {
    page,
    pageSize,
    total,
    totalPages,
    pagedItems: pagedUsers,
    setPage,
    setPageSize,
  } = useTablePagination(filteredUsers);

  const openCreate = () => {
    setForm({
      ...initialForm,
      roleType: isTenant ? "Auditor" : "User",
    });
    setDialogOpen(true);
  };

  const openRole = (user: UserItem) => {
    setRoleTarget(user);
    const roleType = isAdminRole(user.roleType)
      ? "Admin"
      : isReadOnlyUser(user.roleType)
        ? "Auditor"
        : "User";
    setRoleForm({ roleType, tenantId: user.tenantId ?? 0 });
  };

  const handleSubmit = () => {
    const username = form.username.trim();
    if (!username) {
      toast.error("请输入用户名");
      return;
    }
    if (!validateNewPassword(form.password, form.confirmPassword)) {
      return;
    }

    if (!isTenant && form.roleType !== "Admin" && !form.tenantId) return toast.error("请选择所属租户");
    createMut.mutate({
      username,
      password: form.password,
      roleType: form.roleType,
      tenantId: isTenant || form.roleType === "Admin" ? 0 : form.tenantId,
    });
  };

  const handleSaveRole = () => {
    if (!roleTarget) return;
    if (!isTenant && roleForm.roleType !== "Admin" && !roleForm.tenantId) return toast.error("请选择所属租户");
    updateRoleMut.mutate({
      userId: roleTarget.id,
      roleType: roleForm.roleType,
      tenantId: isTenant || roleForm.roleType === "Admin" ? 0 : roleForm.tenantId,
    });
  };

  const handleChangeOwnPassword = () => {
    if (!selfPasswordForm.oldPassword) {
      toast.error("请输入当前密码");
      return;
    }
    if (
      !validateNewPassword(
        selfPasswordForm.newPassword,
        selfPasswordForm.confirmPassword,
      )
    ) {
      return;
    }
    changeOwnPasswordMut.mutate({
      oldPassword: selfPasswordForm.oldPassword,
      newPassword: selfPasswordForm.newPassword,
    });
  };

  const handleResetPassword = () => {
    if (!resetTarget) return;
    if (
      !validateNewPassword(
        resetPasswordForm.password,
        resetPasswordForm.confirmPassword,
      )
    ) {
      return;
    }
    resetPasswordMut.mutate({
      userId: resetTarget.id,
      password: resetPasswordForm.password,
    });
  };

  const handleRefresh = () => {
    refetchMe();
    if (isManageView) {
      refetch();
    }
  };

  const closeResetDialog = (open: boolean) => {
    if (open) return;
    setResetTarget(null);
    setResetPasswordForm(initialResetPasswordForm);
  };

  const closeRoleDialog = (open: boolean) => {
    if (open) return;
    setRoleTarget(null);
    setRoleForm(initialRoleForm);
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">
            {isAccountView ? "我的账户" : isTenant ? "租户成员" : "用户管理"}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isManageView ? (
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                placeholder={isTenant ? "搜索成员 / 用户类型" : "搜索用户名 / 用户类型 / 登录 IP"}
                className="w-72 pl-8"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          ) : null}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="icon" onClick={handleRefresh}>
                <RotateCw
                  className={`h-4 w-4 ${
                    isFetching || isMeFetching ? "animate-spin" : ""
                  }`}
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>刷新</TooltipContent>
          </Tooltip>
          {!isAdmin || isAccountView ? (
            <Button variant="outline" onClick={() => setSelfPasswordOpen(true)}>
              <KeyRound className="mr-2 h-4 w-4" />
              修改密码
            </Button>
          ) : null}
          {isManageView && canManageMembers ? (
            <Button onClick={openCreate}>
              <Plus className="mr-2 h-4 w-4" />
              {isTenant ? "添加成员" : "创建用户"}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex-1">
        {isManageView ? (
          <>
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[90px]">ID</TableHead>
                    <TableHead>用户名</TableHead>
                    <TableHead>用户类型</TableHead>
                    {!isTenant && <TableHead>所属租户</TableHead>}
                    <TableHead className="w-[220px]">最后登录时间</TableHead>
                    {!isTenant && (
                      <>
                        <TableHead className="w-[160px]">最后登录 IP</TableHead>
                        <TableHead className="w-[220px]">创建时间</TableHead>
                      </>
                    )}
                    {canManageMembers && (
                      <TableHead className="w-[210px] text-right">操作</TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell
                        colSpan={isTenant ? (canManageMembers ? 5 : 4) : 8}
                        className="h-32 text-center text-muted-foreground"
                      >
                        <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                      </TableCell>
                    </TableRow>
                  ) : isError ? (
                    <TableRow>
                      <TableCell
                        colSpan={isTenant ? (canManageMembers ? 5 : 4) : 8}
                        className="h-32 text-center text-destructive"
                      >
                        获取用户列表失败：
                        {(error as any)?.message || "未知错误"}
                      </TableCell>
                    </TableRow>
                  ) : filteredUsers.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={isTenant ? (canManageMembers ? 5 : 4) : 8}
                        className="h-32 text-center text-muted-foreground"
                      >
                        暂无数据
                      </TableCell>
                    </TableRow>
                  ) : (
                    pagedUsers.map((u) => {
                      const isSelf = currentUser?.id === u.id;
                      return (
                        <TableRow key={u.id}>
                          <TableCell className="font-mono font-medium text-muted-foreground">
                            {u.id}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <UserIcon className="h-4 w-4 text-muted-foreground" />
                              <span className="font-medium">{u.username}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <UserRoleBadge roleType={String(u.roleType)} />
                          </TableCell>
                          {!isTenant && (
                            <TableCell>{tenants.data?.find(tenant => tenant.id === u.tenantId)?.name || (u.tenantId ? "#" + u.tenantId : "—")}</TableCell>
                          )}
                          <TableCell className="text-muted-foreground">
                            {formatDateTime(u.lastLoginAt)}
                          </TableCell>
                          {!isTenant && (
                            <>
                              <TableCell className="font-mono text-muted-foreground">
                                {u.lastLoginIp || "-"}
                              </TableCell>
                              <TableCell className="text-muted-foreground">
                                {formatDateTime(u.createdAt)}
                              </TableCell>
                            </>
                          )}
                          {canManageMembers && (
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-2">
                                {(!isTenant || !isSelf) && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => openRole(u)}
                                  >
                                    类型
                                  </Button>
                                )}
                                {isSelf ? (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setSelfPasswordOpen(true)}
                                  >
                                    <KeyRound className="mr-2 h-4 w-4" />
                                    修改
                                  </Button>
                                ) : (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setResetTarget(u)}
                                  >
                                    <KeyRound className="mr-2 h-4 w-4" />
                                    重置
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </Card>
            <TablePagination
              className="px-4 py-3"
              page={page}
              pageSize={pageSize}
              total={total}
              totalPages={totalPages}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </>
        ) : (
          <div className="space-y-4">
            <AccountInfoCard
              user={currentUser}
              isLoading={isMeLoading}
              isError={isMeError}
              error={meError}
            />
            {isTenant && tenantProfile.data && (
              <Card className="max-w-3xl">
                <CardHeader>
                  <CardTitle>所属租户与配额（{tenantProfile.data.name}）</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      ["任务占用", `${tenantProfile.data.usedTasks} / ${tenantProfile.data.limits.maxTasks}`],
                      ["已分配探针", `${tenantProfile.data.assignedProbes} / ${tenantProfile.data.limits.maxProbes}`],
                      ["单任务探针上限", tenantProfile.data.limits.maxBoundProbesPerTask],
                      ["最短定时间隔", `${tenantProfile.data.limits.minTaskIntervalSeconds} 秒`],
                    ].map(([label, val]) => (
                      <div key={String(label)} className="rounded-md border p-4">
                        <dt className="text-sm text-muted-foreground">{label}</dt>
                        <dd className="mt-1 font-medium">{val}</dd>
                      </div>
                    ))}
                  </dl>
                  {canWrite ? (
                    <form className="mt-4 grid max-w-md gap-3" onSubmit={event => {
                      event.preventDefault();
                      if (identifierDraft !== null) saveIdentifier.mutate(identifierDraft);
                    }}>
                      <TenantIdentifierField value={identifierDraft ?? tenantProfile.data.identifier} onChange={setIdentifierDraft} />
                      {saveIdentifier.error && <p role="alert" className="text-sm text-destructive">{saveIdentifier.error.message}</p>}
                      <Button className="w-fit" disabled={saveIdentifier.isPending || identifierDraft === null || identifierDraft === tenantProfile.data.identifier}>
                        保存标识符
                      </Button>
                    </form>
                  ) : (
                    <p className="mt-4 text-sm">租户标识符 · {tenantProfile.data.identifier}</p>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>创建用户</DialogTitle>
            <DialogDescription>请输入用户信息并选择用户类型。</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="username">用户名</Label>
              <Input
                id="username"
                value={form.username}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, username: e.target.value }))
                }
                placeholder="请输入用户名"
                autoComplete="off"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password">密码</Label>
              <Input
                id="password"
                type="password"
                value={form.password}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, password: e.target.value }))
                }
                placeholder="请输入密码（至少 6 位）"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="confirmPassword">确认密码</Label>
              <Input
                id="confirmPassword"
                type="password"
                value={form.confirmPassword}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    confirmPassword: e.target.value,
                  }))
                }
                placeholder="请再次输入密码"
              />
            </div>
            <div className="grid gap-2">
              <Label>用户类型</Label>
              <RoleSelect
                value={form.roleType}
                includeAdmin={!isTenant}
                onChange={(roleType) =>
                  setForm((prev) => ({ ...prev, roleType }))
                }
              />
            </div>
            {!isTenant && form.roleType !== "Admin" && <TenantSelect tenants={tenants.data || []} value={form.tenantId}
              onChange={tenantId => setForm(prev => ({ ...prev, tenantId }))} />}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDialogOpen(false);
                setForm(initialForm);
              }}
              disabled={createMut.isPending}
            >
              取消
            </Button>
            <Button onClick={handleSubmit} disabled={createMut.isPending}>
              {createMut.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              创建
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!roleTarget} onOpenChange={closeRoleDialog}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>修改用户类型</DialogTitle>
            <DialogDescription>
              {roleTarget ? `正在修改 ${roleTarget.username} 的用户类型。` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 py-4">
            <Label>用户类型</Label>
            <RoleSelect
              value={roleForm.roleType}
              includeAdmin={!isTenant}
              onChange={(roleType) => setRoleForm(prev => ({ ...prev, roleType }))}
            />
            {!isTenant && roleForm.roleType !== "Admin" && <TenantSelect tenants={tenants.data || []} value={roleForm.tenantId}
              onChange={tenantId => setRoleForm(prev => ({ ...prev, tenantId }))} />}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => closeRoleDialog(false)}
              disabled={updateRoleMut.isPending}
            >
              取消
            </Button>
            <Button onClick={handleSaveRole} disabled={updateRoleMut.isPending}>
              {updateRoleMut.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={selfPasswordOpen} onOpenChange={setSelfPasswordOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>修改密码</DialogTitle>
            <DialogDescription>请输入当前密码并设置新密码。</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="oldPassword">当前密码</Label>
              <Input
                id="oldPassword"
                type="password"
                value={selfPasswordForm.oldPassword}
                onChange={(e) =>
                  setSelfPasswordForm((prev) => ({
                    ...prev,
                    oldPassword: e.target.value,
                  }))
                }
                placeholder="请输入当前密码"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="newPassword">新密码</Label>
              <Input
                id="newPassword"
                type="password"
                value={selfPasswordForm.newPassword}
                onChange={(e) =>
                  setSelfPasswordForm((prev) => ({
                    ...prev,
                    newPassword: e.target.value,
                  }))
                }
                placeholder="请输入新密码（至少 6 位）"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="newPasswordConfirm">确认新密码</Label>
              <Input
                id="newPasswordConfirm"
                type="password"
                value={selfPasswordForm.confirmPassword}
                onChange={(e) =>
                  setSelfPasswordForm((prev) => ({
                    ...prev,
                    confirmPassword: e.target.value,
                  }))
                }
                placeholder="请再次输入新密码"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setSelfPasswordOpen(false);
                setSelfPasswordForm(initialSelfPasswordForm);
              }}
              disabled={changeOwnPasswordMut.isPending}
            >
              取消
            </Button>
            <Button
              onClick={handleChangeOwnPassword}
              disabled={changeOwnPasswordMut.isPending}
            >
              {changeOwnPasswordMut.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!resetTarget} onOpenChange={closeResetDialog}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>重置用户密码</DialogTitle>
            <DialogDescription>
              {resetTarget
                ? `正在重置 ${resetTarget.username} 的登录密码。`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="resetPassword">新密码</Label>
              <Input
                id="resetPassword"
                type="password"
                value={resetPasswordForm.password}
                onChange={(e) =>
                  setResetPasswordForm((prev) => ({
                    ...prev,
                    password: e.target.value,
                  }))
                }
                placeholder="请输入新密码（至少 6 位）"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="resetPasswordConfirm">确认新密码</Label>
              <Input
                id="resetPasswordConfirm"
                type="password"
                value={resetPasswordForm.confirmPassword}
                onChange={(e) =>
                  setResetPasswordForm((prev) => ({
                    ...prev,
                    confirmPassword: e.target.value,
                  }))
                }
                placeholder="请再次输入新密码"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => closeResetDialog(false)}
              disabled={resetPasswordMut.isPending}
            >
              取消
            </Button>
            <Button
              onClick={handleResetPassword}
              disabled={resetPasswordMut.isPending}
            >
              {resetPasswordMut.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
