import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function TenantIdentifierField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor="tenant-identifier">租户标识符</Label>
      <Input id="tenant-identifier" required maxLength={63} pattern="[a-z]{1,63}"
        title="请输入 1 至 63 个小写英文字母" autoCapitalize="none" spellCheck={false}
        value={value} onChange={event => onChange(event.target.value)} aria-describedby="tenant-identifier-help" />
      <p id="tenant-identifier-help" className="text-xs text-muted-foreground">
        使用 1 至 63 个小写英文字母。修改后，此租户所有公开状态页的地址也会变更。
      </p>
    </div>
  );
}
