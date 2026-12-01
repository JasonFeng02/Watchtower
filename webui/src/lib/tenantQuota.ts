export interface TenantLimits {
  maxTasks: number;
  maxProbes: number;
  maxBoundProbesPerTask: number;
  minTaskIntervalSeconds: number;
}

export interface TenantCapacity {
  limits: TenantLimits;
  modules: { ipam: number };
  platformTasks: number;
  allocatedTasks: number;
  remainingTasks: number;
  overallocatedTasks?: number;
  tenants: { id: number; usedTasks: number; reservedTasks: number }[];
}

export interface TenantTaskOptions {
  taskTypes: string[];
  limits: TenantLimits;
  usedTasks: number;
}

export function usesSharedTaskQuota(tenant: { id: number; maxTasks: number; quotaVersion?: number }) {
  return tenant.id > 0 && tenant.maxTasks === 0 && (tenant.quotaVersion ?? 0) < 1;
}

export function taskAllocationRange(capacity: TenantCapacity, id: number) {
  const allocation = capacity.tenants.find(tenant => tenant.id === id);
  return {
    used: allocation?.usedTasks ?? 0,
    // Keep the existing reservation editable when a license downgrade leaves the instance over capacity.
    max: Math.min(capacity.limits.maxTasks, Math.max(0, capacity.remainingTasks) + (allocation?.reservedTasks ?? 0)),
  };
}
