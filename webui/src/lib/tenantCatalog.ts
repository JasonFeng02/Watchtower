import { runBatch } from "@/lib/batch";
import { apiDelete, apiPut } from "@/lib/api";

type CatalogKind = "dimensions" | "status-pages";

export async function bindTaskToTenantCatalog(
  kind: CatalogKind,
  selectedIds: number[],
  taskId: number,
) {
  if (!taskId) return;
  const { failed } = await runBatch(selectedIds, id => apiPut(`/tenant/${kind}/${id}/tasks/${taskId}`));
  if (failed.length) throw new Error("未更新的关联 ID " + failed.join("、"));
}

export async function syncTaskTenantCatalog(
  kind: CatalogKind,
  items: unknown,
  nextSelectedIds: number[],
  taskId: number,
) {
  if (!taskId || !Array.isArray(items)) return;
  const selected = new Set(nextSelectedIds);
  const changed = items.filter(item => !!item.taskIds?.includes(taskId) !== selected.has(item.id));
  const { failed } = await runBatch(changed.map(item => item.id), id => {
    const path = `/tenant/${kind}/${id}/tasks/${taskId}`;
    return selected.has(id) ? apiPut(path) : apiDelete(path);
  });
  if (failed.length) throw new Error("未更新的关联 ID " + failed.join("、"));
}
