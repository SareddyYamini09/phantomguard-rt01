import type {
  AppSettings,
  AuthSession,
  DatasetStatusResponse,
  EvaluationResponse,
  ManagedUser,
  OverviewResponse,
  QueueResponse,
  RoleType,
  SkuInvestigationResponse,
  StoreInfo,
  UserInvitation,
  ValidationReport,
} from "@/types/api";

const RAW_API_ORIGIN =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, "") ?? "";
const API_BASE = `${RAW_API_ORIGIN}/api`;

let authToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setApiAuthToken(token: string | null) {
  authToken = token;
}

export function setOnUnauthorized(cb: (() => void) | null) {
  onUnauthorizedCallback = cb;
}

async function request<T>(url: string, init?: RequestInit, skipAuth = false): Promise<T> {
  const headers = new Headers(init?.headers || {});
  if (!skipAuth && authToken) {
    headers.set("Authorization", `Bearer ${authToken}`);
  }

  const res = await fetch(`${API_BASE}${url}`, { ...init, headers });
  if (res.status === 401 && !skipAuth && onUnauthorizedCallback) {
    onUnauthorizedCallback();
  }

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") {
        errMsg = data.detail;
      } else if (Array.isArray(data?.detail) && data.detail.length > 0) {
        errMsg = data.detail
          .map((d: { loc?: unknown[]; msg?: string }) =>
            d?.loc ? `${d.loc[d.loc.length - 1]}: ${d.msg ?? "invalid"}` : d?.msg ?? "Validation error"
          )
          .join("; ");
      } else if (data?.detail?.message) {
        errMsg = data.detail.message;
      }
    } catch {
      if (res.status === 405 || (res.status === 404 && !RAW_API_ORIGIN && window.location.hostname.endsWith("github.io"))) {
        errMsg =
          "Backend API unavailable: GitHub Pages hosts only the static React frontend. Host the FastAPI backend separately and configure VITE_API_BASE_URL.";
      } else if (res.status >= 500) {
        errMsg =
          "Backend server error or unreachable (port 8001). Make sure the FastAPI backend is running.";
      }
    }
    throw new Error(errMsg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  login: (email: string, password: string, rememberMe: boolean) =>
    request<AuthSession>(
      "/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, remember_me: rememberMe }),
      },
      true
    ),

  registerViaInvite: (email: string, inviteCode: string, password: string, displayName?: string) =>
    request<AuthSession>(
      "/auth/register-invite",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          invite_code: inviteCode,
          password,
          display_name: displayName || undefined,
        }),
      },
      true
    ),

  getMe: () => request<Omit<AuthSession, "authenticated" | "token" | "expires_at">>("/auth/me"),

  logout: () => request<{ status: string }>("/auth/logout", { method: "POST" }),

  // Admin User Management
  listUsers: () => request<{ users: ManagedUser[] }>("/users"),

  createUser: (payload: {
    email: string;
    display_name: string;
    password: string;
    role: RoleType;
    assigned_stores: string[];
  }) =>
    request<{ user: ManagedUser }>("/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  updateUser: (
    userId: number,
    payload: {
      role?: RoleType;
      assigned_stores?: string[];
      is_active?: boolean;
      display_name?: string;
    }
  ) =>
    request<{ user: ManagedUser }>(`/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  listInvitations: () => request<{ invitations: UserInvitation[] }>("/users/invitations"),

  issueInvitation: (payload: {
    email: string;
    display_name: string;
    role: RoleType;
    assigned_stores: string[];
  }) =>
    request<{ invitation: UserInvitation }>("/users/invitations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  getStores: () => request<{ stores: StoreInfo[] }>("/stores"),

  getDates: () => request<{ dates: string[] }>("/dates"),

  getOverview: (storeId: string, date: string) => {
    const params = new URLSearchParams();
    if (storeId) params.set("store_id", storeId);
    if (date) params.set("date", date);
    return request<OverviewResponse>(`/overview?${params.toString()}`);
  },

  getQueue: (storeId: string, date: string, search = "", priority = "ALL") => {
    const params = new URLSearchParams();
    if (storeId) params.set("store_id", storeId);
    if (date) params.set("date", date);
    if (search) params.set("search", search);
    if (priority) params.set("priority", priority);
    return request<QueueResponse>(`/queue?${params.toString()}`);
  },

  downloadQueueCsv: async (storeId: string, date: string) => {
    const params = new URLSearchParams();
    if (storeId) params.set("store_id", storeId);
    if (date) params.set("date", date);
    const headers = new Headers();
    if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
    const res = await fetch(`${API_BASE}/queue/export?${params.toString()}`, { headers });
    if (!res.ok) {
      throw new Error(`Export failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `phantomguard_priority_queue_${storeId || "store"}_${date || "latest"}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  getSkuInvestigation: (storeId: string, skuId: string, date: string, lookbackDays = 45) => {
    const params = new URLSearchParams({ lookback_days: String(lookbackDays) });
    if (date) params.set("date", date);
    return request<SkuInvestigationResponse>(
      `/sku/${encodeURIComponent(storeId)}/${encodeURIComponent(skuId)}?${params.toString()}`
    );
  },

  getDatasetStatus: () => request<DatasetStatusResponse>("/datasets/status"),

  loadSampleDataset: () =>
    request<{ status: string; dataset_status: DatasetStatusResponse }>("/datasets/load-sample", {
      method: "POST",
    }),

  uploadCsv: async (
    datasetType: string,
    file: File
  ): Promise<{ accepted: boolean; auto_processed?: boolean; is_sample_data: boolean; report: ValidationReport }> => {
    const formData = new FormData();
    formData.append("file", file);
    const headers = new Headers();
    if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
    const res = await fetch(`${API_BASE}/datasets/upload/${datasetType}`, {
      method: "POST",
      headers,
      body: formData,
    });
    const data = await res.json();
    if (res.status === 422 && data?.detail?.report) {
      return {
        accepted: false,
        is_sample_data: false,
        report: data.detail.report as ValidationReport,
      };
    }
    if (!res.ok) {
      throw new Error(typeof data?.detail === "string" ? data.detail : `Upload failed (${res.status})`);
    }
    return data;
  },

  processPipeline: (payload?: Partial<AppSettings>) =>
    request<{ status: string; method: string; rows_analyzed: number; ranked_rows: number }>("/process", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: payload?.detection_method ?? "statistical_demand",
        min_streak_days: payload?.min_streak_days ?? 3,
        promo_lift: payload?.promo_lift ?? 1.65,
        slow_mover_penalty: payload?.slow_mover_penalty ?? 0.35,
      }),
    }),

  getEvaluation: () => request<EvaluationResponse>("/evaluation"),

  runEvaluation: (minStreakDays = 3) =>
    request<EvaluationResponse>("/evaluation/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ min_streak_days: minStreakDays, train_fraction: 0.65 }),
    }),

  getSettings: () => request<AppSettings>("/settings"),

  updateSettings: (updates: Partial<AppSettings>) =>
    request<AppSettings>("/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    }),
};
