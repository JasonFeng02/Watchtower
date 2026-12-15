import { defineConfig, loadEnv, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";
import { Agent } from "node:https";
import { resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";

export default defineConfig(({ command, mode }) => {
  // Frontend configuration stays inside the independently published webui directory.
  const rootPath = fileURLToPath(new URL(".", import.meta.url));
  const env = loadEnv(mode, rootPath, "");
  const target = env.VITE_API_URL || "http://localhost:3000";
  const backend: ProxyOptions = { target, changeOrigin: true };
  if (command === "serve" && target.startsWith("https://") && env.DEV_PROXY_CA_FILE) {
    // Trust the installation CA or a pinned server certificate only for this proxy.
    backend.agent = new Agent({
      ca: readFileSync(resolve(rootPath, env.DEV_PROXY_CA_FILE)),
      allowPartialTrustChain: true,
    });
  }

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    server: {
      proxy: {
        // Keep the /api-tokens page on the SPA, as in nginx.conf.
        "/api/": { ...backend },
        "^/mcp(?:\\?|$)": { ...backend },
      },
    },
    build: {
      outDir: "dist",
    },
  };
});
