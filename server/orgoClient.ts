import crypto from "node:crypto";
import type {
  AgentMessage,
  AgentStreamEvent,
  AgentUsage,
  OrgoAgentModel,
  OrgoComputer,
  OrgoVncCredentials,
  OrgoWorkspace,
} from "../shared/types.js";
import { sanitizeErrorMessage } from "./sanitize.js";

export const ORGO_API_BASE = "https://www.orgo.ai/api";
export const ORGO_CHAT_COMPLETIONS_URL = "https://www.orgo.ai/api/v1/chat/completions";
const DEFAULT_HTTP_TIMEOUT_MS = 30_000;
const MAX_ACCUMULATED_STREAM_CHARS = 512_000;

export class OrgoApiError extends Error {
  status: number;
  code: string;
  retryAfter?: number;

  constructor(message: string, status: number, code = "orgo_error", retryAfter?: number) {
    super(message);
    this.name = "OrgoApiError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export interface CreateComputerParams {
  workspace_id: string;
  name: string;
  os?: "linux" | "windows" | "macos" | "android" | "ios";
  ram?: number;
  cpu?: number;
  disk_size_gb?: number;
  resolution?: string;
  region?: string;
}

interface RawOrgoErrorBody {
  error?: string | { message?: string; code?: string; type?: string; retry_after?: number };
  message?: string;
  code?: string;
  retry_after?: number;
}

function parseOrgoError(
  status: number,
  bodyText: string,
  retryAfterHeader: string | null,
  knownSecrets: Array<string | undefined>,
): OrgoApiError {
  let parsed: RawOrgoErrorBody | null = null;
  try {
    parsed = JSON.parse(bodyText) as RawOrgoErrorBody;
  } catch {
    // plain text response
  }

  const headerRetry = retryAfterHeader ? Number(retryAfterHeader) : undefined;
  const retryAfter =
    (typeof parsed?.retry_after === "number" ? parsed.retry_after : undefined) ??
    (typeof parsed?.error === "object" && typeof parsed.error?.retry_after === "number"
      ? parsed.error.retry_after
      : undefined) ??
    (Number.isFinite(headerRetry) ? headerRetry : undefined);

  if (parsed?.error && typeof parsed.error === "object") {
    return new OrgoApiError(
      sanitizeErrorMessage(parsed.error.message || `Orgo API error (${status})`, knownSecrets),
      status,
      parsed.error.code || parsed.error.type || "orgo_error",
      retryAfter,
    );
  }

  const rawMsg =
    (typeof parsed?.error === "string" && parsed.error) ||
    parsed?.message ||
    bodyText.trim() ||
    `Orgo API error (${status})`;

  return new OrgoApiError(
    sanitizeErrorMessage(rawMsg, knownSecrets),
    status,
    parsed?.code || "orgo_error",
    retryAfter,
  );
}

async function orgoFetch<T>(
  apiKey: string,
  urlPath: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const url = urlPath.startsWith("http") ? urlPath : `${ORGO_API_BASE}${urlPath}`;
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${apiKey}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetchImpl(url, {
    ...init,
    headers,
    signal: init.signal ?? AbortSignal.timeout(DEFAULT_HTTP_TIMEOUT_MS),
  });

  const text = await res.text();
  if (!res.ok) {
    throw parseOrgoError(res.status, text, res.headers.get("Retry-After"), [apiKey]);
  }

  if (!text.trim()) {
    return {} as T;
  }
  return JSON.parse(text) as T;
}

export async function listWorkspaces(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OrgoWorkspace[]> {
  const data = await orgoFetch<{ workspaces?: OrgoWorkspace[] }>(
    apiKey,
    "/workspaces",
    { method: "GET" },
    fetchImpl,
  );
  return (data.workspaces || []).map((ws) => ({
    ...ws,
    desktops: ws.desktops || [],
  }));
}

export async function createWorkspace(
  apiKey: string,
  name: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OrgoWorkspace> {
  const ws = await orgoFetch<Omit<OrgoWorkspace, "desktops">>(
    apiKey,
    "/workspaces",
    {
      method: "POST",
      body: JSON.stringify({ name: name.trim() }),
    },
    fetchImpl,
  );
  return { ...ws, desktops: [] };
}

export async function createComputer(
  apiKey: string,
  params: CreateComputerParams,
  fetchImpl: typeof fetch = fetch,
): Promise<{ computer: OrgoComputer & { vnc_password?: string }; warning?: string }> {
  const payload: Record<string, unknown> = {
    workspace_id: params.workspace_id,
    name: params.name.trim(),
    os: params.os || "linux",
    ram: params.ram ?? 8,
    cpu: params.cpu ?? 2,
    resolution: params.resolution || "1280x720x24",
  };

  if (typeof params.disk_size_gb === "number" && params.disk_size_gb > 0) {
    payload.disk_size_gb = params.disk_size_gb;
  }
  if (params.region && params.region.trim()) {
    payload.region = params.region.trim();
  }

  try {
    const computer = await orgoFetch<OrgoComputer & { vnc_password?: string }>(
      apiKey,
      "/computers",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      fetchImpl,
    );
    return { computer };
  } catch (err) {
    if (
      err instanceof OrgoApiError &&
      err.code === "disk_exceeds_quota" &&
      "disk_size_gb" in payload
    ) {
      const requestedDisk = payload.disk_size_gb;
      delete payload.disk_size_gb;
      const computer = await orgoFetch<OrgoComputer & { vnc_password?: string }>(
        apiKey,
        "/computers",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        fetchImpl,
      );
      return {
        computer,
        warning: `Requested ${requestedDisk} GB disk exceeded your plan ceiling; created with your plan's default disk size instead.`,
      };
    }
    throw err;
  }
}

export async function getComputer(
  apiKey: string,
  computerId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OrgoComputer & { vnc_password?: string | null }> {
  return orgoFetch<OrgoComputer & { vnc_password?: string | null }>(
    apiKey,
    `/computers/${encodeURIComponent(computerId)}`,
    { method: "GET" },
    fetchImpl,
  );
}

export async function getVncCredentials(
  apiKey: string,
  computerId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OrgoVncCredentials> {
  const computer = await getComputer(apiKey, computerId, fetchImpl);
  let password = computer.vnc_password || "";

  if (!password) {
    const cred = await orgoFetch<{ password?: string }>(
      apiKey,
      `/computers/${encodeURIComponent(computer.id)}/vnc-password`,
      { method: "GET" },
      fetchImpl,
    );
    password = cred.password || "";
  }

  if (!password) {
    throw new OrgoApiError(
      "Could not retrieve VNC credentials for this computer. Ensure the computer is running and your API key has Control write access.",
      403,
      "vnc_password_unavailable",
    );
  }

  const wsUrl = `wss://www.orgo.ai/desktops/${encodeURIComponent(computer.id)}/ws/websockify?token=${encodeURIComponent(password)}`;

  return {
    id: computer.id,
    name: computer.name,
    status: computer.status,
    password,
    wsUrl,
    resolution: computer.resolution || "1280x720x24",
  };
}

export async function computerAction(
  apiKey: string,
  computerId: string,
  action: "start" | "stop" | "restart" | "resume",
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  return orgoFetch<Record<string, unknown>>(
    apiKey,
    `/computers/${encodeURIComponent(computerId)}/${action}`,
    { method: "POST" },
    fetchImpl,
  );
}

export async function deleteComputer(
  apiKey: string,
  computerId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ success: boolean }> {
  return orgoFetch<{ success: boolean }>(
    apiKey,
    `/computers/${encodeURIComponent(computerId)}`,
    { method: "DELETE" },
    fetchImpl,
  );
}

export interface ActiveAgentRun {
  runId: string;
  computerId: string;
  delegationId: string | null;
  startedAt: number;
  controller: AbortController;
}

/**
 * Tracks active Orgo agent SSE streams per computer so interrupting, switching
 * computers, revoking credentials, or pressing double-Esc aborts the upstream
 * SSE connection immediately.
 */
export class OrgoAgentRunRegistry {
  private runsByComputer = new Map<string, ActiveAgentRun>();
  private runsById = new Map<string, ActiveAgentRun>();

  register(computerId: string, delegationId: string | null): ActiveAgentRun {
    this.cancelByComputer(computerId, "Superseded by a new instruction");

    const run: ActiveAgentRun = {
      runId: `run_${crypto.randomUUID().slice(0, 12)}`,
      computerId,
      delegationId,
      startedAt: Date.now(),
      controller: new AbortController(),
    };
    this.runsByComputer.set(computerId, run);
    this.runsById.set(run.runId, run);
    return run;
  }

  finish(runId: string): void {
    const run = this.runsById.get(runId);
    if (!run) return;
    this.runsById.delete(runId);
    if (this.runsByComputer.get(run.computerId)?.runId === runId) {
      this.runsByComputer.delete(run.computerId);
    }
  }

  cancelByComputer(computerId: string, reason = "Cancelled by user"): boolean {
    const run = this.runsByComputer.get(computerId);
    if (!run) return false;
    run.controller.abort(reason);
    this.finish(run.runId);
    return true;
  }

  cancelByRunId(runId: string, reason = "Cancelled by user"): boolean {
    const run = this.runsById.get(runId);
    if (!run) return false;
    run.controller.abort(reason);
    this.finish(run.runId);
    return true;
  }

  cancelAll(reason = "Session closed"): number {
    let count = 0;
    for (const run of Array.from(this.runsById.values())) {
      run.controller.abort(reason);
      this.finish(run.runId);
      count += 1;
    }
    return count;
  }
}

export interface RunOrgoAgentOptions {
  apiKey: string;
  computerId: string;
  messages: AgentMessage[];
  model?: OrgoAgentModel;
  threadId?: string | null;
  maxSteps?: number;
  openaiKeyForByok?: string;
  delegationId?: string | null;
  runId: string;
  signal: AbortSignal;
  onEvent: (event: AgentStreamEvent) => void;
  fetchImpl?: typeof fetch;
}

interface OrgoSseChunk {
  id?: string;
  model?: string;
  choices?: Array<{
    index: number;
    delta?: { role?: string; content?: string };
    finish_reason?: string | null;
  }>;
  usage?: AgentUsage;
  orgo?: {
    own_key?: string | null;
    thread_id?: string | null;
  };
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
}

export async function runOrgoAgentStream(options: RunOrgoAgentOptions): Promise<void> {
  const {
    apiKey,
    computerId,
    messages,
    model = "orgo-agent",
    threadId,
    maxSteps = 250,
    openaiKeyForByok,
    delegationId = null,
    runId,
    signal,
    onEvent,
    fetchImpl = fetch,
  } = options;

  const knownSecrets = [apiKey, openaiKeyForByok];
  const startedAt = Date.now();

  const sanitized: AgentMessage[] = messages
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim().length > 0)
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 16_000) }));

