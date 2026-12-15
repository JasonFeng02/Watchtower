import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { apiGet, apiPost, createIdempotentSubmit } from "@/lib/api";
import { queryKeys, scopeForBase } from "@/lib/queryKeys";
import { normalizeTaskType, taskTypeOptions } from "@/lib/taskType";
import { bindTaskToTenantCatalog } from "@/lib/tenantCatalog";
import type { TenantTaskOptions } from "@/lib/tenantQuota";
import { useWorkspace } from "@/lib/workspace";

type TaskDraft = {
  name: string;
  desc: string;
  enabled: boolean;
  taskType: string;
  mode: string;
  cron: string;
  params: unknown;
  dimensionIds: number[];
  statusPageIds?: number[];
  statusPageName?: string;
  probeIds?: number[];
  schedulePolicy?: unknown;
};

export async function createWorkspaceTask(base: string, draft: TaskDraft, submit: ReturnType<typeof createIdempotentSubmit>) {
  if (!base) {
    await apiPost("/tasks", draft);
    return;
  }

  // Tenant tasks have a strict request schema and a separate dimension catalog.
  const { dimensionIds, schedulePolicy: _policy, ...payload } = draft;
  const created = await submit(`${base}/tasks`, payload);
  const taskId = Number(created?.id);
  if (base === "/tenant" && taskId > 0 && dimensionIds.length) {
    try {
      await bindTaskToTenantCatalog("dimensions", dimensionIds, taskId);
    } catch (error) {
      return { taskId, message: error instanceof Error ? error.message : "绑定维度失败" };
    }
  }
}

export function useTaskCreation({ isNew, onClose, onBindingError }: {
  isNew: boolean;
  onClose: () => void;
  onBindingError: (id: number) => void;
}) {
  const { isAdmin, isTenant } = useWorkspace();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const submitIntent = useRef(createIdempotentSubmit());
  // The list filter never determines ownership. Each new form starts unbound.
  const [tenantId, setTenantId] = useState("");
  const canBindTenant = isAdmin && isNew;
  const delegated = canBindTenant && !!tenantId;
  const base = isTenant ? "/tenant" : delegated ? `/tenants/${tenantId}` : "";
  const optionsKey = queryKeys.taskOptions.scope(scopeForBase(base));
  const options = useQuery({
    queryKey: optionsKey,
    queryFn: () => apiGet<TenantTaskOptions>(`${base}/task-options`),
    enabled: !!base,
  });
  const { data: securityPolicies } = useQuery({
    queryKey: queryKeys.sys.securityPolicy(),
    queryFn: () => apiGet("/security/policies"),
    enabled: !isTenant,
    staleTime: 60_000,
  });
  const tenantOptions = base ? options.data : undefined;
  const quotaUnavailable = !!base && (!tenantOptions || options.isError || tenantOptions.usedTasks >= tenantOptions.limits.maxTasks);
  const allTypes = taskTypeOptions(isTenant ? undefined : securityPolicies);
  const allowed = new Set(tenantOptions?.taskTypes.map(normalizeTaskType));
  const formTaskTypes = base
    ? taskTypeOptions().filter(item => !tenantOptions || allowed.has(normalizeTaskType(item.value)))
    : allTypes;

  const create = useMutation({
    mutationFn: (draft: TaskDraft) => createWorkspaceTask(base, draft, submitIntent.current),
    onSuccess: (bindingError, draft) => {
      qc.invalidateQueries({ queryKey: queryKeys.taskDimensions.all() });
      qc.invalidateQueries({ queryKey: queryKeys.dimensions.all() });
      if (draft.mode === "Scheduled") qc.invalidateQueries({ queryKey: queryKeys.statusPages.all() });
      onClose();
      if (bindingError) {
        toast.warning(`任务 #${bindingError.taskId} 已创建，请重新确认维度关联。${bindingError.message}`);
        onBindingError(bindingError.taskId);
      } else {
        toast.success(draft.mode === "OneTime" ? "单次任务已创建" : t("common.success"));
      }
    },
    onError: (error) => toast.error(error.message || t("common.error")),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: queryKeys.tasks.all() });
      if (base) qc.invalidateQueries({ queryKey: optionsKey });
      if (delegated) qc.invalidateQueries({ queryKey: ["tenants", "capacity"] });
    },
  });

  function reset() {
    setTenantId("");
    submitIntent.current = createIdempotentSubmit();
  }

  return {
    create, reset, canBindTenant, delegated, tenantId, setTenantId, base, options, tenantOptions,
    quotaUnavailable, formTaskTypes, listTaskTypes: isTenant ? formTaskTypes : allTypes,
  };
}
