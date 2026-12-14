export async function runBatch(ids: number[], apply: (id: number) => Promise<unknown>) {
  const results = await Promise.allSettled(ids.map(apply));
  const failed = ids.filter((_, i) => results[i].status === "rejected");
  const succeeded = ids.filter((_, i) => results[i].status === "fulfilled");
  return { succeeded, failed };
}
