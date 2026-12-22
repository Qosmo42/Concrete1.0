import type { AgentEvent, ModelInfo, Settings, TrainingStatus } from "./types";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(await errorMessage(res));
  return res.json() as Promise<T>;
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body.detail === "string") return body.detail;
    if (Array.isArray(body.detail)) return body.detail.map((d: { msg: string }) => d.msg).join("; ");
    return JSON.stringify(body);
  } catch {
    return `${res.status} ${res.statusText}`;
  }
}

export const getModelInfo = () => request<ModelInfo>("/model-info");
export const getTrainingStatus = () => request<TrainingStatus>("/training-status");
export const stopTraining = () => request<{ stopping: boolean }>("/train/stop", { method: "POST" });
export const startTraining = (body: Record<string, unknown>) =>
  request<TrainingStatus>("/train", { method: "POST", body: JSON.stringify(body) });

/** POST /chat/stream and call onEvent for every NDJSON line as it arrives. */
export async function streamChat(
  messages: { role: "user" | "assistant"; content: string }[],
  settings: Settings,
  onEvent: (e: AgentEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${API_URL}/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      messages,
      temperature: settings.temperature,
      top_k: settings.top_k,
      max_new_tokens: settings.max_new_tokens,
      use_tools: settings.use_tools,
    }),
  });
  if (!res.ok || !res.body) throw new Error(await errorMessage(res));

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) onEvent(JSON.parse(line) as AgentEvent);
    }
  }
}
