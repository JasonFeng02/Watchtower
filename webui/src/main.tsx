import { StrictMode, useEffect, useMemo } from "react";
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
  useEffect(() => () => queryClient.clear(), [queryClient]);
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeInitializer>
        <RouterProvider router={router} />
        <Toaster />
      </ThemeInitializer>
    </QueryClientProvider>
  );
}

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
