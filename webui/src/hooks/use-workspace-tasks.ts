import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";

export function useWorkspaceTasks(isTenant: boolean, tenantId: string, refetchInterval?: number) {
  const filter = !isTenant && tenantId ? { tenantId } : undefined;
  return useQuery({
    queryKey: filter ? ["tasks", "admin", tenantId] : ["tasks", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet<any[]>(isTenant ? "/tenant/tasks" : "/tasks", filter),
    refetchInterval,
  });
}
