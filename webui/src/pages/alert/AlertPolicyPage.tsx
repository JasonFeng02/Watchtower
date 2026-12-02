import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  Pencil,
  Plus,
  RotateCw,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { AlertNoisePage } from "@/pages/alert/AlertNoisePage";
import { TablePagination } from "@/components/common/TablePagination";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ALERT_TASK_TYPE_ALL,
  OPERATOR_OPTIONS,
  POLICY_TYPE_OPTIONS,
  SEVERITY_OPTIONS,
  TASK_TYPE_OPTIONS,
  type ActionKind,
  type PolicyConditionRow,
  actionTypeLabel,
  alertTypeLabel as formatAlertTypeLabel,
  autoAlertType,
  fieldsForTaskType,
  inferActionKind,
  isAllTaskType,
  isPluginTaskType,
  newPolicyConditionRow,
  normalizeTaskType,
  parseThresholdValue,
  readPolicyActionIDs,
  safeParseJSON,
  taskTypeLabel,
} from "./shared";
import { joinList, parseList } from "@/lib/frontend-utils";
import { pluginTaskOptions } from "@/lib/taskType";

type PolicyFormState = {
  name: string;
  desc: string;
  type: string;
  dimensionId: string;
  enabled: boolean;
  forCount: string;
  recoverCount: string;
  repeatIntervalSeconds: string;
  taskType: string;
  taskScope: "all" | "dimension" | "specific";
  taskIds: number[];
  conditions: PolicyConditionRow[];
  severity: string;
  alertType: string;
  channelActionIDs: number[];
  executeActionIDs: number[];
  runbookId: string;
  autoCreateIncident: boolean;
  maintenanceWindowIds: number[];
  groupKeys: string;
  customField: string;
};

type RuleLeaf = {
  field: string;
  operator: string;
  value: any;
};

const DEFAULT_POLICY_FORM: PolicyFormState = {
  name: "",
  desc: "",
  type: "TaskAlertPolicy",
  dimensionId: "none",
  enabled: true,
  forCount: "3",
  recoverCount: "3",
  repeatIntervalSeconds: "1800",
  taskType: "http",
  taskScope: "all",
  taskIds: [],
  conditions: [
    {
      id: "default_rule_1",
      field: "responseTime",
      operator: ">",
      value: "1500",
      nextOp: "and",
    },
  ],
  severity: "warning",
  alertType: "HTTPThreshold",
  channelActionIDs: [],
  executeActionIDs: [],
  runbookId: "none",
  autoCreateIncident: false,
  maintenanceWindowIds: [],
  groupKeys: "taskId, probeId, measurement",
  customField: "",
};

function hasRuleContent(node: any): boolean {
  if (!node || typeof node !== "object") return false;
  if (node.field || node.operator) return true;
  return Array.isArray(node.items) && node.items.length > 0;
}

function extractRuleSpec(condition: any): any | null {
  if (hasRuleContent(condition?.rules)) return condition.rules;
  if (hasRuleContent(condition)) return condition;
  return null;
}

