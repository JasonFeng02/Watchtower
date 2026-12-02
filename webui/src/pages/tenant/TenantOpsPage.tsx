import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { isReadOnlyUser } from "@/lib/permission";
import { channelNames, channelName, canMarkDeliveryRead, supportsSigning, methodPayload, tokenLabels, type NotificationChannel } from "@/lib/tenantNotifications";
import { useAuthStore } from "@/stores";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type ConfigKind = "policies" | "methods" | "actions";
type View = ConfigKind | "active-alerts" | "alert-records";
const views: Record<string, [View, string]> = {
  "alert-active": ["active-alerts", "活跃告警"], "alert-records": ["alert-records", "告警记录"],
  "alert-policy": ["policies", "告警策略"], "alert-method": ["methods", "通知渠道"], "alert-action": ["actions", "通知动作"],
};
const base = "/tenant";
const selectClass = "h-9 rounded-md border bg-background px-3 text-sm";
const labels = { policies: "策略", methods: "通知渠道", actions: "通知动作" };
const states: Record<string, string> = {
  firing: "告警中", acknowledged: "已确认", recovered: "已恢复", read: "已读", unread: "未读",
  pending: "待发送", sending: "发送中", retry: "等待重试", sent: "已发送", failed: "发送失败",
};
type Row = {
  id: string; name: string; kind: string; taskId?: number; probeId?: number; enabled: boolean; status?: string;
  failures?: number; methodId?: string; policyId?: string; channel?: NotificationChannel;
  transition?: string; attempts?: number; nextAttemptAt?: string; deliveredAt?: string; lastError?: string;
  note?: string; createdAt: string; updatedAt: string;
};
type Task = { id: number; name: string };
type Editor = { kind: ConfigKind; row?: Row };
const localTime = (value?: string) => value ? new Date(value).toLocaleString() : "—";

