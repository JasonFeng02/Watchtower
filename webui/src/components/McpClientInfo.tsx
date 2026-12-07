import { Copy, Plug } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { copyText } from "@/lib/clipboard";

function CopyableCode({ value, label }: { value: string; label: string }) {
  const { t } = useTranslation();
  async function copy() {
    try {
      await copyText(value);
      toast.success(t("mcpClient.copied"));
    } catch {
      toast.error(t("mcpClient.copyFailed"));
    }
  }
  return (
    <div className="flex items-start gap-2 rounded-md border bg-muted/40 p-2">
      <pre className="min-w-0 flex-1 whitespace-pre-wrap break-all px-1 py-1.5 font-mono text-xs leading-relaxed"><code>{value}</code></pre>
      <Button type="button" variant="ghost" size="icon-sm" onClick={copy} aria-label={label} title={label}>
        <Copy aria-hidden="true" />
      </Button>
    </div>
  );
}

export function McpClientInfo() {
  const { t } = useTranslation();
  const apiURL = new URL(import.meta.env.VITE_API_BASE || "/api/v1", window.location.origin);
  const endpointURL = new URL("/mcp", apiURL.origin);
  const apiSuffix = /\/api\/v1\/?$/;
  if (apiSuffix.test(apiURL.pathname)) endpointURL.pathname = apiURL.pathname.replace(apiSuffix, "/mcp");
  const endpoint = endpointURL.href;
  const authorization = "Bearer <API_TOKEN>";
  const config = JSON.stringify({
    mcpServers: {
      watchtower: {
        type: "http",
        url: endpoint,
        headers: { Authorization: authorization },
      },
    },
  }, null, 2);

  return (
    <section aria-labelledby="mcp-client-heading" className="min-w-0">
      <Card className="space-y-5 p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <Plug className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <h2 id="mcp-client-heading" className="text-lg font-semibold">{t("mcpClient.title")}</h2>
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">{t("mcpClient.serverUrl")}</h3>
          <CopyableCode value={endpoint} label={t("mcpClient.copyUrl")} />
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{t("mcpClient.transport")}</dt>
            <dd className="mt-1">Streamable HTTP</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("mcpClient.authHeader")}</dt>
            <dd className="mt-1 break-all font-mono text-xs">{`Authorization: ${authorization}`}</dd>
          </div>
        </dl>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">{t("mcpClient.configExample")}</h3>
          <p className="text-sm text-muted-foreground">{t("mcpClient.configHelp")}</p>
          <CopyableCode value={config} label={t("mcpClient.copyConfig")} />
        </div>
      </Card>
    </section>
  );
}
