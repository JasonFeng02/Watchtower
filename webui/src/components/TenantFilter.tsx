import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface TenantFilterProps {
  language?: string;
  value: string;
  onChange: (tenantId: string) => void;
  label?: string;
  defaultLabel?: string;
  className?: string;
}

export function TenantFilter({ value, onChange, label, defaultLabel, className, language }: TenantFilterProps) {
  const { t } = useTranslation(undefined, { lng: language });
  const id = useId();
  const { isAdmin } = useWorkspace();
  const tenants = useQuery({
    queryKey: ["tenants"],
    queryFn: () => apiGet<Array<{ id: number; name: string }>>("/tenants"),
    enabled: isAdmin,
  });

  if (!isAdmin) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {label && <Label htmlFor={id} className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</Label>}
      <Select value={value || "all"} onValueChange={(selected) => onChange(selected === "all" ? "" : selected)}>
        <SelectTrigger id={id} aria-label={label ? undefined : t("common.filterByTenant")} className="w-40 max-w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{defaultLabel ?? t("common.allTenants")}</SelectItem>
          {tenants.data?.map((tenant) => (
            <SelectItem key={tenant.id} value={String(tenant.id)}>{tenant.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {tenants.isError && <span role="alert" className="text-sm text-destructive">{tenants.error.message}</span>}
    </div>
  );
}