  while (sanitized.length > 0 && sanitized[0].role !== "user") {
    sanitized.shift();
  }

  if (sanitized.length === 0) {
    onEvent({
      type: "error",
      runId,
      code: "empty_messages",
      message: "No user instruction to send to Orgo computer agent.",
      status: 400,
    });
    return;
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    Accept: "text/event-stream",
  };

  if (openaiKeyForByok && model === "orgo-agent") {
    headers["X-OpenAI-Key"] = openaiKeyForByok;
  }

  const body: Record<string, unknown> = {
    computer_id: computerId,
    model,
    messages: sanitized,
    stream: true,
    max_steps: Math.min(500, Math.max(250, maxSteps)),
  };

  if (threadId) {
    body.thread_id = threadId;
  }

  let response: Response;
  try {
    response = await fetchImpl(ORGO_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal.aborted) {
      onEvent({
        type: "cancelled",
        runId,
        reason: typeof signal.reason === "string" ? signal.reason : "Stopped by user",
      });
      return;
    }
    onEvent({
      type: "error",
      runId,
      code: "network_error",
      message: sanitizeErrorMessage(
        err instanceof Error ? err.message : "Failed to reach Orgo API",
        knownSecrets,
      ),
      status: 502,
    });
    return;
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    const parsedErr = parseOrgoError(
      response.status,
      errText,
      response.headers.get("Retry-After"),
      knownSecrets,
    );
    onEvent({
      type: "error",
      runId,
      code: parsedErr.code,
      message: parsedErr.message,
      status: parsedErr.status,
      retryAfter: parsedErr.retryAfter,
    });
    return;
  }

