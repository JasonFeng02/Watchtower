import { useState, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { isReadOnlyUser } from "@/lib/permission";
import { getTaskTypeLabel } from "@/lib/taskType";
import type { TenantLimits } from "@/lib/tenantQuota";
import { useAuthStore } from "@/stores";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TenantProbe } from "./ProbeChoices";

const base = "/tenant";
const selectClass = "h-9 rounded-md border bg-background px-2";
const when = (value?: string) => value ? new Date(value).toLocaleString() : "—";

function SettingsTable({ headers, rows }: { headers: string[]; rows: {key: string | number; cells: ReactNode[]}[] }) {
  return <div className="overflow-x-auto rounded-lg border"><Table>
    <TableHeader><TableRow>{headers.map(h => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{rows.map(r => <TableRow key={r.key}>{r.cells.map((cell, i) => <TableCell key={headers[i]}>{cell}</TableCell>)}</TableRow>)}
      {!rows.length && <TableRow><TableCell colSpan={headers.length} className="py-6 text-center">暂无记录</TableCell></TableRow>}</TableBody>
  </Table></div>;
}

function Feedback({ error, loading }: { error?: Error | null; loading?: boolean }) {
  if (error) return <p role="alert" className="text-destructive">{error.message}</p>;
  return loading ? <p>正在读取…</p> : null;
}

function Members({ writable }: { writable: boolean }) {
  const user = useAuthStore(s => s.user);
  const qc = useQueryClient();
  const key = [base, "members"];
  const list = useQuery({ queryKey: key, queryFn: () => apiGet<{id:number;username:string;roleType:string;lastLoginAt?:string}[]>(base + "/members") });
  const [name,setName] = useState("");
  const [password,setPassword] = useState("");
  const [role,setRole] = useState("Auditor");
  const save = useMutation({
    mutationFn: ({id,roleType}:{id?:number;roleType:string}) => id
      ? apiPut(base + "/members/" + id + "/role", {roleType})
      : apiPost(base + "/members", {username:name.trim(),password,roleType}),
    onSuccess: (_, input) => {
      if (!input.id) {setName(""); setPassword("");}
      qc.invalidateQueries({queryKey:key});
    },
  });
  return <>
    {writable && <form className="flex flex-wrap items-end gap-3" onSubmit={e => {e.preventDefault(); save.mutate({roleType:role});}}>
      <label>用户名<Input autoComplete="off" required maxLength={128} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>初始密码<Input type="password" autoComplete="new-password" required minLength={6} maxLength={72} value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <label className="grid">角色<select className={selectClass} value={role} onChange={e=>setRole(e.target.value)}><option value="Auditor">只读成员</option><option value="User">租户管理员</option></select></label>
      <Button disabled={save.isPending}>添加成员</Button>
    </form>}
    <Feedback error={list.error || save.error} loading={list.isPending}/>
    {list.data && <SettingsTable headers={["成员","角色","最近登录"]} rows={list.data.map(m=>({key:m.id,cells:[m.username,
      writable && m.id!==user?.id ? <select aria-label={m.username+" 的角色"} className={selectClass} disabled={save.isPending} value={m.roleType} onChange={e=>save.mutate({id:m.id,roleType:e.target.value})}><option value="User">租户管理员</option><option value="Auditor">只读成员</option></select> : m.roleType==="User"?"租户管理员":"只读成员", when(m.lastLoginAt)]}))}/>}
  </>;
}

function Profile() {
  const profile = useQuery({queryKey:[base,"profile"],queryFn:()=>apiGet<{name:string;limits:TenantLimits;usedTasks:number;assignedProbes:number}>(base+"/profile")});
  const probes = useQuery({queryKey:[base,"probes"],queryFn:()=>apiGet<TenantProbe[]>(base+"/probes")});
  const p=profile.data;
  return <><Feedback error={profile.error || probes.error} loading={profile.isPending || probes.isPending}/>
    {p && <><h3 className="font-semibold">{p.name}</h3>
      <dl className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4">
        {[["任务占用",p.usedTasks+" / "+p.limits.maxTasks],["已分配探针",p.assignedProbes+" / "+p.limits.maxProbes],["单任务探针上限",p.limits.maxBoundProbesPerTask],["最短定时间隔",p.limits.minTaskIntervalSeconds+" 秒"]].map(([k,v])=><div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
      </dl></>}
    {probes.data && <SettingsTable headers={["授权探针","区域","连接状态","任务下发"]} rows={probes.data.map(p=>({key:p.id,cells:[p.name,p.region||"—",p.online?"在线":"离线",p.available?"可用":"不可用"]}))}/>}
  </>;
}

function TargetPolicy() {
  const [ip,setIP]=useState("");
  const [lookup,setLookup]=useState("");
  const q=useQuery({queryKey:[base,"target-policy",lookup],queryFn:()=>apiGet<{privateCidrs:string[]|null;allowed?:boolean}>(base+"/target-policy",lookup?{ip:lookup}:undefined)});
  return <><p>内网目标须落在本租户获批的网段内，并通过平台的地址访问策略。</p>
    <Feedback error={q.error} loading={q.isPending}/>
    {q.data && <div className="rounded-lg border p-4"><h3 className="font-semibold">获批的私有网段</h3><p>{q.data.privateCidrs?.join("、") || "未分配私有网段"}</p></div>}
    <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();setLookup(ip.trim());}}>
      <label>检查目标 IP<Input required value={ip} onChange={e=>setIP(e.target.value)} placeholder="IPv4 或 IPv6"/></label><Button>检查访问权限</Button>
    </form>
    {lookup && q.data && <p aria-live="polite">{lookup} · {q.data.allowed?"允许作为任务目标":"已被访问策略拒绝"}</p>}
  </>;
}

interface Token {id:number;name:string;prefix:string;active:boolean;expiresAt?:string;lastUsedAt?:string;revokedAt?:string}
function Tokens({writable}:{writable:boolean}){
  const qc=useQueryClient();
  const key=[base,"api-tokens"];
  const q=useQuery({queryKey:key,queryFn:()=>apiGet<Token[]>(base+"/api-tokens")});
  const [name,setName]=useState(""),[expires,setExpires]=useState(""),[secret,setSecret]=useState("");
  const create=useMutation({mutationFn:()=>apiPost<{token:string}>(base+"/api-tokens",{name,expiresAt:expires?new Date(expires).toISOString():null}),onSuccess:r=>{setSecret(r.token);setName("");setExpires("");qc.invalidateQueries({queryKey:key});}});
  const revoke=useMutation({mutationFn:(id:number)=>apiPost(base+"/api-tokens/"+id+"/revoke"),onSuccess:()=>{setSecret("");qc.invalidateQueries({queryKey:key});}});
  return <>{writable && <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();create.mutate();}}>
    <label>Token 名称<Input required maxLength={128} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>到期时间（可选）<Input type="datetime-local" value={expires} onChange={e=>setExpires(e.target.value)}/></label><Button disabled={create.isPending}>签发 Token</Button>
  </form>}
  {secret && <div className="grid gap-2 rounded-lg border p-4"><label>请立即复制并保存，仅展示一次<Input readOnly value={secret} onFocus={e=>e.target.select()}/></label><Button variant="outline" onClick={()=>setSecret("")}>已保存</Button></div>}
  <Feedback error={q.error||create.error||revoke.error} loading={q.isPending}/>
  {q.data && <SettingsTable headers={["名称","前缀","状态","到期时间","最近使用","操作"]} rows={q.data.map(r=>({key:r.id,cells:[r.name,r.prefix,r.active?"有效":r.revokedAt?"已吊销":"已失效",when(r.expiresAt),when(r.lastUsedAt),
    writable && r.active?<Button size="sm" variant="outline" disabled={revoke.isPending} onClick={()=>{if(window.confirm("吊销后，使用此 Token 的客户端将无法访问。确认吊销？")) revoke.mutate(r.id);}}>吊销</Button>:"—"]}))}/>}</>;
}

