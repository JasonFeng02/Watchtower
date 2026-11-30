import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  CheckSquare,
  Loader2,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import {
  formatDateTime,
  joinList,
  parseJSONSafe,
  parseList,
  parseNumberList,
  stringifyJSON,
} from "@/lib/frontend-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

type RunbookForm = {
  name: string;
  scopeType: string;
  scopeId: string;
  symptom: string;
  checks: string;
  mitigations: string;
  rollbackSteps: string;
  owner: string;
  links: string;
};

type IncidentForm = {
  title: string;
  severity: string;
  status: string;
  affectedSites: string;
  affectedDimensions: string;
  relatedAlerts: string;
  runbookId: string;
  commander: string;
  postmortem: string;
};

const EMPTY_RUNBOOK: RunbookForm = {
  name: "",
  scopeType: "task",
  scopeId: "",
  symptom: "",
  checks: "",
  mitigations: "",
  rollbackSteps: "",
  owner: "",
  links: "[]",
};

const EMPTY_INCIDENT: IncidentForm = {
  title: "",
  severity: "warning",
  status: "open",
  affectedSites: "",
  affectedDimensions: "",
  relatedAlerts: "",
  runbookId: "none",
  commander: "",
  postmortem: "",
};

function runbookPayload(form: RunbookForm) {
  const links = parseJSONSafe<any[]>(form.links, []);
  if (!Array.isArray(links)) throw new Error("链接必须是 JSON 数组");
  return {
    name: form.name.trim(),
    scopeType: form.scopeType,
    scopeId: Number(form.scopeId || 0),
    symptom: form.symptom.trim(),
    checks: parseList(form.checks),
    mitigations: parseList(form.mitigations),
    rollbackSteps: parseList(form.rollbackSteps),
    owner: form.owner.trim(),
    links,
  };
}

function incidentPayload(form: IncidentForm) {
  return {
    title: form.title.trim(),
    severity: form.severity,
    status: form.status,
    affectedSites: parseNumberList(form.affectedSites),
    affectedDimensions: parseNumberList(form.affectedDimensions),
    relatedAlerts: parseList(form.relatedAlerts),
    runbookId: form.runbookId === "none" ? null : Number(form.runbookId),
    commander: form.commander.trim(),
    postmortem: form.postmortem.trim(),
  };
}

function runbookForm(item: any): RunbookForm {
  return {
    name: item?.name || "",
    scopeType: item?.scopeType || "task",
    scopeId: item?.scopeId ? String(item.scopeId) : "",
    symptom: item?.symptom || "",
    checks: joinList(item?.checks),
    mitigations: joinList(item?.mitigations),
    rollbackSteps: joinList(item?.rollbackSteps),
    owner: item?.owner || "",
    links: stringifyJSON(item?.links || []),
  };
}

function incidentForm(item: any): IncidentForm {
  return {
    title: item?.title || "",
    severity: item?.severity || "warning",
    status: item?.status || "open",
    affectedSites: joinList(item?.affectedSites),
    affectedDimensions: joinList(item?.affectedDimensions),
    relatedAlerts: joinList(item?.relatedAlerts),
    runbookId: item?.runbookId ? String(item.runbookId) : "none",
    commander: item?.commander || "",
    postmortem: item?.postmortem || "",
  };
}

function severityVariant(value: string): "default" | "secondary" | "destructive" | "outline" {
  if (value === "critical") return "destructive";
  if (value === "warning") return "secondary";
  return "outline";
}

function severityLabel(value: unknown) {
  switch (String(value || "")) {
    case "critical":
      return "严重";
    case "warning":
      return "预警";
    case "info":
      return "提示";
    default:
      return String(value || "-");
  }
}

function incidentStatusLabel(value: unknown) {
  switch (String(value || "")) {
    case "open":
      return "待处理";
    case "investigating":
      return "处理中";
    case "mitigated":
      return "已缓解";
    case "resolved":
      return "已恢复";
    case "closed":
      return "已关闭";
    default:
      return String(value || "-");
  }
}

function scopeTypeLabel(value: unknown) {
  switch (String(value || "")) {
    case "task":
      return "任务";
    case "probe":
      return "探针";
    case "site":
      return "站点";
    case "dimension":
      return "维度";
    case "ipam":
      return "IPAM";
    case "system":
      return "系统";
    default:
      return String(value || "-");
  }
}

