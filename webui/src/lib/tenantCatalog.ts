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
