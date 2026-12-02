import { apiPut } from "@/lib/api";

/**
 * Append a newly created tenant task ID to the selected tenant dimensions or status pages.
 */
export async function bindTaskToTenantCatalog(
  kind: "dimensions" | "status-pages",
  items: unknown,
  selectedIds: number[],
  taskId: number,
) {
  if (!taskId || !selectedIds.length) return;
  const list = Array.isArray(items) ? items : [];
  await Promise.all(
    selectedIds.map((id) => {
      const item = list.find((entry: any) => Number(entry?.id) === id);
      if (!item) return Promise.resolve();
      const existing: number[] = Array.isArray(item.taskIds) ? item.taskIds : [];
      return apiPut(`/tenant/${kind}/${id}`, {
        name: item.name,
        description: item.description || "",
        taskIds: Array.from(new Set([...existing, taskId])),
      });
    }),
  );
}

/**
 * Sync membership of a tenant task across selected tenant dimensions or status pages.
 */
export async function syncTaskTenantCatalog(
  kind: "dimensions" | "status-pages",
  items: unknown,
  nextSelectedIds: number[],
  taskId: number,
) {
  if (!taskId) return;
  const list = Array.isArray(items) ? items : [];
  const nextSet = new Set(nextSelectedIds.map(Number));
  await Promise.all(
    list
      .filter((entry: any) => entry && Number(entry.id) > 0)
      .map((item: any) => {
        const id = Number(item.id);
        const existing: number[] = Array.isArray(item.taskIds)
          ? item.taskIds.map(Number)
          : [];
        const currentlyBound = existing.includes(taskId);
        const shouldBind = nextSet.has(id);
        if (currentlyBound === shouldBind) return Promise.resolve();
        const nextTaskIds = shouldBind
          ? Array.from(new Set([...existing, taskId]))
          : existing.filter((tid) => tid !== taskId);
        return apiPut(`/tenant/${kind}/${id}`, {
          name: item.name,
          description: item.description || "",
          taskIds: nextTaskIds,
        });
      }),
  );
}
