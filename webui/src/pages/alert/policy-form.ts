import {
  ALERT_TASK_TYPE_ALL,
  type PolicyConditionRow,
  alertTypeLabel as formatAlertTypeLabel,
  autoAlertType,
  fieldsForTaskType,
  isPluginTaskType,
  newPolicyConditionRow,
  normalizeTaskType,
  parseThresholdValue,
  safeParseJSON,
  taskTypeLabel,
} from "./shared";
import {
  joinList,
} from "@/lib/frontend-utils";

export type PolicyFormState = {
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

export const DEFAULT_POLICY_FORM: PolicyFormState = {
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

export function conditionsToGroups(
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

export function groupsToConditions(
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

export function buildPolicyCondition(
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

export function parsePolicyFormFromItem(item: any): Partial<PolicyFormState> {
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

export function policyRuleSummary(item: any, t: any): string {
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

export function policyTargetSummary(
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

export function policyTypeLabel(type?: string): string {
  if (type === "UptimeAlertPolicy") {
    return "探针离线告警策略";
  }
  if (type === "IPAMAssetOfflineAlertPolicy") {
    return "IPAM资产离线告警策略";
  }
  return "任务告警策略";
}
