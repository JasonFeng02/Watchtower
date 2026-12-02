import { useLocation } from "@tanstack/react-router";
import { isTenantFeature, tenantFeatures } from "@/lib/permission";
import { TenantObservabilityPage } from "./TenantObservabilityPage";
import { TenantCatalogPage } from "./TenantCatalogPage";
import { TenantOpsPage } from "./TenantOpsPage";
import { TenantTaskPage } from "./TenantTaskPage";
import { TenantSettingsPage } from "./TenantSettingsPage";

export function TenantFeaturePage() {
  const feature = useLocation().pathname.replace(/^\/tenant\//, "").replace(/\/$/, "");
  if (!isTenantFeature(feature)) return null;
  switch (tenantFeatures[feature]) {
    case "quality":
    case "logs": return <TenantObservabilityPage key={feature} feature={feature} />;
    case "catalog": return <TenantCatalogPage key={feature} feature={feature} />;
    case "ops": return <TenantOpsPage key={feature} feature={feature} />;
    case "tasks": return <TenantTaskPage mode={feature === "task-scheduled" ? "Scheduled" : "OneTime"} />;
    case "settings": return <TenantSettingsPage key={feature} feature={feature} />;
  }
}
