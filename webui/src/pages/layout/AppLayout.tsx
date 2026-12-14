import { Outlet } from "@tanstack/react-router";
import { AppSidebar } from "@/components/layout/Sidebar";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { useAuthStore } from "@/stores";

export function AppLayout() {
  // Don't refetch protected queries with the anonymous client during logout.
  const token = useAuthStore((state) => state.token);
  if (!token) return null;

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <main className="flex min-w-0 flex-1 flex-col gap-6 p-6">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
