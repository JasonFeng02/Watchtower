import { apiPost } from "@/lib/api";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface User {
  id: number;
  username: string;
  roleType: string;
  tenantId?: number;
}

interface AuthState {
  token: string | null;
  user: User | null;
  setAuth: (token: string, user: User) => void;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      setAuth: (token, user) => {
        localStorage.setItem("wt_token", token);
        set({ token, user });
      },
      logout: async () => {
        const token = localStorage.getItem("wt_token");
        try {
          if (token) await apiPost("/auth/logout");
        } finally {
          if (localStorage.getItem("wt_token") === token) {
            localStorage.removeItem("wt_token");
            set({ token: null, user: null });
            localStorage.removeItem("wt-auth");
          }
        }
      },
    }),
    { name: "wt-auth" },
  ),
);

// Theme store
type Theme = "light" | "dark";

interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      theme: "light",
      setTheme: (theme) => {
        document.documentElement.classList.toggle("dark", theme === "dark");
        set({ theme });
      },
      toggleTheme: () => {
        const next = get().theme === "light" ? "dark" : "light";
        document.documentElement.classList.toggle("dark", next === "dark");
        set({ theme: next });
      },
    }),
    { name: "wt-theme" },
  ),
);