interface WindowRule {measurement:string;systemDays:number;configuredDays:number;days:number}
function WindowEditor({rule}:{rule:WindowRule}){
  const qc=useQueryClient();
  const [days,setDays]=useState(String(rule.configuredDays));
  const save=useMutation({mutationFn:()=>apiPut(base+"/retention/"+rule.measurement,{days:Number(days)}),onSuccess:()=>qc.invalidateQueries({queryKey:[base]})});
  return <form className="flex flex-wrap items-center gap-2" onSubmit={e=>{e.preventDefault();save.mutate();}}>
    <Input className="w-24" aria-label={rule.measurement+" 查询天数"} required type="number" min={0} max={rule.systemDays} value={days} onChange={e=>setDays(e.target.value)}/>
    <Button variant="outline" size="sm" disabled={save.isPending||Number(days)===rule.configuredDays}>保存</Button><Feedback error={save.error}/>
  </form>;
}

function Retention({writable}:{writable:boolean}){
  const q=useQuery({queryKey:[base,"retention"],queryFn:()=>apiGet<WindowRule[]>(base+"/retention")});
  return <><p>原始日志按协议限制可查天数。填写 0 继承系统保留策略。此设置仅作用于本租户的日志中心。</p>
    <Feedback error={q.error} loading={q.isPending}/>
    {q.data && <SettingsTable headers={["协议","系统保留天数","本租户可查天数",...(writable?["设置天数"]:[])]}
      rows={q.data.map(r=>({key:r.measurement,cells:[getTaskTypeLabel(r.measurement),r.systemDays,r.days,...(writable?[<WindowEditor key={r.configuredDays} rule={r}/>]:[])]}))}/>}</>;
}

