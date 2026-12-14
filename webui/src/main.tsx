import { StrictMode, useEffect, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/lib/i18n";
import "@/index.css";
import { useAuthStore, useThemeStore } from "@/stores";
import { Toaster } from "sonner";
import { router } from "./router";

function Application() {
  const { token, user } = useAuthStore();
  const queryClient = useMemo(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 10_000, retry: 1 } },
  }), [token, user?.id, user?.roleType, user?.tenantId]);
  // StrictMode replays effects on mount. Clearing the active client then cancels
  // the route guard's /auth/me request on direct visits to protected pages.
  const previousClient = useRef(queryClient);
  useEffect(() => {
    if (previousClient.current === queryClient) return;
    previousClient.current.clear();
    previousClient.current = queryClient;
  }, [queryClient]);
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeInitializer>
        <RouterProvider router={router} context={{queryClient}} />
        <Toaster />
      </ThemeInitializer>
    </QueryClientProvider>
  );
}

window.addEventListener("vite:preloadError", event => {
  // A tab open through a deployment can still reference the previous assets.
  const key = "watchtower:last-chunk-reload";
  const last = Number(sessionStorage.getItem(key));
  if (Date.now() - last > 60_000) {
    sessionStorage.setItem(key, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  }
});

window.addEventListener("storage", (event) => {
  if (event.key === "wt-auth" || event.key === null) window.location.reload();
});

function ThemeInitializer({ children }: { children: React.ReactNode }) {
  const { theme } = useThemeStore();
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);
  return <>{children}</>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Application />
  </StrictMode>,
);
