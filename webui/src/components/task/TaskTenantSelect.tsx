import { useId } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { apiGet } from "@/lib/api";
import type { TenantTaskOptions } from "@/lib/tenantQuota";

type TenantChoice = { id: number; name: string; identifier: string; enabled: boolean };

export function TaskTenantSelect({ value, onChange, options }: {
  value: string;
  onChange: (id: string) => void;
  options: UseQueryResult<TenantTaskOptions>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const tenants = useQuery({
    queryKey: ["tenants"],
    queryFn: () => apiGet<TenantChoice[]>("/tenants"),
  });
  const failed = tenants.isError ? tenants : value && options.isError ? options : null;
  const quota = options.data;
  return (
    <div className="grid min-w-0 gap-2 sm:col-span-2">
      <Label htmlFor={id}>{t("task.bindTenant")}</Label>
      <select id={id} value={value} onChange={event => onChange(event.target.value)}
        className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-ring">
        <option value="">{t("task.platformTask")}</option>
        {tenants.data?.map(tenant => (
          <option key={tenant.id} value={tenant.id} disabled={!tenant.enabled}>
            {tenant.name}{tenant.identifier && ` (${tenant.identifier})`}{!tenant.enabled && ` · ${t("common.disabled")}`}
          </option>
        ))}
      </select>
      {failed ? (
        <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
          {failed.error.message}
          <Button type="button" size="sm" variant="outline" onClick={() => void failed.refetch()}>{t("common.retry")}</Button>
        </div>
      ) : tenants.isLoading || (value && !quota) ? (
        <p role="status" className="text-xs text-muted-foreground">{t("common.loading")}</p>
      ) : value && quota && (
        quota.usedTasks >= quota.limits.maxTasks
          ? <p role="alert" className="text-sm text-destructive">{t("task.tenantFull")}</p>
          : <p className="text-xs text-muted-foreground">{t("task.tenantUsage", { used: quota.usedTasks, max: quota.limits.maxTasks })}</p>
      )}
    </div>
  );
}
