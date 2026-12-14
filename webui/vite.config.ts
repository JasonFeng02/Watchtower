import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig(({ mode }) => {
  // Frontend configuration stays inside the independently published webui directory.
  const rootPath = fileURLToPath(new URL(".", import.meta.url));
  const env = loadEnv(mode, rootPath, "");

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
        "/api/": {
          target: env.VITE_API_URL || "http://localhost:3000",
          changeOrigin: true,
        },
        "^/mcp(?:\\?|$)": {
          target: env.VITE_API_URL || "http://localhost:3000",
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: "dist",
    },
  };
});
