import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";

export function useWorkspaceProbes(isTenant: boolean, tenantId: string, refetchInterval?: number) {
  const filter = !isTenant && tenantId ? { tenantId } : undefined;
  return useQuery({
    queryKey: filter ? ["probes", "admin", tenantId] : ["probes", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet<any[]>(isTenant ? "/tenant/probes" : "/prober", filter),
    refetchInterval,
  });
}
