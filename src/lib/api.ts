import type {
  AgentRunRequest,
  AgentStreamEvent,
  LiveSessionCreateRequest,
  LiveSessionCreateResponse,
  OrgoComputer,
  OrgoRegion,
  OrgoVncCredentials,
  OrgoWorkspace,
  PublicConfigResponse,
  UpdateConfigRequest,
} from "../../shared/types";

const API_TOKEN_HEADER = "X-OpenSky-Token";

let cachedAuthToken: string | null = null;
let authPromise: Promise<string> | null = null;

async function getApiAuthToken(): Promise<string> {
  if (cachedAuthToken) return cachedAuthToken;
  if (!authPromise) {
    authPromise = (async () => {
      const bridge = typeof window !== "undefined" ? window.openSkyDesktop : undefined;
      if (!bridge?.getApiAuth) {
        throw new ApiClientError(
          "Open Sky must run inside the Electron desktop shell to authenticate with the local API.",
          401,
          "missing_desktop_bridge",
        );
      }
      const auth = await bridge.getApiAuth();
      if (!auth?.token) {
        throw new ApiClientError("Failed to obtain local API session token.", 401, "missing_token");
      }
      cachedAuthToken = auth.token;
      return auth.token;
    })();
  }
  try {
    return await authPromise;
  } catch (err) {
    authPromise = null;
    throw err;
  }
}

export function clearCachedApiAuthToken(): void {
  cachedAuthToken = null;
  authPromise = null;
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  modelUnavailable?: boolean;
  retryAfter?: number;

  constructor(
    message: string,
    status: number,
    code = "api_error",
    extra?: { modelUnavailable?: boolean; retryAfter?: number },
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.modelUnavailable = extra?.modelUnavailable;
    this.retryAfter = extra?.retryAfter;
  }
}

async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = await getApiAuthToken();
  const method = (init.method || "GET").toUpperCase();
  const isWrite = ["POST", "PUT", "PATCH", "DELETE"].includes(method);

  const headers = new Headers(init.headers);
  headers.set(API_TOKEN_HEADER, token);
  if (isWrite || init.body) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(url, {
    ...init,
    method,
    headers,
    // Always send a JSON object body on writes to satisfy strict Content-Type enforcement
    body: init.body ?? (isWrite ? "{}" : undefined),
  });

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    // non-json response
  }

  if (!res.ok) {
    if (res.status === 401) {
      clearCachedApiAuthToken();
    }
    throw new ApiClientError(
      (typeof parsed.error === "string" && parsed.error) || text || `Request failed (${res.status})`,
      res.status,
      (typeof parsed.code === "string" && parsed.code) || "api_error",
      {
        modelUnavailable: Boolean(parsed.modelUnavailable),
        retryAfter: typeof parsed.retryAfter === "number" ? parsed.retryAfter : undefined,
      },
    );
  }

  return parsed as T;
}

export const api = {
  getConfig: () => apiJson<PublicConfigResponse>("/api/config"),

  updateConfig: (payload: UpdateConfigRequest) =>
    apiJson<PublicConfigResponse>("/api/config", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  testOrgo: (orgoApiKey?: string) =>
    apiJson<{ ok: boolean; workspaceCount: number; computerCount: number }>("/api/test/orgo", {
      method: "POST",
      body: JSON.stringify({ orgoApiKey }),
    }),

  testOpenAI: (openaiApiKey?: string) =>
    apiJson<{
      ok: boolean;
      hasGptLive12: boolean;
      hasGptLive11: boolean;
      liveModelsFound: string[];
    }>("/api/test/openai", {
      method: "POST",
      body: JSON.stringify({ openaiApiKey }),
    }),

  listWorkspaces: () => apiJson<{ workspaces: OrgoWorkspace[] }>("/api/orgo/workspaces"),

  createWorkspace: (name: string) =>
    apiJson<{ workspace: OrgoWorkspace }>("/api/orgo/workspaces", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),

  createComputer: (params: {
    workspace_id?: string;
    name?: string;
    os?: "linux";
    ram: number;
    cpu: number;
    disk_size_gb?: number;
    resolution?: string;
    region?: OrgoRegion;
  }) =>
    apiJson<{
      computer: OrgoComputer;
      vnc: OrgoVncCredentials | null;
      warning: string | null;
    }>("/api/orgo/computers", {
      method: "POST",
      body: JSON.stringify(params),
    }),

  getComputer: (id: string) =>
    apiJson<{ computer: OrgoComputer }>(`/api/orgo/computers/${encodeURIComponent(id)}`),

  getVncCredentials: (id: string) =>
    apiJson<OrgoVncCredentials>(`/api/orgo/computers/${encodeURIComponent(id)}/vnc`),

  computerAction: (id: string, action: "start" | "stop" | "restart" | "resume") =>
    apiJson<{ ok: boolean }>(`/api/orgo/computers/${encodeURIComponent(id)}/${action}`, {
      method: "POST",
      body: JSON.stringify({}),
    }),

  deleteComputer: (id: string) =>
    apiJson<{ success: boolean }>(`/api/orgo/computers/${encodeURIComponent(id)}`, {
      method: "DELETE",
      body: JSON.stringify({}),
    }),

  createLiveSession: (payload: LiveSessionCreateRequest) =>
    apiJson<LiveSessionCreateResponse>("/api/live/session", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  cancelAgent: (params: { computerId?: string; runId?: string; reason?: string }) =>
    apiJson<{ ok: boolean; cancelled: boolean }>("/api/agent/cancel", {
      method: "POST",
      body: JSON.stringify(params),
    }),

  async runAgentStream(
    payload: AgentRunRequest,
    onEvent: (event: AgentStreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const token = await getApiAuthToken();
    const res = await fetch("/api/agent/run", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        [API_TOKEN_HEADER]: token,
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok) {
      if (res.status === 401) clearCachedApiAuthToken();
      const text = await res.text().catch(() => "");
      let parsed: Record<string, unknown> = {};
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        // ignore
      }
      throw new ApiClientError(
        (typeof parsed.error === "string" && parsed.error) || `Agent request failed (${res.status})`,
        res.status,
        (typeof parsed.code === "string" && parsed.code) || "agent_error",
      );
    }

    if (!res.body) {
      throw new ApiClientError("Agent stream returned no body", 502, "empty_stream");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === "[DONE]") continue;
          try {
            const evt = JSON.parse(raw) as AgentStreamEvent;
            onEvent(evt);
          } catch {
            // ignore malformed line
          }
        }
      }
    } finally {
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
    }
  },
};