export function IncidentResponsePage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("incidents");
  const [runbookDialog, setRunbookDialog] = useState(false);
  const [incidentDialog, setIncidentDialog] = useState(false);
  const [activeRunbook, setActiveRunbook] = useState<any>(null);
  const [activeIncident, setActiveIncident] = useState<any>(null);
  const [runbook, setRunbook] = useState<RunbookForm>(EMPTY_RUNBOOK);
  const [incident, setIncident] = useState<IncidentForm>(EMPTY_INCIDENT);
  const [selectedIncidentId, setSelectedIncidentId] = useState<number | null>(null);
  const [eventMessage, setEventMessage] = useState("");
  const [actionTitle, setActionTitle] = useState("");

  const runbooksQuery = useQuery({
    queryKey: ["runbooks"],
    queryFn: () => apiGet("/runbooks"),
  });
  const incidentsQuery = useQuery({
    queryKey: ["incidents"],
    queryFn: () => apiGet("/incidents"),
  });
  const incidentDetail = useQuery({
    queryKey: ["incidents", selectedIncidentId],
    queryFn: () => apiGet(`/incidents/${selectedIncidentId}`),
    enabled: !!selectedIncidentId,
  });

  const runbooks = Array.isArray(runbooksQuery.data) ? runbooksQuery.data : [];
  const incidents = Array.isArray(incidentsQuery.data) ? incidentsQuery.data : [];
  const detail = (incidentDetail.data as any) || {};
  const detailIncident = detail.incident || detail;
  const detailEvents = Array.isArray(detail.events) ? detail.events : [];
  const detailActions = Array.isArray(detail.actionItems) ? detail.actionItems : [];

  const saveRunbook = useMutation({
    mutationFn: (payload: any) =>
      activeRunbook?.id
        ? apiPut(`/runbooks/${activeRunbook.id}`, payload)
        : apiPost("/runbooks", payload),
    onSuccess: () => {
      toast.success("处置预案已保存");
      setRunbookDialog(false);
      qc.invalidateQueries({ queryKey: ["runbooks"] });
    },
    onError: (err: any) => toast.error(err?.message || "保存失败"),
  });

  const saveIncident = useMutation({
    mutationFn: (payload: any) =>
      activeIncident?.id
        ? apiPut(`/incidents/${activeIncident.id}`, payload)
        : apiPost("/incidents", payload),
    onSuccess: (item: any) => {
      toast.success("事件已保存");
      setIncidentDialog(false);
      qc.invalidateQueries({ queryKey: ["incidents"] });
      if (item?.incident?.id || item?.id) setSelectedIncidentId(item?.incident?.id || item.id);
    },
    onError: (err: any) => toast.error(err?.message || "保存失败"),
  });

  const deleteRunbook = useMutation({
    mutationFn: (id: number) => apiDelete(`/runbooks/${id}`),
    onSuccess: () => {
      toast.success("处置预案已删除");
      qc.invalidateQueries({ queryKey: ["runbooks"] });
    },
    onError: (err: any) => toast.error(err?.message || "删除失败"),
  });

  const deleteIncident = useMutation({
    mutationFn: (id: number) => apiDelete(`/incidents/${id}`),
    onSuccess: () => {
      toast.success("事件已删除");
      setSelectedIncidentId(null);
      qc.invalidateQueries({ queryKey: ["incidents"] });
    },
    onError: (err: any) => toast.error(err?.message || "删除失败"),
  });

  const addEvent = useMutation({
    mutationFn: () =>
      apiPost(`/incidents/${selectedIncidentId}/events`, {
        type: "note",
        message: eventMessage,
      }),
    onSuccess: () => {
      toast.success("事件已追加");
      setEventMessage("");
      qc.invalidateQueries({ queryKey: ["incidents", selectedIncidentId] });
    },
    onError: (err: any) => toast.error(err?.message || "追加失败"),
  });

  const addAction = useMutation({
    mutationFn: () =>
      apiPost(`/incidents/${selectedIncidentId}/action-items`, {
        title: actionTitle,
        status: "open",
      }),
    onSuccess: () => {
      toast.success("行动项已添加");
      setActionTitle("");
      qc.invalidateQueries({ queryKey: ["incidents", selectedIncidentId] });
    },
    onError: (err: any) => toast.error(err?.message || "添加失败"),
  });

  const openRunbook = (item?: any) => {
    setActiveRunbook(item || null);
    setRunbook(item ? runbookForm(item) : EMPTY_RUNBOOK);
    setRunbookDialog(true);
  };

  const openIncident = (item?: any) => {
    setActiveIncident(item || null);
    setIncident(item ? incidentForm(item) : EMPTY_INCIDENT);
    setIncidentDialog(true);
  };

  const refresh = () => {
    runbooksQuery.refetch();
    incidentsQuery.refetch();
    if (selectedIncidentId) incidentDetail.refetch();
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">事件响应</h2>
        </div>
        <div className="page-toolbar">
          <Button variant="outline" size="icon" onClick={refresh}>
            <RotateCw
              className={`h-4 w-4 ${
                runbooksQuery.isFetching || incidentsQuery.isFetching ? "animate-spin" : ""
              }`}
            />
          </Button>
          <Button variant="outline" onClick={() => openRunbook()}>
            <BookOpen className="mr-2 h-4 w-4" />
            新建预案
          </Button>
          <Button onClick={() => openIncident()}>
            <Plus className="mr-2 h-4 w-4" />
            新建事件
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="incidents">事件</TabsTrigger>
          <TabsTrigger value="runbooks">处置预案</TabsTrigger>
        </TabsList>

        <TabsContent value="incidents" className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>标题</TableHead>
                  <TableHead>级别</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>检测时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {incidentsQuery.isLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-32 text-center">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : incidents.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                      暂无事件
                    </TableCell>
                  </TableRow>
                ) : (
                  incidents.map((item: any) => (
                    <TableRow
                      key={item.id}
                      className="cursor-pointer"
                      onClick={() => setSelectedIncidentId(item.id)}
                    >
                      <TableCell className="font-mono text-xs">{item.id}</TableCell>
                      <TableCell className="font-medium">{item.title}</TableCell>
                      <TableCell>
                        <Badge variant={severityVariant(item.severity)}>{severityLabel(item.severity)}</Badge>
                      </TableCell>
                      <TableCell><Badge variant="outline">{incidentStatusLabel(item.status)}</Badge></TableCell>
                      <TableCell>{formatDateTime(item.detectedAt || item.startedAt)}</TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={(e) => {
                              e.stopPropagation();
                              openIncident(item);
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="hover:text-destructive"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteIncident.mutate(item.id);
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {selectedIncidentId ? `事件 #${selectedIncidentId}` : "事件详情"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {!selectedIncidentId ? (
                <div className="py-16 text-center text-sm text-muted-foreground">
                  选择左侧事件后查看时间线和行动项
                </div>
              ) : incidentDetail.isLoading ? (
                <div className="py-16 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </div>
              ) : (
                <>
                  <div className="space-y-2 text-sm">
                    <div className="font-medium">{detailIncident?.title || "-"}</div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant={severityVariant(detailIncident?.severity)}>{severityLabel(detailIncident?.severity)}</Badge>
                      <Badge variant="outline">{incidentStatusLabel(detailIncident?.status)}</Badge>
                      {detailIncident?.runbookId ? <Badge variant="secondary">预案 #{detailIncident.runbookId}</Badge> : null}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>追加事件</Label>
                    <div className="flex gap-2">
                      <Input value={eventMessage} onChange={(e) => setEventMessage(e.target.value)} />
                      <Button disabled={!eventMessage.trim()} onClick={() => addEvent.mutate()}>追加</Button>
                    </div>
                  </div>
                  <div className="max-h-[220px] space-y-2 overflow-y-auto">
                    {detailEvents.length === 0 ? (
                      <div className="text-sm text-muted-foreground">暂无事件</div>
                    ) : (
                      detailEvents.map((event: any) => (
                        <div key={event.id} className="rounded-md border p-3 text-sm">
                          <div className="flex justify-between gap-2">
                            <span className="font-medium">{event.type || "事件"}</span>
                            <span className="text-xs text-muted-foreground">{formatDateTime(event.at || event.createdAt)}</span>
                          </div>
                          <div className="mt-1 text-muted-foreground">{event.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>添加行动项</Label>
                    <div className="flex gap-2">
                      <Input value={actionTitle} onChange={(e) => setActionTitle(e.target.value)} />
                      <Button disabled={!actionTitle.trim()} onClick={() => addAction.mutate()}>
                        <CheckSquare className="mr-2 h-4 w-4" />
                        添加
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {detailActions.map((item: any) => (
                      <div key={item.id} className="rounded-md border p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{item.title}</span>
                          <Badge variant="outline">{incidentStatusLabel(item.status || "open")}</Badge>
                        </div>
                        <div className="text-xs text-muted-foreground">{item.owner || "-"}</div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="runbooks">
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>名称</TableHead>
                  <TableHead>对象范围</TableHead>
                  <TableHead>负责人</TableHead>
                  <TableHead>检查/缓解</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runbooksQuery.isLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-32 text-center">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : runbooks.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                      暂无处置预案
                    </TableCell>
                  </TableRow>
                ) : (
                  runbooks.map((item: any) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-xs">{item.id}</TableCell>
                      <TableCell>
                        <div className="font-medium">{item.name}</div>
                        <div className="text-xs text-muted-foreground">{item.symptom || "-"}</div>
                      </TableCell>
                      <TableCell>{scopeTypeLabel(item.scopeType)} #{item.scopeId || "-"}</TableCell>
                      <TableCell>{item.owner || "-"}</TableCell>
                      <TableCell>{(item.checks || []).length} / {(item.mitigations || []).length}</TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" onClick={() => openRunbook(item)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="hover:text-destructive" onClick={() => deleteRunbook.mutate(item.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={runbookDialog} onOpenChange={setRunbookDialog}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle>{activeRunbook ? "编辑处置预案" : "新建处置预案"}</DialogTitle></DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label>名称</Label>
              <Input value={runbook.name} onChange={(e) => setRunbook({ ...runbook, name: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label>负责人</Label>
              <Input value={runbook.owner} onChange={(e) => setRunbook({ ...runbook, owner: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label>对象类型</Label>
              <Select value={runbook.scopeType} onValueChange={(scopeType) => setRunbook({ ...runbook, scopeType })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["task", "probe", "site", "dimension", "ipam", "system"].map((item) => (
                    <SelectItem key={item} value={item}>{scopeTypeLabel(item)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>对象 ID</Label>
              <Input type="number" value={runbook.scopeId} onChange={(e) => setRunbook({ ...runbook, scopeId: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>症状</Label>
              <Input value={runbook.symptom} onChange={(e) => setRunbook({ ...runbook, symptom: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>检查步骤（换行）</Label>
              <Textarea value={runbook.checks} onChange={(e) => setRunbook({ ...runbook, checks: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>缓解动作（换行）</Label>
              <Textarea value={runbook.mitigations} onChange={(e) => setRunbook({ ...runbook, mitigations: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>回滚步骤（换行）</Label>
              <Textarea value={runbook.rollbackSteps} onChange={(e) => setRunbook({ ...runbook, rollbackSteps: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>链接 JSON</Label>
              <Textarea className="font-mono text-xs" value={runbook.links} onChange={(e) => setRunbook({ ...runbook, links: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRunbookDialog(false)}>取消</Button>
            <Button onClick={() => saveRunbook.mutate(runbookPayload(runbook))}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={incidentDialog} onOpenChange={setIncidentDialog}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle>{activeIncident ? "编辑事件" : "新建事件"}</DialogTitle></DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2 md:col-span-2">
              <Label>标题</Label>
              <Input value={incident.title} onChange={(e) => setIncident({ ...incident, title: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label>严重级别</Label>
              <Select value={incident.severity} onValueChange={(severity) => setIncident({ ...incident, severity })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="info">提示</SelectItem>
                  <SelectItem value="warning">预警</SelectItem>
                  <SelectItem value="critical">严重</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>状态</Label>
              <Select value={incident.status} onValueChange={(status) => setIncident({ ...incident, status })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["open", "investigating", "mitigated", "resolved", "closed"].map((item) => (
                    <SelectItem key={item} value={item}>{incidentStatusLabel(item)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>处置预案</Label>
              <Select value={incident.runbookId} onValueChange={(runbookId) => setIncident({ ...incident, runbookId })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">不关联</SelectItem>
                  {runbooks.map((item: any) => (
                    <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>负责人</Label>
              <Input value={incident.commander} onChange={(e) => setIncident({ ...incident, commander: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>影响站点 ID（逗号或换行）</Label>
              <Textarea value={incident.affectedSites} onChange={(e) => setIncident({ ...incident, affectedSites: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>影响维度 ID（逗号或换行）</Label>
              <Textarea value={incident.affectedDimensions} onChange={(e) => setIncident({ ...incident, affectedDimensions: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>关联告警 ID（逗号或换行）</Label>
              <Textarea value={incident.relatedAlerts} onChange={(e) => setIncident({ ...incident, relatedAlerts: e.target.value })} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label>复盘</Label>
              <Textarea value={incident.postmortem} onChange={(e) => setIncident({ ...incident, postmortem: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIncidentDialog(false)}>取消</Button>
            <Button onClick={() => saveIncident.mutate(incidentPayload(incident))}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
