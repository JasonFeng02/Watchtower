import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface DispatchRun {
  key: string;
  probeIds: number[];
}

export interface DispatchResult {
  probeId: number;
  probeName?: string;
  dispatchId: number;
  status: string;
  success?: boolean;
  raw?: Record<string, any>;
  finishedAt?: string;
  updatedAt?: string;
}

export function isDispatchComplete(probeIds: number[], results: DispatchResult[] = []) {
  const completed = new Set(results
    .filter(row => row.status === "finished" || row.status === "failed")
    .map(row => row.probeId));
  return probeIds.length > 0 && probeIds.every(id => completed.has(id));
}

export function useDispatchResults(run: DispatchRun | null) {
  const [expiredKey, setExpiredKey] = useState("");
  const expired = run?.key === expiredKey;
  const query = useQuery({
    queryKey: ["onetime-results", run?.key],
    queryFn: ({ signal }) => api<DispatchResult[]>(`/tasks/onetime/results/${run!.key}`, { signal }),
    enabled: !!run && !expired,
    staleTime: Infinity,
    refetchInterval: query => run && !expired && !isDispatchComplete(run.probeIds, query.state.data) ? 2000 : false,
  });
  const complete = !!run && isDispatchComplete(run.probeIds, query.data);
  useEffect(() => {
    if (!run || complete) return;
    const timer = window.setTimeout(() => setExpiredKey(run.key), 5 * 60_000);
    return () => window.clearTimeout(timer);
  }, [run, complete]);
  return { ...query, timedOut: expired && !complete };
}