function RecordEditor({ editor, tasks, methods, policies, close }: {
  editor: Editor; tasks: Task[]; methods: Row[]; policies: Row[]; close: () => void;
}) {
  const { kind, row } = editor;
  const [name, setName] = useState(row?.name || "");
  const [task, setTask] = useState(String(row?.taskId || ""));
  const [enabled, setEnabled] = useState(row?.enabled ?? true);
  const [failures, setFailures] = useState(row?.failures || 1);
  const [method, setMethod] = useState(row?.methodId || "");
  const [policy, setPolicy] = useState(row?.policyId || "");
  const [channel, setChannel] = useState<NotificationChannel>(row?.channel || "inbox");
  const [webhook, setWebhook] = useState("");
  const [signingSecret, setSigningSecret] = useState("");
  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState("");
  const tokenLabel = tokenLabels[channel];
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: () => {
      const path = base + "/ops/" + kind;
      let payload: object;
      if (kind === "methods") payload = methodPayload(name, enabled, channel, { webhook, signingSecret, token, chatId }, !!row);
      else if (kind === "policies") payload = { name, enabled, failures, taskId: Number(task) };
      else payload = { name, enabled, methodId: method, policyId: policy };
      return row ? apiPut(path + "/" + row.id, payload) : apiPost(path, payload);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: [base, "ops"] }); close(); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  function changeChannel(value: NotificationChannel) {
    setChannel(value);
    setWebhook("");
    setSigningSecret("");
    setToken("");
    setChatId("");
  }
  return <Dialog open onOpenChange={open => { if (!open && !save.isPending) close(); }}>
    <DialogContent aria-describedby={undefined}><DialogHeader><DialogTitle>{row ? "更新" : "新建"}{labels[kind]}</DialogTitle></DialogHeader>
      <form onSubmit={submit} className="grid gap-4">
        <label className="grid gap-2 text-sm">名称<Input required maxLength={256} value={name} onChange={e => setName(e.target.value)} /></label>
        {kind === "policies" && <>
          <label className="grid gap-2 text-sm">关联任务
            <select required disabled={!!row} className={selectClass} value={task} onChange={e => setTask(e.target.value)}>
              <option value="">请选择任务</option>{tasks.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="grid gap-2 text-sm">同一探针连续失败几次触发告警
            <Input type="number" required min={1} max={100} value={failures} onChange={e => setFailures(Number(e.target.value))} />
            <span className="text-muted-foreground">后续首次成功时自动恢复。</span>
          </label>
        </>}
        {kind === "methods" && <>
          <label className="grid gap-2 text-sm">渠道类型
            <select className={selectClass} value={channel} disabled={!!row} onChange={e => changeChannel(e.target.value as NotificationChannel)}>
              {Object.entries(channelNames).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          {tokenLabel && <>
            <label className="grid gap-2 text-sm">{tokenLabel}
              <Input type="password" autoComplete="new-password" spellCheck={false} required={!row || !!chatId.trim()}
                value={token} onChange={e => setToken(e.target.value)} />
            </label>
            {channel === "telegram" && <label className="grid gap-2 text-sm">Chat ID
              <Input type="password" autoComplete="new-password" spellCheck={false} required={!row || !!token.trim()}
                value={chatId} onChange={e => setChatId(e.target.value)} />
            </label>}
            {row && <p className="text-sm text-muted-foreground">{channel === "telegram"
              ? "留空沿用当前凭据。更换时请同时填写 Bot Token 和 Chat ID。"
              : "留空沿用当前凭据。"}</p>}
          </>}
          {channel !== "inbox" && !tokenLabel && <>
            <label className="grid gap-2 text-sm">{channel === "slack" ? "Slack Incoming Webhook" : channelNames[channel] + "机器人 Webhook"}
              <Input type="password" autoComplete="new-password" spellCheck={false} required={!row} maxLength={2048}
                value={webhook} onChange={e => { setWebhook(e.target.value); if (!e.target.value.trim()) setSigningSecret(""); }} />
              {row && <span className="text-muted-foreground">留空沿用当前凭据。输入新地址会替换该渠道的凭据。</span>}
            </label>
            {supportsSigning(channel) && <label className="grid gap-2 text-sm">签名密钥（可选）
              <Input type="password" autoComplete="new-password" spellCheck={false} disabled={!webhook.trim()} maxLength={512}
                value={signingSecret} onChange={e => setSigningSecret(e.target.value)} />
              <span className="text-muted-foreground">机器人已开启签名时，填写与此地址配套的密钥。</span>
            </label>}
          </>}
        </>}
        {kind === "actions" && <>
          <label className="grid gap-2 text-sm">触发策略<select required className={selectClass} value={policy} onChange={e => setPolicy(e.target.value)}>
            <option value="">请选择策略</option>{policies.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>
          <label className="grid gap-2 text-sm">通知渠道<select required className={selectClass} value={method} onChange={e => setMethod(e.target.value)}>
            <option value="">请选择渠道</option>{methods.map(m => <option key={m.id} value={m.id}>{m.name} · {channelName(m.channel)}{m.enabled ? "" : "（已停用）"}</option>)}
          </select><span className="text-muted-foreground">同一策略可添加多个动作，分别投递到选定的渠道。</span></label>
        </>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} />启用</label>
        {save.error && <p role="alert" className="text-destructive">{save.error.message}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={close} disabled={save.isPending}>取消</Button>
          <Button type="submit" disabled={save.isPending}>保存</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function DeliveryTable({ rows, methods, writable, saving, onRead }: {
  rows: Row[]; methods: Row[]; writable: boolean; saving: boolean; onRead: (row: Row) => void;
}) {
  return <section className="grid gap-3"><h3 className="font-semibold">通知投递记录</h3>
    <div className="overflow-x-auto rounded-lg border"><Table>
      <TableHeader><TableRow>{["通知", "渠道", "投递状态", "时间"].map(label => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>
        {rows.map(d => {
          const method = methods.find(m => m.id === d.methodId);
          const channel = d.channel || method?.channel || "inbox";
          return <TableRow key={d.id}>
            <TableCell><div>{d.name}</div>{d.transition && <small>{d.transition === "recovered" ? "恢复" : "触发"}{d.probeId ? " · 探针 #" + d.probeId : ""}</small>}</TableCell>
            <TableCell>{method?.name || "—"} · {channelName(channel)}</TableCell>
            <TableCell><div className="flex items-center gap-2">{states[d.status || ""] || "—"}
              {writable && canMarkDeliveryRead(channel, d.status) && <Button size="sm" variant="outline" disabled={saving} onClick={() => onRead(d)}>标记已读</Button>}
            </div>
              {channel !== "inbox" && <small>已尝试 {d.attempts || 0} 次</small>}
              {d.lastError && <div className="text-sm text-destructive">{d.lastError}</div>}
            </TableCell>
            <TableCell><div>{localTime(d.deliveredAt || d.createdAt)}</div>
              {d.status === "retry" && d.nextAttemptAt && <small>下次重试 {localTime(d.nextAttemptAt)}</small>}
            </TableCell>
          </TableRow>;
        })}
        {!rows.length && <TableRow><TableCell colSpan={4} className="py-5 text-center">暂无投递记录</TableCell></TableRow>}
      </TableBody>
    </Table></div>
  </section>;
}

export function TenantOpsPage({ feature }: { feature: string }) {
  const [kind, title] = views[feature];
  const role = useAuthStore(s => s.user?.roleType);
  const writable = !!role && !isReadOnlyUser(role);
  const [editor, setEditor] = useState<Editor | null>(null);
  const qc = useQueryClient();
  const list = useQuery({ queryKey: [base, "ops", kind], queryFn: () => apiGet<Row[]>(base + "/ops/" + kind), refetchInterval: 15000 });
  const tasks = useQuery({ queryKey: [base, "tasks"], queryFn: () => apiGet<Task[]>(base + "/tasks"), enabled: kind !== "methods" && kind !== "actions" });
  const methods = useQuery({ queryKey: [base, "ops", "methods"], queryFn: () => apiGet<Row[]>(base + "/ops/methods"), enabled: kind === "actions" });
  const policies = useQuery({ queryKey: [base, "ops", "policies"], queryFn: () => apiGet<Row[]>(base + "/ops/policies"), enabled: kind === "actions" });
  const deliveries = useQuery({ queryKey: [base, "ops", "deliveries"], queryFn: () => apiGet<Row[]>(base + "/ops/deliveries"), enabled: kind === "actions", refetchInterval: 15000 });
  const mark = useMutation({
    mutationFn: ({ row, status }: { row: Row; status: string }) => apiPut(base + "/ops/" + row.kind + "/" + row.id, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [base, "ops"] }),
  });
  const config = kind !== "active-alerts" && kind !== "alert-records";
  const taskName = (id?: number) => tasks.data?.find(t => t.id === id)?.name || (id ? "任务 #" + id : "—");
  function info(row: Row) {
    if (kind === "policies") return taskName(row.taskId) + " · 连续失败 " + row.failures + " 次";
    if (kind === "methods") return channelName(row.channel);
    if (kind === "actions") return (policies.data?.find(p => p.id === row.policyId)?.name || "—") + " → " + (methods.data?.find(m => m.id === row.methodId)?.name || "—");
    return [taskName(row.taskId), row.probeId && "探针 #" + row.probeId, row.note].filter(Boolean).join(" · ");
  }
  const error = list.error || tasks.error || (kind === "actions" && (methods.error || policies.error || deliveries.error)) || mark.error;
  return <div className="page-shell">
    <div className="page-header"><h2 className="page-title">{title}</h2>
      {writable && config && <Button onClick={() => setEditor({ kind })}>新建{labels[kind]}</Button>}
    </div>
    {error && <p role="alert" className="text-destructive">{error.message}</p>}
    <div className="overflow-x-auto rounded-lg border"><Table><TableHeader><TableRow>
      <TableHead>名称</TableHead><TableHead>{config ? "配置" : "关联任务"}</TableHead><TableHead>状态</TableHead><TableHead>更新时间</TableHead>
      {writable && <TableHead>操作</TableHead>}
    </TableRow></TableHeader><TableBody>
      {!list.data?.length && <TableRow><TableCell colSpan={writable ? 5 : 4} className="p-6 text-center">{list.isLoading ? "加载中…" : "暂无记录"}</TableCell></TableRow>}
      {list.data?.map(row => <TableRow key={row.id}>
        <TableCell>{row.name}</TableCell><TableCell>{info(row)}</TableCell>
        <TableCell>{config ? (row.enabled ? "已启用" : "已停用") : states[row.status || ""] || "—"}</TableCell>
        <TableCell>{localTime(row.updatedAt)}</TableCell>
        {writable && <TableCell>
          {config && <Button size="sm" variant="outline" onClick={() => setEditor({ kind, row })}>编辑</Button>}
          {!config && row.status === "firing" && <Button size="sm" disabled={mark.isPending} onClick={() => mark.mutate({ row, status: "acknowledged" })}>确认告警</Button>}
        </TableCell>}
      </TableRow>)}
    </TableBody></Table></div>
    {kind === "actions" && <DeliveryTable rows={deliveries.data || []} methods={methods.data || []} writable={writable} saving={mark.isPending}
      onRead={row => mark.mutate({ row, status: "read" })}/>}
    {editor && <RecordEditor editor={editor} tasks={tasks.data || []} policies={policies.data || []} methods={methods.data || []} close={() => setEditor(null)} />}
  </div>;
}