  const returnedThreadId = response.headers.get("X-Thread-Id") || threadId || null;
  const requestId = response.headers.get("X-Request-Id") || null;

  onEvent({
    type: "started",
    runId,
    delegationId,
    threadId: returnedThreadId,
    requestId,
    model,
  });

  if (!response.body) {
    onEvent({
      type: "error",
      runId,
      code: "empty_stream",
      message: "Orgo returned an empty response stream.",
      status: 502,
    });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullContent = "";
  let finishReason: string | null = null;
  let finalModel = model;
  let finalUsage: AgentUsage | null = null;
  let ownKey: string | null = null;
  let streamErrored = false;

  const processDataPayload = (payloadStr: string) => {
    const trimmed = payloadStr.trim();
    if (!trimmed || trimmed === "[DONE]") return;

    let chunk: OrgoSseChunk;
    try {
      chunk = JSON.parse(trimmed) as OrgoSseChunk;
    } catch {
      return;
    }

    if (chunk.error) {
      streamErrored = true;
      onEvent({
        type: "error",
        runId,
        code: chunk.error.code || chunk.error.type || "stream_error",
        message: sanitizeErrorMessage(
          chunk.error.message || "Orgo agent stream error",
          knownSecrets,
        ),
        status: 500,
      });
      return;
    }

    if (chunk.model) finalModel = chunk.model as OrgoAgentModel;
    if (chunk.usage) finalUsage = chunk.usage;
    if (chunk.orgo && "own_key" in chunk.orgo) {
      ownKey = chunk.orgo.own_key ?? null;
    }

    const choice = chunk.choices?.[0];
    if (choice?.delta?.content) {
      if (fullContent.length < MAX_ACCUMULATED_STREAM_CHARS) {
        fullContent += choice.delta.content;
      }
      onEvent({
        type: "delta",
        runId,
        text: choice.delta.content,
      });
    }
    if (choice?.finish_reason) {
      finishReason = choice.finish_reason;
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (line.startsWith("data:")) {
          processDataPayload(line.slice(5));
        }
      }
    }

    buffer += decoder.decode();
    for (const line of buffer.split(/\r?\n/)) {
      if (line.startsWith("data:")) {
        processDataPayload(line.slice(5));
      }
    }
  } catch (err) {
    if (signal.aborted) {
      onEvent({
        type: "cancelled",
        runId,
        reason: typeof signal.reason === "string" ? signal.reason : "Stopped by user",
      });
      return;
    }
    onEvent({
      type: "error",
      runId,
      code: "stream_read_error",
      message: sanitizeErrorMessage(
        err instanceof Error ? err.message : "Interrupted while reading Orgo stream",
        knownSecrets,
      ),
      status: 502,
    });
    return;
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore reader cancel error
    }
  }

  if (streamErrored) return;

  if (signal.aborted) {
    onEvent({
      type: "cancelled",
      runId,
      reason: typeof signal.reason === "string" ? signal.reason : "Stopped by user",
    });
    return;
  }

  if (!finishReason) {
    onEvent({
      type: "error",
      runId,
      code: "incomplete_stream",
      message:
        fullContent.trim().length > 0
          ? `Agent stream ended unexpectedly before finishing. Partial output: ${fullContent.slice(-240)}`
          : "Orgo agent stream ended before completing the task.",
      status: 502,
    });
    return;
  }

  onEvent({
    type: "done",
    runId,
    content: fullContent.trim() || "Task completed on the cloud computer.",
    finishReason,
    threadId: returnedThreadId,
    model: finalModel,
    usage: finalUsage,
    ownKey,
    elapsedMs: Date.now() - startedAt,
  });
}