function formatRuleValue(value: any): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => formatRuleValue(item)).join(", ")}]`;
  }
  if (typeof value === "string") {
    if (
      /^[A-Za-z_][A-Za-z0-9_.:/-]*$/.test(value) &&
      parseThresholdValue(value) === value
    ) {
      return value;
    }
    return JSON.stringify(value);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null) {
    return "null";
  }
  return JSON.stringify(value);
}

function normalizeRuleOperator(raw: string): string {
  const op = String(raw || "")
    .trim()
    .toLowerCase();
  switch (op) {
    case "==":
    case "=":
    case "eq":
      return "=";
    case "!=":
    case "ne":
      return "!=";
    case ">":
    case "gt":
      return ">";
    case ">=":
    case "gte":
      return ">=";
    case "<":
    case "lt":
      return "<";
    case "<=":
    case "lte":
      return "<=";
    case "in":
    case "contains":
    case "regex":
    case "exists":
      return op;
    default:
      return String(raw || "").trim();
  }
}

function ruleLeafFromRow(row: PolicyConditionRow): RuleLeaf {
  return {
    field: row.field,
    operator: row.operator,
    value: parseThresholdValue(row.value),
  };
}

function ruleLeafToText(rule: RuleLeaf): string {
  return `${rule.field} ${rule.operator} ${String(rule.value)}`;
}

function buildRuleSummary(rows: PolicyConditionRow[]): string {
  const activeRows = rows.filter((row) => row.field);
  if (!activeRows.length) return "未设置规则";
  return activeRows
    .map((row, idx) => {
      const text = ruleLeafToText(ruleLeafFromRow(row));
      if (idx >= activeRows.length - 1) return text;
      return `${text} ${String(row.nextOp || "and").toUpperCase()}`;
    })
    .join(" ");
}

function buildRuleTree(rows: PolicyConditionRow[]): any | null {
  const activeRows = rows.filter((row) => row.field);
  if (!activeRows.length) return null;

  const groups: RuleLeaf[][] = [[]];
  activeRows.forEach((row, idx) => {
    groups[groups.length - 1].push(ruleLeafFromRow(row));
    if (idx < activeRows.length - 1 && row.nextOp === "or") {
      groups.push([]);
    }
  });

  const nodes = groups
    .filter((group) => group.length > 0)
    .map((group) =>
      group.length === 1 ? group[0] : { op: "and", items: group },
    );

  if (!nodes.length) return null;
  if (nodes.length === 1) return nodes[0];
  return { op: "or", items: nodes };
}

function toDnfGroups(node: any): RuleLeaf[][] | null {
  if (!node) return [];
  const items = Array.isArray(node?.items) ? node.items : [];
  if (!items.length) {
    if (!node?.field || !node?.operator) return [];
    return [
      [
        {
          field: node.field,
          operator: normalizeRuleOperator(node.operator),
          value: node.value,
        },
      ],
    ];
  }

  const op = String(node?.op || "and").toLowerCase();
  if (op === "or") {
    const groups: RuleLeaf[][] = [];
    for (const item of items) {
      const subGroups = toDnfGroups(item);
      if (subGroups === null) return null;
      groups.push(...subGroups);
    }
    return groups;
  }

  if (op === "and") {
    let mergedGroups: RuleLeaf[][] = [[]];
    for (const item of items) {
      const subGroups = toDnfGroups(item);
      if (subGroups === null) return null;
      const nextGroups: RuleLeaf[][] = [];
      for (const base of mergedGroups) {
        for (const addition of subGroups) {
          nextGroups.push([...base, ...addition]);
        }
      }
      mergedGroups = nextGroups;
    }
    return mergedGroups;
  }

  return null;
}

function rowsFromRuleSpec(
  ruleSpec: any,
  taskType: string,
): PolicyConditionRow[] {
  const fallbackField = fieldsForTaskType(taskType)?.[0]?.value || "succeed";
  const groups = toDnfGroups(ruleSpec);
  if (!groups || !groups.length) {
    return [newPolicyConditionRow(taskType)];
  }

  const rows: PolicyConditionRow[] = [];
  groups.forEach((group, groupIdx) => {
    group.forEach((item, itemIdx) => {
      const isLastInGroup = itemIdx === group.length - 1;
      const isLastGroup = groupIdx === groups.length - 1;
      rows.push({
        id: `${Date.now()}_${groupIdx}_${itemIdx}_${Math.random()
          .toString(36)
          .slice(2, 8)}`,
        field: item.field || fallbackField,
        operator: item.operator || ">",
        value:
          item.value === undefined || item.value === null
            ? ""
            : String(item.value),
        nextOp: isLastInGroup ? (isLastGroup ? "and" : "or") : "and",
      });
    });
  });

  return rows.length ? rows : [newPolicyConditionRow(taskType)];
}

function conditionsToGroups(
  conditions: PolicyConditionRow[],
): PolicyConditionRow[][] {
  if (!conditions.length) return [[]];
  const groups: PolicyConditionRow[][] = [[]];
  conditions.forEach((row, idx) => {
    groups[groups.length - 1].push(row);
    if (idx < conditions.length - 1 && row.nextOp === "or") {
      groups.push([]);
    }
  });
  return groups.filter((g) => g.length > 0);
}

function groupsToConditions(
  groups: PolicyConditionRow[][],
): PolicyConditionRow[] {
  const result: PolicyConditionRow[] = [];
  groups.forEach((group, gIdx) => {
    group.forEach((row, rIdx) => {
      const isLastInGroup = rIdx === group.length - 1;
      const isLastGroup = gIdx === groups.length - 1;
      result.push({
        ...row,
        nextOp: isLastInGroup && !isLastGroup ? "or" : "and",
      });
    });
  });
  return result;
}

function ruleNodePrecedence(node: any): number {
  const op = String(node?.op || "").toLowerCase();
  if (op === "or") return 1;
  if (op === "and") return 2;
  if (op === "not") return 3;
  return 4;
}

function stringifyRuleSpec(ruleSpec: any, parentPrecedence = 0): string {
  if (!ruleSpec) return "-";
  const items = Array.isArray(ruleSpec?.items) ? ruleSpec.items : [];
  if (!items.length) {
    const operator = normalizeRuleOperator(ruleSpec?.operator || "-");
    if (operator === "exists") {
      return `${ruleSpec?.field || "-"} EXISTS`;
    }
    return `${ruleSpec?.field || "-"} ${operator} ${formatRuleValue(
      ruleSpec?.value,
    )}`;
  }

  const op = String(ruleSpec?.op || "and").toLowerCase();
  if (op === "not") {
    const text = `NOT ${stringifyRuleSpec(items[0], 3)}`;
    return 3 < parentPrecedence ? `(${text})` : text;
  }

  const precedence = ruleNodePrecedence(ruleSpec);
  const joiner = op === "or" ? " 或 " : " 且 ";
  const text = items
    .map((item: any) => stringifyRuleSpec(item, precedence))
    .join(joiner);
  return precedence < parentPrecedence ? `(${text})` : text;
}

function firstRuleLeaf(ruleSpec: any): RuleLeaf | null {
  if (!ruleSpec || typeof ruleSpec !== "object") return null;
  const items = Array.isArray(ruleSpec?.items) ? ruleSpec.items : [];
  if (!items.length) {
    if (!ruleSpec?.field || !ruleSpec?.operator) return null;
    return {
      field: ruleSpec.field,
      operator: normalizeRuleOperator(ruleSpec.operator),
      value: ruleSpec.value,
    };
  }
  for (const item of items) {
    const leaf = firstRuleLeaf(item);
    if (leaf) return leaf;
  }
  return null;
}

function buildPolicyCondition(
  form: PolicyFormState,
  includeTaskScope: boolean,
  includeRuleSpec: boolean,
) {
  const ruleTree = buildRuleTree(form.conditions);
  const firstLeaf = ruleTree ? firstRuleLeaf(ruleTree) : null;
  const alertRuleText = buildRuleSummary(form.conditions);

  const scope = {
    taskType: includeTaskScope ? normalizeTaskType(form.taskType) : "",
    allTasks: includeTaskScope
      ? form.taskScope === "all" || form.taskScope === "dimension"
      : true,
    taskIds:
      includeTaskScope && form.taskScope === "specific" ? form.taskIds : [],
  };

  if (!includeRuleSpec) {
    return { scope };
  }

  return {
    scope,
    rules: {
      ...(ruleTree || {}),
      severity: form.severity,
      alertType:
        form.alertType.trim() ||
        autoAlertType(
          form.taskType,
          firstLeaf?.field || form.conditions[0]?.field || "field",
          firstLeaf?.operator || form.conditions[0]?.operator || "op",
        ),
      alertRule: alertRuleText,
      alertValueField: firstLeaf?.field || form.conditions[0]?.field || "",
    },
  };
}

function inferPolicyTaskType(item: any, scope: any): string {
  const scopeTaskType = normalizeTaskType(scope?.taskType || "");
  if (scopeTaskType) {
    return scopeTaskType;
  }
  const targetTag = (
    Array.isArray(item?.targetTags) ? item.targetTags : []
  ).find((tag: any) => String(tag || "").startsWith("measurement:"));
  if (!targetTag) {
    return ALERT_TASK_TYPE_ALL;
  }
  const [, measurement = ""] = String(targetTag).split(":", 2);
  return normalizeTaskType(measurement) || ALERT_TASK_TYPE_ALL;
}

function parsePolicyFormFromItem(item: any): Partial<PolicyFormState> {
  const cond =
    typeof item?.condition === "string"
      ? safeParseJSON(item.condition).value
      : item?.condition || {};
  const scope = cond?.scope || {};
  const rules = extractRuleSpec(cond);
  const fallbackRule = {
    field: "succeed",
    operator: "=",
    value: "false",
  };
  const taskType = inferPolicyTaskType(item, scope);
  const firstRule = firstRuleLeaf(rules) || fallbackRule;
  const conditions = rowsFromRuleSpec(rules, taskType);
  const fieldSet = new Set(fieldsForTaskType(taskType).map((field) => field.value));
  const customField =
    isPluginTaskType(taskType) && firstRule?.field && !fieldSet.has(firstRule.field)
      ? String(firstRule.field)
      : "";
  const hasSpecificTasks =
    Array.isArray(scope?.taskIds) && scope.taskIds.length > 0;
  const hasDimension = Number(item?.dimensionId || 0) > 0;

  return {
    taskType,
    taskScope: hasSpecificTasks
      ? "specific"
      : hasDimension
        ? "dimension"
        : "all",
    taskIds: Array.isArray(scope?.taskIds) ? scope.taskIds : [],
    conditions,
    severity: rules?.severity || cond?.severity || "warning",
    alertType:
      rules?.alertType ||
      cond?.alertType ||
      autoAlertType(
        taskType,
        firstRule?.field || "succeed",
        firstRule?.operator || ">",
      ),
    forCount: String(item?.forCount || 1),
    recoverCount: String(item?.recoverCount || 1),
    repeatIntervalSeconds: String(item?.repeatIntervalSeconds || 0),
    runbookId: item?.runbookId ? String(item.runbookId) : "none",
    autoCreateIncident: !!item?.autoCreateIncident,
    maintenanceWindowIds: Array.isArray(item?.maintenanceWindowIds)
      ? item.maintenanceWindowIds
      : [],
    groupKeys: joinList(item?.groupKeys || []),
    customField,
  };
}

function policyRuleSummary(item: any, t: any): string {
  const cond =
    typeof item?.condition === "string"
      ? safeParseJSON(item.condition).value
      : item?.condition || {};
  const scope = cond?.scope || {};
  const rules = extractRuleSpec(cond);
  if (!rules) {
    if (item?.type === "UptimeAlertPolicy") {
      return formatAlertTypeLabel("ProbeOffline", t);
    }
    if (item?.type === "IPAMAssetOfflineAlertPolicy") {
      return formatAlertTypeLabel("IPAMAssetOffline", t);
    }
    return "-";
  }
  const ruleText = stringifyRuleSpec(rules);
  const forCount = Number(item?.forCount || 1);
  const recoverCount = Number(item?.recoverCount || 1);
  const repeat = Number(item?.repeatIntervalSeconds || 0);
  const windowText = `for=${forCount}, recover=${recoverCount}, repeat=${repeat}s`;
  return `${taskTypeLabel(inferPolicyTaskType(item, scope), t)} / ${ruleText} / ${windowText}`;
}

function policyTargetSummary(
  item: any,
  dimensionNameMap: Record<number, string>,
  taskNameMap: Record<number, string>,
  t: any,
): string {
  if (item?.type === "UptimeAlertPolicy") {
    return t("alert.taskScope.allProbes");
  }
  if (item?.type === "IPAMAssetOfflineAlertPolicy") {
    return "全部 IPAM 资产";
  }
  const cond =
    typeof item?.condition === "string"
      ? safeParseJSON(item.condition).value
      : item?.condition || {};
  const scope = cond?.scope || {};
  const taskIds = Array.isArray(scope?.taskIds) ? scope.taskIds : [];
  if (taskIds.length > 0) {
    const names = taskIds
      .slice(0, 3)
      .map((taskId: number) => taskNameMap[Number(taskId)] || `任务#${taskId}`);
    const suffix = taskIds.length > 3 ? ` +${taskIds.length - 3}` : "";
    return `${t("alert.taskScope.specificTasks")}: ${names.join(", ")}${suffix}`;
  }
  const dimensionID = Number(item?.dimensionId || 0);
  if (dimensionID > 0) {
    return `${t("alert.taskScope.dimension")}: ${
      dimensionNameMap[dimensionID] || `维度#${dimensionID}`
    }`;
  }
  return t("alert.taskScope.allTasks");
}

function policyTypeLabel(type?: string): string {
  if (type === "UptimeAlertPolicy") {
    return "探针离线告警策略";
  }
  if (type === "IPAMAssetOfflineAlertPolicy") {
    return "IPAM资产离线告警策略";
  }
  return "任务告警策略";
}

export function AlertPolicyPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { isTenant, canWrite } = useWorkspace();
  const editable = !isTenant || canWrite;

  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [dimensionFilter, setDimensionFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [form, setForm] = useState<PolicyFormState>(DEFAULT_POLICY_FORM);
  const [tenantForm, setTenantForm] = useState({
    name: "",
    taskId: "",
    failures: "1",
    enabled: true,
  });
  const [togglingPolicyID, setTogglingPolicyID] = useState<number | string | null>(null);

  const {
    data: policies = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["alertPolicies", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/ops/policies" : "/alert-policies"),
  });

  const { data: actions = [] } = useQuery({
    queryKey: ["actions", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/ops/actions" : "/actions"),
  });
  const { data: tasks = [] } = useQuery({
    queryKey: ["tasks", isTenant ? "tenant" : "admin"],
    queryFn: () => apiGet(isTenant ? "/tenant/tasks" : "/tasks"),
  });
  const { data: dimensions = [] } = useQuery({
    queryKey: ["dimensions"],
    queryFn: () => apiGet("/dimensions"),
    enabled: !isTenant,
  });
  const { data: runbooks = [] } = useQuery({
    queryKey: ["runbooks"],
    queryFn: () => apiGet("/runbooks"),
    enabled: !isTenant,
  });
  const { data: maintenanceWindows = [] } = useQuery({
    queryKey: ["maintenance-windows"],
    queryFn: () => apiGet("/alert-policies/maintenance-windows"),
    enabled: !isTenant,
  });
  const { data: securityPolicies } = useQuery({
    queryKey: ["security-policies"],
    queryFn: () => apiGet("/security/policies"),
    enabled: !isTenant,
    staleTime: 60_000,
  });

  const channelActions = useMemo(
    () =>
      (Array.isArray(actions) ? actions : []).filter(
        (a: any) => inferActionKind(a) === "channel",
      ),
    [actions],
  );
  const executeActions = useMemo(
    () =>
      (Array.isArray(actions) ? actions : []).filter(
        (a: any) => inferActionKind(a) === "executor",
      ),
    [actions],
  );
  const isUptimePolicy = form.type === "UptimeAlertPolicy";
  const isIPAMAssetOfflinePolicy =
    form.type === "IPAMAssetOfflineAlertPolicy";
  const isTaskPolicy = !isUptimePolicy && !isIPAMAssetOfflinePolicy;
  const isAllTaskTypeSelected = isTaskPolicy && isAllTaskType(form.taskType);
  const fieldOptions = useMemo(
    () => fieldsForTaskType(form.taskType),
    [form.taskType],
  );
  const taskTypeSelectOptions = useMemo(
    () => [
      ...TASK_TYPE_OPTIONS,
      ...pluginTaskOptions(securityPolicies).filter(
        (plugin) => !TASK_TYPE_OPTIONS.some((item) => item.value === plugin.value),
      ),
    ],
    [securityPolicies],
  );
  const fieldSelectOptions = useMemo(() => {
    if (
      isPluginTaskType(form.taskType) &&
      form.customField.trim() &&
      !fieldOptions.some((item) => item.value === form.customField.trim())
    ) {
      return [
        ...fieldOptions,
        {
          value: form.customField.trim(),
          label: `自定义字段 (${form.customField.trim()})`,
        },
      ];
    }
    return fieldOptions;
  }, [fieldOptions, form.customField, form.taskType]);
  const conditionGroups = useMemo(
    () => conditionsToGroups(form.conditions),
    [form.conditions],
  );
  const taskOptions = useMemo(() => {
    const source = Array.isArray(tasks) ? tasks : [];
    if (isAllTaskType(form.taskType)) {
      return source;
    }
    return source.filter(
      (x: any) =>
        normalizeTaskType(x?.taskType || "") ===
        normalizeTaskType(form.taskType),
    );
  }, [tasks, form.taskType]);
  const operatorOptions = useMemo(
    () =>
      isAllTaskTypeSelected
        ? OPERATOR_OPTIONS.filter(
            (item) => item.value === "=" || item.value === "!=",
          )
        : OPERATOR_OPTIONS,
    [isAllTaskTypeSelected],
  );
  const dimensionNameMap = useMemo(() => {
    const map: Record<number, string> = {};
    (Array.isArray(dimensions) ? dimensions : []).forEach((dim: any) => {
      map[Number(dim.id)] = dim.name || `维度#${dim.id}`;
    });
    return map;
  }, [dimensions]);
  const taskNameMap = useMemo(() => {
    const map: Record<number, string> = {};
    (Array.isArray(tasks) ? tasks : []).forEach((task: any) => {
      map[Number(task.id)] = task.name || `任务#${task.id}`;
    });
    return map;
  }, [tasks]);
  const runbookNameMap = useMemo(() => {
    const map: Record<number, string> = {};
    (Array.isArray(runbooks) ? runbooks : []).forEach((runbook: any) => {
      map[Number(runbook.id)] = runbook.name || `预案#${runbook.id}`;
    });
    return map;
  }, [runbooks]);
  const effectiveAlertType = form.alertType.trim()
    ? form.alertType.trim()
    : autoAlertType(
        form.taskType,
        form.conditions[0]?.field || "succeed",
        form.conditions[0]?.operator || "=",
      );
  const effectiveAlertTypeLabel = formatAlertTypeLabel(effectiveAlertType, t);
  const allTaskRule =
    form.conditions[0] || newPolicyConditionRow(ALERT_TASK_TYPE_ALL);

  useEffect(() => {
    if (!fieldSelectOptions.length) return;
    const invalidExists = form.conditions.some(
      (r) => !fieldSelectOptions.some((x) => x.value === r.field),
    );
    if (invalidExists) {
      setForm((prev) => ({
        ...prev,
        conditions: prev.conditions.map((r) =>
          fieldSelectOptions.some((x) => x.value === r.field)
            ? r
            : {
                ...r,
                field: fieldSelectOptions[0].value,
                operator: isAllTaskType(form.taskType) ? "=" : r.operator,
                value: isAllTaskType(form.taskType) ? "false" : r.value,
              },
        ),
      }));
    }
  }, [fieldSelectOptions, form.conditions, form.taskType]);

  const createPolicyMut = useMutation({
    mutationFn: (payload: any) =>
      apiPost(isTenant ? "/tenant/ops/policies" : "/alert-policies", payload),
    onSuccess: () => {
      toast.success("策略创建成功");
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: ["alertPolicies"] });
    },
    onError: (err: any) => toast.error(`创建失败: ${err.message}`),
  });

  const updatePolicyMut = useMutation({
    mutationFn: ({ id, payload }: { id: number | string; payload: any }) =>
      apiPut(isTenant ? `/tenant/ops/policies/${id}` : `/alert-policies/${id}`, payload),
    onSuccess: () => {
      toast.success("策略更新成功");
      setDialogOpen(false);
      qc.invalidateQueries({ queryKey: ["alertPolicies"] });
    },
    onError: (err: any) => toast.error(`更新失败: ${err.message}`),
  });

  const togglePolicyMut = useMutation({
    mutationFn: ({ id, enabled, item }: { id: number | string; enabled: boolean; item?: any }) =>
      isTenant
        ? apiPut(`/tenant/ops/policies/${id}`, {
            name: item?.name || "",
            enabled,
            failures: item?.failures || 1,
            taskId: Number(item?.taskId || 0),
          })
        : apiPut(`/alert-policies/${id}`, { enabled }),
    onMutate: ({ id }) => setTogglingPolicyID(id),
    onSuccess: (_res, vars) => {
      toast.success(vars.enabled ? "策略已启用" : "策略已禁用");
      qc.invalidateQueries({ queryKey: ["alertPolicies"] });
    },
    onError: (err: any) => toast.error(`切换失败: ${err.message}`),
    onSettled: () => setTogglingPolicyID(null),
  });

  const deletePolicyMut = useMutation({
    mutationFn: (id: number | string) =>
      apiDelete(isTenant ? `/tenant/ops/policies/${id}` : `/alert-policies/${id}`),
    onSuccess: () => {
      toast.success("策略已删除");
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ["alertPolicies"] });
      qc.invalidateQueries({ queryKey: ["actions"] });
    },
    onError: (err: any) => toast.error(`删除失败: ${err.message}`),
  });

  const filteredPolicies = (Array.isArray(policies) ? policies : []).filter(
    (p: any) => {
      const keyword = searchQuery.toLowerCase();
      const matchesType = typeFilter === "all" || (p.type || "") === typeFilter;
      const matchesDimension =
        dimensionFilter === "all" ||
        Number(p.dimensionId || 0) === Number(dimensionFilter);
      return (
        ((p.name || "").toLowerCase().includes(keyword) ||
          (p.desc || "").toLowerCase().includes(keyword)) &&
        matchesType &&
        matchesDimension
      );
    },
  );

  const {
    page,
    pageSize,
    total,
    totalPages,
    pagedItems: pagedPolicies,
    setPage,
    setPageSize,
  } = useTablePagination(filteredPolicies);

  const openNew = () => {
    setEditingItem(null);
    if (isTenant) {
      setTenantForm({ name: "", taskId: "", failures: "1", enabled: true });
      setDialogOpen(true);
      return;
    }
    setForm({
      ...DEFAULT_POLICY_FORM,
      taskIds: [],
      conditions: [newPolicyConditionRow(DEFAULT_POLICY_FORM.taskType)],
      channelActionIDs: [],
      executeActionIDs: [],
      maintenanceWindowIds: [],
    });
    setDialogOpen(true);
  };

  const openEdit = (item: any) => {
    setEditingItem(item);
    if (isTenant) {
      setTenantForm({
        name: item.name || "",
        taskId: String(item.taskId || ""),
        failures: String(item.failures || 1),
        enabled: item.enabled !== false,
      });
      setDialogOpen(true);
      return;
    }
    const parsed = parsePolicyFormFromItem(item);
    setForm({
      name: item.name || "",
      desc: item.desc || "",
      type: item.type || "TaskAlertPolicy",
      dimensionId:
        Number(item.dimensionId || 0) > 0 ? String(item.dimensionId) : "none",
      enabled: item.enabled !== false,
      forCount: parsed.forCount || "1",
      recoverCount: parsed.recoverCount || "1",
      repeatIntervalSeconds: parsed.repeatIntervalSeconds || "0",
      taskType: parsed.taskType || ALERT_TASK_TYPE_ALL,
      taskScope: parsed.taskScope || "all",
      taskIds: parsed.taskIds || [],
      conditions: parsed.conditions?.length
        ? parsed.conditions
        : [newPolicyConditionRow(parsed.taskType || ALERT_TASK_TYPE_ALL)],
      severity: parsed.severity || "warning",
      alertType:
        parsed.alertType ||
        autoAlertType(
          parsed.taskType || ALERT_TASK_TYPE_ALL,
          parsed.conditions?.[0]?.field || "succeed",
          parsed.conditions?.[0]?.operator || "=",
        ),
      channelActionIDs: readPolicyActionIDs(item, "channel"),
      executeActionIDs: readPolicyActionIDs(item, "executor"),
      runbookId: parsed.runbookId || "none",
      autoCreateIncident: parsed.autoCreateIncident || false,
      maintenanceWindowIds: parsed.maintenanceWindowIds || [],
      groupKeys: parsed.groupKeys || joinList(item?.groupKeys || []),
      customField: parsed.customField || "",
    });
    setDialogOpen(true);
  };

  const togglePolicyAction = (
    kind: ActionKind,
    id: number,
    checked: boolean,
  ) => {
    setForm((prev) => {
      const key = kind === "channel" ? "channelActionIDs" : "executeActionIDs";
      const current = prev[key];
      const next = checked
        ? Array.from(new Set([...current, id]))
        : current.filter((x) => x !== id);
      return { ...prev, [key]: next };
    });
  };

  const submitPolicy = () => {
    if (!form.name.trim()) {
      toast.error("策略名称不能为空");
      return;
    }
    if (isTaskPolicy) {
      if (!form.conditions.length) {
        toast.error("请至少添加一条规则");
        return;
      }
      if (
        form.conditions.some(
          (x) => !x.field || !x.operator || x.value.trim() === "",
        )
      ) {
        toast.error("规则字段、操作符和设定值都不能为空");
        return;
      }
    }

    if (
      isTaskPolicy &&
      form.taskScope === "specific" &&
      form.taskIds.length === 0
    ) {
      toast.error("请选择至少一个任务");
      return;
    }
    if (
      isTaskPolicy &&
      form.taskScope === "dimension" &&
      form.dimensionId === "none"
    ) {
      toast.error("请选择一个维度");
      return;
    }
    if (
      isAllTaskTypeSelected &&
      form.conditions.some(
        (x) => x.field !== "succeed" || !["=", "!="].includes(x.operator),
      )
    ) {
      toast.error("全部任务类型仅支持按是否成功进行判断");
      return;
    }

    const condition = buildPolicyCondition(
      form,
      isTaskPolicy,
      isTaskPolicy,
    );
    const forCount = Number(form.forCount || 1);
    const recoverCount = Number(form.recoverCount || 1);
    const repeatIntervalSeconds = Number(form.repeatIntervalSeconds || 0);
    if (!Number.isInteger(forCount) || forCount <= 0) {
      toast.error("触发连续次数必须是大于 0 的整数");
      return;
    }
    if (!Number.isInteger(recoverCount) || recoverCount <= 0) {
      toast.error("恢复连续次数必须是大于 0 的整数");
      return;
    }
    if (!Number.isInteger(repeatIntervalSeconds) || repeatIntervalSeconds < 0) {
      toast.error("重复通知间隔必须是大于等于 0 的整数秒");
      return;
    }

    const payload: any = {
      name: form.name.trim(),
      desc: form.desc.trim(),
      type: form.type,
      enabled: form.enabled,
      forCount,
      recoverCount,
      repeatIntervalSeconds,
      targetTags:
        !isTaskPolicy || isAllTaskType(form.taskType)
          ? []
          : [
              `measurement:${
                isPluginTaskType(form.taskType)
                  ? "plugin"
                  : normalizeTaskType(form.taskType)
              }`,
            ],
      condition,
      channelActionIds: form.channelActionIDs,
      executeActionIds: form.executeActionIDs,
      groupKeys: parseList(form.groupKeys),
      runbookId: form.runbookId === "none" ? 0 : Number(form.runbookId),
      autoCreateIncident: form.autoCreateIncident,
      maintenanceWindowIds: form.maintenanceWindowIds,
    };
    if (isTaskPolicy) {
      payload.dimensionId =
        form.taskScope === "dimension" && form.dimensionId !== "none"
          ? Number(form.dimensionId)
          : 0;
    }

    if (editingItem?.id) {
      updatePolicyMut.mutate({ id: editingItem.id, payload });
    } else {
      createPolicyMut.mutate(payload);
    }
  };

  const submitTenantPolicy = () => {
    if (!tenantForm.name.trim()) {
      toast.error("策略名称不能为空");
      return;
    }
    const taskId = Number(tenantForm.taskId);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      toast.error("请选择关联任务");
      return;
    }
    const failures = Number(tenantForm.failures);
    if (!Number.isInteger(failures) || failures < 1 || failures > 100) {
      toast.error("连续失败次数需为 1 至 100 的整数");
      return;
    }
    const payload = {
      name: tenantForm.name.trim(),
      enabled: tenantForm.enabled,
      failures,
      taskId,
    };
    if (editingItem?.id) {
      updatePolicyMut.mutate({ id: editingItem.id, payload });
    } else {
      createPolicyMut.mutate(payload);
    }
  };

  const saving = createPolicyMut.isPending || updatePolicyMut.isPending;

  return (
    <div className="page-shell">
      <Tabs defaultValue="policies" className="flex min-h-0 flex-1 flex-col gap-4">
        <div className="page-header">
          <div>
            <h2 className="page-title">{t("alert.policy")}</h2>
          </div>
          {!isTenant && (
            <div className="page-toolbar">
              <TabsList>
                <TabsTrigger value="policies">触发策略</TabsTrigger>
                <TabsTrigger value="noise">降噪规则</TabsTrigger>
              </TabsList>
            </div>
          )}
        </div>

        <TabsContent value="policies" className="mt-0 flex min-h-0 flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                placeholder="搜索策略..."
                className="w-72 pl-8"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            {!isTenant && (
              <>
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="筛选类型" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部类型</SelectItem>
                    {POLICY_TYPE_OPTIONS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={dimensionFilter} onValueChange={setDimensionFilter}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="筛选维度" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部维度</SelectItem>
                    {(Array.isArray(dimensions) ? dimensions : []).map((dim: any) => (
                      <SelectItem key={dim.id} value={String(dim.id)}>
                        {dim.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            )}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="icon" onClick={() => refetch()}>
                  <RotateCw className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>刷新</TooltipContent>
            </Tooltip>
            {editable && (
              <Button onClick={openNew}>
                <Plus className="mr-2 h-4 w-4" />
                新建策略
              </Button>
            )}
          </div>

          <div className="flex-1">
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <Table className={isTenant ? "" : "min-w-[1120px]"}>
              <TableHeader>
                {isTenant ? (
                  <TableRow>
                    <TableHead className="w-[100px]">ID</TableHead>
                    <TableHead>{t("common.name")}</TableHead>
                    <TableHead>关联任务</TableHead>
                    <TableHead>触发规则</TableHead>
                    <TableHead>绑定动作</TableHead>
                    <TableHead>{t("common.status")}</TableHead>
                    {editable && (
                      <TableHead className="text-right w-[120px]">
                        {t("common.actions")}
                      </TableHead>
                    )}
                  </TableRow>
                ) : (
                  <TableRow>
                    <TableHead className="w-[80px]">ID</TableHead>
                    <TableHead>{t("common.name")}</TableHead>
                    <TableHead>类型</TableHead>
                    <TableHead>任务范围</TableHead>
                    <TableHead>规则</TableHead>
                    <TableHead>事件联动</TableHead>
                    <TableHead>绑定渠道</TableHead>
                    <TableHead>绑定动作</TableHead>
                    <TableHead>{t("common.status")}</TableHead>
                    <TableHead className="text-right w-[120px]">
                      {t("common.actions")}
                    </TableHead>
                  </TableRow>
                )}
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell
                      colSpan={isTenant ? (editable ? 7 : 6) : 10}
                      className="h-32 text-center text-muted-foreground"
                    >
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : filteredPolicies.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={isTenant ? (editable ? 7 : 6) : 10}
                      className="h-32 text-center text-muted-foreground"
                    >
                      {t("common.noData")}
                    </TableCell>
                  </TableRow>
                ) : (
                  pagedPolicies.map((p: any) =>
                    isTenant ? (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {p.id}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <ShieldAlert className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">{p.name}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          {taskNameMap[Number(p.taskId)] || (p.taskId ? `任务#${p.taskId}` : "-")}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          同一探针连续失败 {p.failures || 1} 次触发（首次成功自动恢复）
                        </TableCell>
                        <TableCell>
                          {(Array.isArray(actions) ? actions : []).filter(
                            (a: any) => a.policyId === p.id,
                          ).length}
                        </TableCell>
                        <TableCell>
                          {p.enabled !== false ? (
                            <Badge variant="secondary">启用</Badge>
                          ) : (
                            <Badge variant="secondary">停用</Badge>
                          )}
                        </TableCell>
                        {editable && (
                          <TableCell>
                            <div className="flex justify-end items-center gap-1.5">
                              <Switch
                                size="sm"
                                checked={p.enabled !== false}
                                disabled={
                                  togglePolicyMut.isPending &&
                                  togglingPolicyID === p.id
                                }
                                onCheckedChange={(checked) =>
                                  togglePolicyMut.mutate({
                                    id: p.id,
                                    enabled: !!checked,
                                    item: p,
                                  })
                                }
                              />
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-muted-foreground hover:text-foreground"
                                onClick={() => openEdit(p)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-muted-foreground hover:text-destructive"
                                onClick={() => setDeleteTarget(p)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    ) : (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono text-muted-foreground">
                          {p.id}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <ShieldAlert className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <div className="font-medium">{p.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {p.desc || "-"}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>{policyTypeLabel(p.type)}</TableCell>
                        <TableCell>
                          {policyTargetSummary(
                            p,
                            dimensionNameMap,
                            taskNameMap,
                            t,
                          )}
                        </TableCell>
                        <TableCell className="max-w-[360px] truncate text-xs text-muted-foreground">
                          {policyRuleSummary(p, t)}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {p.autoCreateIncident ? (
                              <Badge variant="secondary">自动事件</Badge>
                            ) : null}
                            {p.runbookId ? (
                              <Badge variant="outline">
                                {runbookNameMap[Number(p.runbookId)] ||
                                  `预案#${p.runbookId}`}
                              </Badge>
                            ) : null}
                            {Array.isArray(p.maintenanceWindowIds) &&
                            p.maintenanceWindowIds.length > 0 ? (
                              <Badge variant="outline">
                                维护窗口 {p.maintenanceWindowIds.length}
                              </Badge>
                            ) : null}
                            {!p.autoCreateIncident &&
                            !p.runbookId &&
                            (!Array.isArray(p.maintenanceWindowIds) ||
                              p.maintenanceWindowIds.length === 0) ? (
                              <span className="text-xs text-muted-foreground">
                                -
                              </span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          {readPolicyActionIDs(p, "channel").length}
                        </TableCell>
                        <TableCell>
                          {readPolicyActionIDs(p, "executor").length}
                        </TableCell>
                        <TableCell>
                          {p.enabled !== false ? (
                            <Badge variant="secondary">启用</Badge>
                          ) : (
                            <Badge variant="secondary">停用</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end items-center gap-1.5">
                            <Switch
                              size="sm"
                              checked={p.enabled !== false}
                              disabled={
                                togglePolicyMut.isPending &&
                                togglingPolicyID === p.id
                              }
                              onCheckedChange={(checked) =>
                                togglePolicyMut.mutate({
                                  id: p.id,
                                  enabled: !!checked,
                                })
                              }
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-muted-foreground hover:text-foreground"
                              onClick={() => openEdit(p)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-muted-foreground hover:text-destructive"
                              onClick={() => setDeleteTarget(p)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ),
                  )
                )}
              </TableBody>
                </Table>
              </div>
            </Card>

            <TablePagination
              className="px-4 py-3"
              page={page}
              pageSize={pageSize}
              total={total}
              totalPages={totalPages}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </div>
        </TabsContent>

        {!isTenant && (
          <TabsContent value="noise" className="mt-0">
            <AlertNoisePage embedded />
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className={isTenant ? "sm:max-w-[520px]" : "max-h-[90vh] overflow-y-auto sm:max-w-[900px]"}>
          <DialogHeader>
            <DialogTitle>
              {editingItem ? "编辑告警策略" : "新建告警策略"}
            </DialogTitle>
          </DialogHeader>

          {isTenant ? (
            <>
              <div className="grid gap-4 py-2">
                <div className="grid gap-2">
                  <Label>策略名称</Label>
                  <Input
                    maxLength={256}
                    value={tenantForm.name}
                    onChange={(e) =>
                      setTenantForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                  />
                </div>
                <div className="grid gap-2">
                  <Label>关联任务</Label>
                  <Select
                    value={tenantForm.taskId}
                    disabled={!!editingItem}
                    onValueChange={(v) =>
                      setTenantForm((prev) => ({ ...prev, taskId: v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="请选择任务" />
                    </SelectTrigger>
                    <SelectContent>
                      {(Array.isArray(tasks) ? tasks : []).map((task: any) => (
                        <SelectItem key={task.id} value={String(task.id)}>
                          {task.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>同一探针连续失败几次触发告警</Label>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={tenantForm.failures}
                    onChange={(e) =>
                      setTenantForm((prev) => ({ ...prev, failures: e.target.value }))
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    后续首次成功时自动恢复。
                  </p>
                </div>
                <div className="flex items-center justify-between rounded border p-3">
                  <Label>启用策略</Label>
                  <Switch
                    checked={tenantForm.enabled}
                    onCheckedChange={(checked) =>
                      setTenantForm((prev) => ({ ...prev, enabled: !!checked }))
                    }
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  取消
                </Button>
                <Button disabled={saving} onClick={submitTenantPolicy}>
                  {saving ? "保存中..." : "保存"}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>

          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label>策略名称</Label>
              <Input
                value={form.name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, name: e.target.value }))
                }
              />
            </div>

            <div className="grid gap-2">
              <Label>描述</Label>
              <Input
                value={form.desc}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, desc: e.target.value }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="grid gap-2">
                <Label>策略类型</Label>
                <Select
                  value={form.type}
                  onValueChange={(v) =>
                    setForm((prev) => ({
                      ...prev,
                      type: v,
                      taskScope:
                        v === "TaskAlertPolicy" ? prev.taskScope : "all",
                      taskIds: v === "TaskAlertPolicy" ? prev.taskIds : [],
                      dimensionId:
                        v === "TaskAlertPolicy" ? prev.dimensionId : "none",
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {POLICY_TYPE_OPTIONS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {isTaskPolicy ? (
                <>
                  <div className="grid gap-2">
                    <Label>告警任务类型</Label>
                    <Select
                      value={form.taskType}
                      onValueChange={(v) =>
                        setForm((prev) => ({
                          ...prev,
                          taskType: v,
                          conditions:
                            v === ALERT_TASK_TYPE_ALL ||
                            prev.taskType === ALERT_TASK_TYPE_ALL
                              ? [newPolicyConditionRow(v)]
                              : prev.conditions.length
                                ? prev.conditions.map((r) => ({ ...r }))
                                : [newPolicyConditionRow(v)],
                          alertType: autoAlertType(
                            v,
                            v === ALERT_TASK_TYPE_ALL
                              ? "succeed"
                              : prev.conditions[0]?.field || "field",
                            v === ALERT_TASK_TYPE_ALL
                              ? "="
                              : prev.conditions[0]?.operator || "op",
                          ),
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {taskTypeSelectOptions.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {taskTypeLabel(item.value, t)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>任务范围</Label>
                    <Select
                      value={form.taskScope}
                      onValueChange={(v: "all" | "dimension" | "specific") =>
                        setForm((prev) => ({
                          ...prev,
                          taskScope: v,
                          taskIds: v === "specific" ? prev.taskIds : [],
                          dimensionId:
                            v === "dimension" ? prev.dimensionId : "none",
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">
                          {t("alert.taskScope.allTasks")}
                        </SelectItem>
                        <SelectItem value="dimension">
                          {t("alert.taskScope.dimension")}
                        </SelectItem>
                        <SelectItem value="specific">
                          {t("alert.taskScope.specificTasks")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid gap-2">
                    <Label>告警对象类型</Label>
                    <div className="flex h-10 items-center rounded-md border bg-muted/30 px-3 text-sm text-muted-foreground">
                      {isIPAMAssetOfflinePolicy ? "IPAM资产" : "-"}
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label>对象范围</Label>
                    <div className="flex h-10 items-center rounded-md border bg-muted/30 px-3 text-sm text-muted-foreground">
                      {isIPAMAssetOfflinePolicy ? "全部 IPAM 资产" : "-"}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-between rounded-md border px-3 py-2">
              <div>
                <Label>启用策略</Label>
                <div className="text-xs text-muted-foreground">
                  关闭后不再产生新告警和事件联动
                </div>
              </div>
              <Switch
                checked={form.enabled}
                onCheckedChange={(enabled) =>
                  setForm((prev) => ({ ...prev, enabled }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="grid gap-2">
                <Label>触发连续次数</Label>
                <Input
                  type="number"
                  min={1}
                  step={1}
                  value={form.forCount}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, forCount: e.target.value }))
                  }
                  placeholder="3"
                />
              </div>
              <div className="grid gap-2">
                <Label>恢复连续次数</Label>
                <Input
                  type="number"
                  min={1}
                  step={1}
                  value={form.recoverCount}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      recoverCount: e.target.value,
                    }))
                  }
                  placeholder="3"
                />
              </div>
              <div className="grid gap-2">
                <Label>重复通知间隔秒数</Label>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  value={form.repeatIntervalSeconds}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      repeatIntervalSeconds: e.target.value,
                    }))
                  }
                  placeholder="1800"
                />
              </div>
            </div>

            {isTaskPolicy && form.taskScope === "dimension" && (
              <div className="grid gap-2">
                <Label>选择维度</Label>
                <Select
                  value={form.dimensionId}
                  onValueChange={(v) =>
                    setForm((prev) => ({ ...prev, dimensionId: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="选择一个维度" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">请选择维度</SelectItem>
                    {(Array.isArray(dimensions) ? dimensions : []).map(
                      (dim: any) => (
                        <SelectItem key={dim.id} value={String(dim.id)}>
                          {dim.name}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}

            {isTaskPolicy && form.taskScope === "specific" && (
              <div className="rounded border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <Label>指定任务</Label>
                  <Badge variant="secondary">{form.taskIds.length}</Badge>
                </div>
                <div className="max-h-[180px] space-y-2 overflow-y-auto pr-1">
                  {taskOptions.length === 0 ? (
                    <div className="text-sm text-muted-foreground">
                      {isAllTaskType(form.taskType)
                        ? "暂无任务，请先创建任务。"
                        : "该类型下暂无任务，请先创建任务。"}
                    </div>
                  ) : (
                    taskOptions.map((task: any) => {
                      const checked = form.taskIds.includes(task.id);
                      return (
                        <label
                          key={task.id}
                          className="flex cursor-pointer items-center justify-between rounded border px-2 py-1.5"
                        >
                          <div className="flex items-center gap-2">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(v) =>
                                setForm((prev) => ({
                                  ...prev,
                                  taskIds: !!v
                                    ? Array.from(
                                        new Set([...prev.taskIds, task.id]),
                                      )
                                    : prev.taskIds.filter((x) => x !== task.id),
                                }))
                              }
                            />
                            <span className="text-sm">{task.name}</span>
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {taskTypeLabel(task.taskType, t)} / ID={task.id}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {isTaskPolicy && isPluginTaskType(form.taskType) && (
              <div className="grid gap-2">
                <Label>插件自定义指标字段</Label>
                <Input
                  value={form.customField}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, customField: e.target.value }))
                  }
                  placeholder="例如 durationMs、statusCode、custom.value"
                />
              </div>
            )}

            {isTaskPolicy ? (
              <>
                {isAllTaskTypeSelected ? (
                  <div className="rounded border p-4 space-y-4">
                    <div className="space-y-1">
                      <Label>规则条件</Label>
                      <p className="text-sm text-muted-foreground">
                        全部任务类型仅支持按任务是否成功进行告警判断。
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                      <div className="grid gap-2">
                        <span className="text-sm font-medium">匹配目标</span>
                        <div className="flex h-10 items-center rounded-md border bg-muted/30 px-3 text-sm">
                          是否成功 (succeed)
                        </div>
                      </div>
                      <div className="grid gap-2">
                        <span className="text-sm font-medium">匹配方式</span>
                        <Select
                          value={allTaskRule.operator}
                          onValueChange={(v) =>
                            setForm((prev) => ({
                              ...prev,
                              conditions: [
                                {
                                  ...(prev.conditions[0] ||
                                    newPolicyConditionRow(ALERT_TASK_TYPE_ALL)),
                                  field: "succeed",
                                  operator: v,
                                  value: prev.conditions[0]?.value || "false",
                                },
                              ],
                              alertType: autoAlertType(
                                prev.taskType,
                                "succeed",
                                v,
                              ),
                            }))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="操作符" />
                          </SelectTrigger>
                          <SelectContent>
                            {operatorOptions.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-2">
                        <span className="text-sm font-medium">匹配内容</span>
                        <Select
                          value={allTaskRule.value || "false"}
                          onValueChange={(v) =>
                            setForm((prev) => ({
                              ...prev,
                              conditions: [
                                {
                                  ...(prev.conditions[0] ||
                                    newPolicyConditionRow(ALERT_TASK_TYPE_ALL)),
                                  field: "succeed",
                                  operator: prev.conditions[0]?.operator || "=",
                                  value: v,
                                },
                              ],
                            }))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="请选择" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="false">失败</SelectItem>
                            <SelectItem value="true">成功</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rule-builder">
                    <Label className="mb-3 block">规则条件</Label>

                    <div className="rule-groups-wrapper">
                      {conditionGroups.map((group, groupIdx) => (
                        <div key={groupIdx} className="rule-group-segment">
                          {groupIdx > 0 && (
                            <div className="rule-or-separator">
                              <span className="rule-or-badge">或</span>
                            </div>
                          )}

                          <div className="rule-group-card">
                            {group.map((rule, ruleIdx) => (
                              <div key={rule.id}>
                                {ruleIdx > 0 && (
                                  <div className="rule-and-row">
                                      <span className="rule-and-badge">且</span>
                                  </div>
                                )}

                                <div className="rule-condition-row">
                                  <div className="rule-field-box rule-field-box--target">
                                    <span className="rule-field-legend">
                                      匹配目标
                                    </span>
                                    <Select
                                      value={rule.field}
                                      onValueChange={(v) =>
                                        setForm((prev) => ({
                                          ...prev,
                                          conditions: prev.conditions.map(
                                            (x) =>
                                              x.id === rule.id
                                                ? { ...x, field: v }
                                                : x,
                                          ),
                                          alertType: autoAlertType(
                                            prev.taskType,
                                            v,
                                            rule.operator,
                                          ),
                                        }))
                                      }
                                    >
                                      <SelectTrigger className="rule-select-trigger">
                                        <SelectValue placeholder="字段" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {fieldSelectOptions.map((item) => (
                                          <SelectItem
                                            key={item.value}
                                            value={item.value}
                                          >
                                            {item.label}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </div>

                                  <div className="rule-field-box rule-field-box--method">
                                    <span className="rule-field-legend">
                                      匹配方式
                                      <span className="rule-required">*</span>
                                    </span>
                                    <Select
                                      value={rule.operator}
                                      onValueChange={(v) =>
                                        setForm((prev) => ({
                                          ...prev,
                                          conditions: prev.conditions.map(
                                            (x) =>
                                              x.id === rule.id
                                                ? { ...x, operator: v }
                                                : x,
                                          ),
                                          alertType: autoAlertType(
                                            prev.taskType,
                                            rule.field,
                                            v,
                                          ),
                                        }))
                                      }
                                    >
                                      <SelectTrigger className="rule-select-trigger">
                                        <SelectValue placeholder="操作符" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {operatorOptions.map((item) => (
                                          <SelectItem
                                            key={item.value}
                                            value={item.value}
                                          >
                                            {item.label}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </div>

                                  <div className="rule-field-box rule-field-box--content">
                                    <span className="rule-field-legend">
                                      匹配内容
                                      <span className="rule-required">*</span>
                                    </span>
                                    <Input
                                      className="rule-value-input"
                                      value={rule.value}
                                      onChange={(e) =>
                                        setForm((prev) => ({
                                          ...prev,
                                          conditions: prev.conditions.map(
                                            (x) =>
                                              x.id === rule.id
                                                ? {
                                                    ...x,
                                                    value: e.target.value,
                                                  }
                                                : x,
                                          ),
                                        }))
                                      }
                                      placeholder="例如：1500"
                                    />
                                  </div>

                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="rule-delete-row-btn"
                                    disabled={form.conditions.length === 1}
                                    onClick={() =>
                                      setForm((prev) => {
                                        const groups = conditionsToGroups(
                                          prev.conditions,
                                        );
                                        groups[groupIdx] = groups[
                                          groupIdx
                                        ].filter((x) => x.id !== rule.id);
                                        const filtered = groups.filter(
                                          (g) => g.length > 0,
                                        );
                                        return {
                                          ...prev,
                                          conditions: filtered.length
                                            ? groupsToConditions(filtered)
                                            : [
                                                newPolicyConditionRow(
                                                  prev.taskType,
                                                ),
                                              ],
                                        };
                                      })
                                    }
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </div>
                            ))}

                            <div className="rule-group-footer">
                              <Button
                                variant="outline"
                                size="sm"
                                className="rule-add-and-btn"
                                onClick={() =>
                                  setForm((prev) => {
                                    const groups = conditionsToGroups(
                                      prev.conditions,
                                    );
                                    groups[groupIdx] = [
                                      ...groups[groupIdx],
                                      newPolicyConditionRow(prev.taskType),
                                    ];
                                    return {
                                      ...prev,
                                      conditions: groupsToConditions(groups),
                                    };
                                  })
                                }
                              >
                                添加且条件
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="rule-delete-group-btn"
                                disabled={
                                  conditionGroups.length <= 1 &&
                                  group.length <= 1
                                }
                                onClick={() =>
                                  setForm((prev) => {
                                    const groups = conditionsToGroups(
                                      prev.conditions,
                                    );
                                    groups.splice(groupIdx, 1);
                                    return {
                                      ...prev,
                                      conditions: groups.length
                                        ? groupsToConditions(groups)
                                        : [
                                            newPolicyConditionRow(
                                              prev.taskType,
                                            ),
                                          ],
                                    };
                                  })
                                }
                              >
                                删除该条件组
                              </Button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <Button
                      variant="outline"
                      className="rule-add-or-btn"
                      onClick={() =>
                        setForm((prev) => {
                          const groups = conditionsToGroups(prev.conditions);
                          groups.push([newPolicyConditionRow(prev.taskType)]);
                          return {
                            ...prev,
                            conditions: groupsToConditions(groups),
                          };
                        })
                      }
                    >
                      添加或条件
                    </Button>
                  </div>
                )}

                <div className="grid gap-2">
                  <Label>告警级别</Label>
                  <Select
                    value={form.severity}
                    onValueChange={(v) =>
                      setForm((prev) => ({ ...prev, severity: v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SEVERITY_OPTIONS.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-2">
                  <Label>告警类型</Label>
                  <div className="flex min-h-10 items-center rounded-md border bg-muted/30 px-3 text-sm">
                    {effectiveAlertTypeLabel}
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
                {isIPAMAssetOfflinePolicy
                  ? "IPAM资产离线告警策略会在已登记资产离线时触发，无需配置规则条件。"
                  : "探针离线告警策略仅在任一探针离线时触发，无需配置规则条件和分组键。"}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <Label>绑定通知渠道</Label>
                  <Badge variant="secondary">
                    {form.channelActionIDs.length}
                  </Badge>
                </div>
                <div className="max-h-[180px] space-y-2 overflow-y-auto pr-1">
                  {channelActions.length === 0 ? (
                    <div className="text-sm text-muted-foreground">
                      暂无渠道动作，请先在“告警方式”页创建。
                    </div>
                  ) : (
                    channelActions.map((a: any) => {
                      const checked = form.channelActionIDs.includes(a.id);
                      return (
                        <label
                          key={a.id}
                          className="flex cursor-pointer items-center justify-between rounded border px-2 py-1.5"
                        >
                          <div className="flex items-center gap-2">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(v) =>
                                togglePolicyAction("channel", a.id, !!v)
                              }
                            />
                            <span className="text-sm">{a.name}</span>
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {actionTypeLabel(a.actionType)}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="rounded border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <Label>绑定执行动作</Label>
                  <Badge variant="secondary">
                    {form.executeActionIDs.length}
                  </Badge>
                </div>
                <div className="max-h-[180px] space-y-2 overflow-y-auto pr-1">
                  {executeActions.length === 0 ? (
                    <div className="text-sm text-muted-foreground">
                      暂无执行动作，请先在“告警动作”页创建。
                    </div>
                  ) : (
                    executeActions.map((a: any) => {
                      const checked = form.executeActionIDs.includes(a.id);
                      return (
                        <label
                          key={a.id}
                          className="flex cursor-pointer items-center justify-between rounded border px-2 py-1.5"
                        >
                          <div className="flex items-center gap-2">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(v) =>
                                togglePolicyAction("executor", a.id, !!v)
                              }
                            />
                            <span className="text-sm">{a.name}</span>
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {actionTypeLabel(a.actionType)}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <div className="rounded border p-3">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <Label>事件响应与降噪</Label>
                  <div className="text-xs text-muted-foreground">
                    关联处置预案、自动创建事件、维护窗口和告警分组键
                  </div>
                </div>
                <Badge variant="secondary">
                  {form.maintenanceWindowIds.length} 个维护窗口
                </Badge>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="grid gap-2">
                  <Label>处置预案</Label>
                  <Select
                    value={form.runbookId}
                    onValueChange={(runbookId) =>
                      setForm((prev) => ({ ...prev, runbookId }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">不关联</SelectItem>
                      {(Array.isArray(runbooks) ? runbooks : []).map(
                        (runbook: any) => (
                          <SelectItem
                            key={runbook.id}
                            value={String(runbook.id)}
                          >
                            {runbook.name}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>分组键</Label>
                  <Input
                    value={form.groupKeys}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        groupKeys: e.target.value,
                      }))
                    }
                    placeholder="taskId, probeId, measurement"
                  />
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2">
                  <div>
                  <Label>自动创建事件</Label>
                    <div className="text-xs text-muted-foreground">
                      告警触发后生成事件响应记录
                    </div>
                  </div>
                  <Switch
                    checked={form.autoCreateIncident}
                    onCheckedChange={(autoCreateIncident) =>
                      setForm((prev) => ({ ...prev, autoCreateIncident }))
                    }
                  />
                </div>
                <div className="rounded-md border p-2">
                  <div className="mb-2 text-sm font-medium">维护窗口</div>
                  <div className="max-h-[140px] space-y-1 overflow-y-auto pr-1">
                    {(Array.isArray(maintenanceWindows)
                      ? maintenanceWindows
                      : []
                    ).length === 0 ? (
                      <div className="px-2 py-4 text-sm text-muted-foreground">
                        暂无维护窗口，可在本页“降噪规则”中创建。
                      </div>
                    ) : (
                      (Array.isArray(maintenanceWindows)
                        ? maintenanceWindows
                        : []
                      ).map((window: any) => (
                        <label
                          key={window.id}
                          className="flex items-center justify-between rounded px-2 py-1.5 hover:bg-muted/60"
                        >
                          <div className="flex items-center gap-2">
                            <Checkbox
                              checked={form.maintenanceWindowIds.includes(
                                Number(window.id),
                              )}
                              onCheckedChange={(checked) =>
                                setForm((prev) => ({
                                  ...prev,
                                  maintenanceWindowIds: checked
                                    ? Array.from(
                                        new Set([
                                          ...prev.maintenanceWindowIds,
                                          Number(window.id),
                                        ]),
                                      )
                                    : prev.maintenanceWindowIds.filter(
                                        (id) => id !== Number(window.id),
                                      ),
                                }))
                              }
                            />
                            <span className="text-sm">{window.name}</span>
                          </div>
                          {window.enabled === false ? (
                            <Badge variant="outline">禁用</Badge>
                          ) : null}
                        </label>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button disabled={saving} onClick={submitPolicy}>
              {saving ? "保存中..." : "保存"}
            </Button>
          </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除策略？</AlertDialogTitle>
            <AlertDialogDescription>
              删除后不可恢复，策略「{deleteTarget?.name}」将立即失效。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteTarget?.id) deletePolicyMut.mutate(deleteTarget.id);
              }}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
