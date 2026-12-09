import { apiDelete, apiPut } from "@/lib/api";

type CatalogKind = "dimensions" | "status-pages";

export async function bindTaskToTenantCatalog(
  kind: CatalogKind,
  selectedIds: number[],
  taskId: number,
) {
  if (!taskId) return;
  await Promise.all(selectedIds.map((id) => apiPut(`/tenant/${kind}/${id}/tasks/${taskId}`)));
}

export async function syncTaskTenantCatalog(
  kind: CatalogKind,
  items: unknown,
  nextSelectedIds: number[],
  taskId: number,
) {
  if (!taskId || !Array.isArray(items)) return;
  const selected = new Set(nextSelectedIds);
  await Promise.all(items.map((item) => {
    const bound = item.taskIds?.includes(taskId) ?? false;
    const shouldBind = selected.has(item.id);
    if (bound === shouldBind) return;
    const path = `/tenant/${kind}/${item.id}/tasks/${taskId}`;
    return shouldBind ? apiPut(path) : apiDelete(path);
  }));
}