function Audit(){
  const [search,setSearch]=useState(""),[filter,setFilter]=useState(""),[page,setPage]=useState(1);
  const q=useQuery({queryKey:[base,"operation-logs",filter,page],queryFn:()=>apiGet<{total:number;items:{id:number;time:string;actor:string;method:string;path:string;status:number}[]}>(base+"/operation-logs",{q:filter,page,pageSize:25})});
  return <><form className="flex gap-2" onSubmit={e=>{e.preventDefault();setPage(1);setFilter(search.trim());}}>
    <Input aria-label="搜索操作记录" placeholder="成员、方法或资源路径" value={search} onChange={e=>setSearch(e.target.value)}/><Button>查询</Button></form>
    <Feedback error={q.error} loading={q.isPending}/>
    {q.data && <><SettingsTable headers={["时间","成员","方法","资源路径","结果"]} rows={q.data.items.map(r=>({key:r.id,cells:[when(r.time),r.actor,r.method,r.path,r.status]}))}/>
      <div className="flex items-center gap-3"><Button variant="outline" disabled={page===1} onClick={()=>setPage(page-1)}>上一页</Button>第 {page} 页 · 共 {q.data.total} 条<Button variant="outline" disabled={page*25>=q.data.total} onClick={()=>setPage(page+1)}>下一页</Button></div></>}
  </>;
}

const titles:Record<string,string>={user:"租户成员",tenants:"我的租户与额度","security-policies":"目标访问权限","api-tokens":"我的 API Token",retention:"日志保留策略","operation-logs":"租户操作日志"};
export function TenantSettingsPage({feature}:{feature:string}){
  const writable=!isReadOnlyUser(useAuthStore(s=>s.user?.roleType));
  return <div className="page-shell"><div className="page-header"><h2 className="page-title">{titles[feature]}</h2></div>
    {feature==="user" && <Members writable={writable}/>}
    {feature==="tenants" && <Profile/>}
    {feature==="security-policies" && <TargetPolicy/>}
    {feature==="api-tokens" && <Tokens writable={writable}/>}
    {feature==="retention" && <Retention writable={writable}/>}
    {feature==="operation-logs" && <Audit/>}
  </div>;
}
