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

export function ProbeChoices({ probes, selected, onChange, limit, label = "Probes" }: {
  probes: TenantProbe[];
  selected: number[];
  onChange: (ids: number[]) => void;
  limit?: number;
  label?: string;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">
        {label}{limit !== undefined && <span className="ml-2 font-normal text-muted-foreground">Selected: {selected.length} / {limit}</span>}
      </legend>
      {!probes.length && <p className="text-sm text-muted-foreground">No probes available</p>}
      <div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
        {probes.map(probe => (
          <label key={probe.id} className="flex items-start gap-3 rounded-md border p-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary"
              disabled={!selected.includes(probe.id) && (probe.available === false || probe.licenseRunnable === false || (limit !== undefined && selected.length >= limit))}
              checked={selected.includes(probe.id)} onChange={event => {
                onChange(event.target.checked ? [...selected, probe.id] : selected.filter(id => id !== probe.id));
              }} />
            <span>
              <span className="block font-medium">{probe.name || ("Probe #" + probe.id)}</span>
              <span className="text-xs text-muted-foreground">
                {[probe.region, probe.available === false && "Upgrade the probe or review the license", probe.licenseInvalid && (probe.licenseInvalidReason || "Instance license limit exceeded"), typeof probe.online === "boolean" && (probe.online ? "Online" : "Offline")].filter(Boolean).join(" · ")}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
