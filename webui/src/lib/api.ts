import {
  getStoredRoleType,
  isReadOnlyUser,
} from "@/lib/permission";

const API_BASE = (import.meta as any).env.VITE_API_BASE || "/api/v1";

interface FetchOptions extends RequestInit {
  params?: Record<string, string | number>;
  anonymous?: boolean;
}

function getToken(): string | null {
  return localStorage.getItem("wt_token");
}

export async function apiResponse(
  path: string,
  options: FetchOptions = {},
): Promise<Response> {
  const { params, anonymous = false, ...init } = options;
  const publicRequest = anonymous || path === "/auth/login";
  const method = String(init.method || "GET").toUpperCase();
  const allowReadOnlyWrite =
    (method === "PUT" && path === "/users/me/password") ||
    (method === "POST" && path === "/auth/logout");
  const roleType = getStoredRoleType();

  if (
    !publicRequest &&
    isReadOnlyUser(roleType) &&
    !allowReadOnlyWrite &&
    method !== "GET" &&
    method !== "HEAD" &&
    method !== "OPTIONS"
  ) {
    throw new Error("当前账号为只读权限，禁止执行修改操作");
  }

  let url = `${API_BASE}${path}`;

  if (params) {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => sp.set(k, String(v)));
    url += `?${sp.toString()}`;
  }

  const headers: Record<string, string> = {
    ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
    ...(init.headers as Record<string, string>),
  };

  const token = getToken();
  if (token && !publicRequest) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...init, headers });

  if (!publicRequest && getToken() !== token) {
    throw new Error("登录身份已变更");
  }
  if (res.status === 401 && !publicRequest) {
    localStorage.removeItem("wt_token");
    localStorage.removeItem("wt-auth");
    window.location.href = "/";
    throw new Error("Unauthorized");
  }

  return res;
}

export async function api<T = any>(path: string, options: FetchOptions = {}): Promise<T> {
  const res = await apiResponse(path, options);
  const text = await res.text();
  let json: any = {};
  if (text.trim()) {
    try {
      json = JSON.parse(text);
    } catch {
      if (!res.ok) {
        throw new Error(text.trim() || `HTTP ${res.status}`);
      }
      throw new Error("Invalid JSON response");
    }
  }
  if (!res.ok || (json.code && json.code >= 400)) {
    throw new Error(json.message || json.data?.message || "Request failed");
  }
  // Auto-unwrap API envelope: { code, message, data } → data
  return json.data !== undefined ? json.data : json;
}

// Convenience methods
export const apiGet = <T = any>(
  path: string,
  params?: Record<string, string | number>,
) => api<T>(path, { method: "GET", params });

export const apiPost = <T = any>(path: string, body?: any) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body) });

// A form instance retains the key when the same submission is retried.
export function createIdempotentSubmit() {
  let lastPath: string;
  let lastBody: string;
  let key: string;
  return (path: string, payload: unknown) => {
    const body = JSON.stringify(payload);
    if (path !== lastPath || body !== lastBody) {
      lastPath = path;
      lastBody = body;
      key = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
    }
    return api(path, { method: "POST", body, headers: { "Idempotency-Key": key } });
  };
}

export const apiPut = <T = any>(path: string, body?: any) =>
  api<T>(path, { method: "PUT", body: JSON.stringify(body) });

export const apiDelete = <T = any>(path: string, body?: any) =>
  api<T>(path, {
    method: "DELETE",
    body: body ? JSON.stringify(body) : undefined,
  });
