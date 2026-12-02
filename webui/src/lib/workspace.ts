import { useAuthStore } from "@/stores";
import { isAdminRole, isReadOnlyUser } from "@/lib/permission";

export function useWorkspace() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = isAdminRole(user?.roleType);
  const isTenant = !!user && !isAdmin;
  const isReadOnly = isReadOnlyUser(user?.roleType);
  const canWrite = !isReadOnly;
  const routePrefix = isTenant ? "/tenant" : "";
  return { user, isAdmin, isTenant, isReadOnly, canWrite, routePrefix };
}
