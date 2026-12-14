export interface TenantProbe {
  id: number;
  name: string;
  region?: string;
  online?: boolean;
  available?: boolean;
  executable?: boolean;
  capabilities?: string[];
  licenseInvalid?: boolean;
  licenseRunnable?: boolean;
  licenseInvalidReason?: string;
}

export function ProbeChoices({ probes, selected, onChange, limit, label = "执行探针" }: {
  probes: TenantProbe[];
  selected: number[];
  onChange: (ids: number[]) => void;
  limit?: number;
  label?: string;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">
        {label}{limit !== undefined && <span className="ml-2 font-normal text-muted-foreground">已选 {selected.length} / {limit}</span>}
      </legend>
      {!probes.length && <p className="text-sm text-muted-foreground">暂无可选探针</p>}
      <div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
        {probes.map(probe => (
          <label key={probe.id} className="flex items-start gap-3 rounded-md border p-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary"
              disabled={!selected.includes(probe.id) && (probe.available === false || probe.licenseRunnable === false || (limit !== undefined && selected.length >= limit))}
              checked={selected.includes(probe.id)} onChange={event => {
                onChange(event.target.checked ? [...selected, probe.id] : selected.filter(id => id !== probe.id));
              }} />
            <span>
              <span className="block font-medium">{probe.name || ("探针 #" + probe.id)}</span>
              <span className="text-xs text-muted-foreground">
                {[probe.region, probe.available === false && "需升级探针或调整授权", probe.licenseInvalid && (probe.licenseInvalidReason || "超出实例授权"), typeof probe.online === "boolean" && (probe.online ? "在线" : "离线")].filter(Boolean).join(" · ")}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
