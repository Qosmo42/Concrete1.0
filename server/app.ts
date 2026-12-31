import crypto from "node:crypto";
import express, { type Express, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import type {
  AgentRunRequest,
  AgentStreamEvent,
  LiveSessionCreateRequest,
  UpdateConfigRequest,
} from "../shared/types.js";
import { ConfigStore } from "./config.js";
import {
  createOpenAILiveSession,
  OpenAILiveError,
  testOpenAIConnection,
} from "./openaiLive.js";
import {
  computerAction,
  createComputer,
  createWorkspace,
  deleteComputer,
  getComputer,
  getVncCredentials,
  listWorkspaces,
  OrgoAgentRunRegistry,
  OrgoApiError,
  runOrgoAgentStream,
  type CreateComputerParams,
} from "./orgoClient.js";
import { sanitizeErrorMessage } from "./sanitize.js";
import { buildCspHeader, createApiSecurityMiddleware } from "./security.js";

export interface ServerAppOptions {
  staticDir?: string;
  fetchImpl?: typeof fetch;
  configStore?: ConfigStore;
  authToken?: string;
  devMode?: boolean;
  extraAllowedOrigins?: string[];
  extraAllowedHosts?: string[];
}

export interface ServerAppHandle {
  app: Express;
  runRegistry: OrgoAgentRunRegistry;
  configStore: ConfigStore;
  getAuthToken: () => string;
  rotateAuthToken: () => string;
  registerBoundPort: (port: number) => void;
}

function sendError(res: Response, err: unknown, knownSecrets: Array<string | undefined>): void {
  if (err instanceof OrgoApiError) {
    res.status(err.status).json({
      error: sanitizeErrorMessage(err.message, knownSecrets),
      code: err.code,
      retryAfter: err.retryAfter,
    });
    return;
  }
  if (err instanceof OpenAILiveError) {
    res.status(err.status).json({
      error: sanitizeErrorMessage(err.message, knownSecrets),
      code: err.code,
      modelUnavailable: err.modelUnavailable,
    });
    return;
  }
  const message = err instanceof Error ? err.message : "Internal server error";
  res.status(500).json({
    error: sanitizeErrorMessage(message, knownSecrets),
    code: "internal_error",
  });
}

function isValidComputerId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{3,128}$/.test(id);
}

export function createServerApp(options: ServerAppOptions = {}): ServerAppHandle {
  const app = express();
  app.disable("x-powered-by");

  const fetchImpl = options.fetchImpl || fetch;
  const configStore = options.configStore || new ConfigStore();
  const runRegistry = new OrgoAgentRunRegistry();
  const devMode = Boolean(options.devMode);

  let currentAuthToken = options.authToken || crypto.randomBytes(32).toString("hex");
  const allowedOrigins = new Set<string>(options.extraAllowedOrigins || []);
  const allowedHosts = new Set<string>(
    (options.extraAllowedHosts || []).map((h) => h.toLowerCase()),
  );

  const registerBoundPort = (port: number) => {
    allowedOrigins.add(`http://127.0.0.1:${port}`);
    allowedOrigins.add(`http://localhost:${port}`);
    allowedHosts.add(`127.0.0.1:${port}`);
    allowedHosts.add(`localhost:${port}`);
  };

  const rotateAuthToken = (): string => {
    currentAuthToken = crypto.randomBytes(32).toString("hex");
    runRegistry.cancelAll("Session invalidated");
    return currentAuthToken;
  };

  const getKnownSecrets = () => [configStore.getOrgoApiKey(), configStore.getOpenAIApiKey()];

  // Global hardening headers on every response
  const cspHeader = buildCspHeader({ devMode });
  app.use((_req, res, next) => {
    res.setHeader("Content-Security-Policy", cspHeader);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  // Strict local API authentication & origin/host/content-type enforcement BEFORE body parsing
  const apiGuard = createApiSecurityMiddleware({
    getAuthToken: () => currentAuthToken,
    getAllowedOrigins: () => allowedOrigins,
    getAllowedHosts: () => allowedHosts,
  });

  app.use("/api", apiGuard, express.json({ limit: "512kb" }));

  // Authenticated health endpoint
  app.get("/api/health", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, service: "open-sky", timestamp: Date.now() });
  });

  // Config & Settings
  app.get("/api/config", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(configStore.getPublicConfig());
  });

  app.post("/api/config", (req, res) => {
    try {
      const body = (req.body || {}) as UpdateConfigRequest;
      const { publicConfig, credentialsChanged } = configStore.updateConfig(body);
      if (credentialsChanged) {
        // Immediately halt any active agent runs when credentials change or are removed
        runRegistry.cancelAll("Credentials updated");
      }
      res.setHeader("Cache-Control", "no-store");
      res.json(publicConfig);
    } catch (err) {
      sendError(res, err, getKnownSecrets());
    }
  });

  // Connection diagnostics
  app.post("/api/test/orgo", async (req, res) => {
    const overrideKey =
      typeof req.body?.orgoApiKey === "string" && req.body.orgoApiKey.trim()
        ? req.body.orgoApiKey.trim()
        : undefined;
    try {
      const apiKey = overrideKey || configStore.getOrgoApiKey();
      if (!apiKey) {
        res.status(400).json({ error: "ORGO_API_KEY is not configured.", code: "missing_orgo_key" });
        return;
      }
      const workspaces = await listWorkspaces(apiKey, fetchImpl);
      const computerCount = workspaces.reduce((sum, ws) => sum + ws.desktops.length, 0);
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        workspaceCount: workspaces.length,
        computerCount,
      });
    } catch (err) {
      sendError(res, err, [...getKnownSecrets(), overrideKey]);
    }
  });

  app.post("/api/test/openai", async (req, res) => {
    const overrideKey =
      typeof req.body?.openaiApiKey === "string" && req.body.openaiApiKey.trim()
        ? req.body.openaiApiKey.trim()
        : undefined;
    try {
      const apiKey = overrideKey || configStore.getOpenAIApiKey();
      if (!apiKey) {
        res
          .status(400)
          .json({ error: "OPENAI_API_KEY is not configured.", code: "missing_openai_key" });
        return;
      }
      const result = await testOpenAIConnection(apiKey, fetchImpl);
      res.setHeader("Cache-Control", "no-store");
      res.json(result);
    } catch (err) {
      sendError(res, err, [...getKnownSecrets(), overrideKey]);
    }
  });

  // Orgo Workspaces
  app.get("/api/orgo/workspaces", async (_req, res) => {
    try {
      const apiKey = configStore.getOrgoApiKey();
      if (!apiKey) {
        res.status(400).json({ error: "Set your Orgo API key in Settings first.", code: "missing_orgo_key" });
        return;
      }
      const workspaces = await listWorkspaces(apiKey, fetchImpl);
      res.setHeader("Cache-Control", "no-store");
      res.json({ workspaces });
    } catch (err) {
      sendError(res, err, getKnownSecrets());
    }
  });

  app.post("/api/orgo/workspaces", async (req, res) => {
    try {
      const apiKey = configStore.getOrgoApiKey();
      if (!apiKey) {
        res.status(400).json({ error: "Set your Orgo API key in Settings first.", code: "missing_orgo_key" });
        return;
      }
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      if (!name || name.length > 80) {
        res.status(400).json({
          error: "Workspace name is required (max 80 characters).",
          code: "invalid_name",
        });
        return;
      }
      const workspace = await createWorkspace(apiKey, name, fetchImpl);
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({ workspace });
    } catch (err) {
      sendError(res, err, getKnownSecrets());
    }
  });

  // Orgo Computers
  app.post("/api/orgo/computers", async (req, res) => {
    try {
      const apiKey = configStore.getOrgoApiKey();
      if (!apiKey) {
        res.status(400).json({ error: "Set your Orgo API key in Settings first.", code: "missing_orgo_key" });
        return;
      }
      const body = (req.body || {}) as Partial<CreateComputerParams>;
      let workspaceId = body.workspace_id?.trim();

      if (!workspaceId) {
        const existing = await listWorkspaces(apiKey, fetchImpl);
        if (existing.length > 0) {
          workspaceId = existing[0].id;
        } else {
          const created = await createWorkspace(apiKey, "Open Sky", fetchImpl);
          workspaceId = created.id;
        }
      }

      const name =
        body.name?.trim() || `open-sky-${Math.random().toString(36).slice(2, 6)}`;

      const { computer, warning } = await createComputer(
        apiKey,
        {
          workspace_id: workspaceId,
          name,
          os: body.os || "linux",
          ram: body.ram ?? 8,
          cpu: body.cpu ?? 2,
          disk_size_gb: body.disk_size_gb ?? 40,
          resolution: body.resolution || "1280x720x24",
          region: body.region,
        },
        fetchImpl,
      );

      const { vnc_password: vncPassword, ...safeComputer } = computer;
      res.setHeader("Cache-Control", "no-store");
      res.status(201).json({
        computer: safeComputer,
        vnc: vncPassword
          ? {
              id: computer.id,
              name: computer.name,
              status: computer.status,
              password: vncPassword,
              wsUrl: `wss://www.orgo.ai/desktops/${encodeURIComponent(computer.id)}/ws/websockify?token=${encodeURIComponent(vncPassword)}`,
              resolution: computer.resolution || "1280x720x24",
            }
          : null,
        warning: warning || null,
      });
    } catch (err) {
      sendError(res, err, getKnownSecrets());
    }
  });

  app.get("/api/orgo/computers/:id", async (req, res) => {
    try {
      if (!isValidComputerId(req.params.id)) {
        res.status(400).json({ error: "Invalid computer ID.", code: "invalid_computer_id" });
        return;
      }
      const apiKey = configStore.getOrgoApiKey();
      if (!apiKey) {
        res.status(400).json({ error: "Set your Orgo API key in Settings first.", code: "missing_orgo_key" });
        return;
      }
      const computer = await getComputer(apiKey, req.params.id, fetchImpl);
      const { vnc_password: _ignored, ...safeComputer } = computer;
      res.setHeader("Cache-Control", "no-store");
      res.json({ computer: safeComputer });
    } catch (err) {
      sendError(res, err, getKnownSecrets());
    }
  });

  app.get("/api/orgo/computers/:id/vnc", async (req, res) => {
    try {
      if (!isValidComputerId(req.params.id)) {
        res.status(400).json({ error: "Invalid computer ID.", code: "invalid_computer_id" });
        return;
      }
      const apiKey = configStore.getOrgoApiKey();
      if (!apiKey) {
        res.status(400).json({ error: "Set your Orgo API key in Settings first.", code: "missing_orgo_key" });
        return;
      }
      const vnc = await getVncCredentials(apiKey, req.params.id, fetchImpl);
      res.setHeader("Cache-Control", "no-store");
      res.json(vnc);
    } catch (err) {
      sendError(res, err, getKnownSecrets());
    }
  });

  for (const action of ["start", "stop", "restart", "resume"] as const) {
    app.post(`/api/orgo/computers/:id/${action}`, async (req, res) => {
      try {
        if (!isValidComputerId(req.params.id)) {
          res.status(400).json({ error: "Invalid computer ID.", code: "invalid_computer_id" });
          return;
        }
        const apiKey = configStore.getOrgoApiKey();
        if (!apiKey) {
          res.status(400).json({ error: "Set your Orgo API key in Settings first.", code: "missing_orgo_key" });
          return;
        }
        if (action === "stop" || action === "restart") {
          runRegistry.cancelByComputer(req.params.id, `Computer ${action}`);
        }
        const result = await computerAction(apiKey, req.params.id, action, fetchImpl);
        res.setHeader("Cache-Control", "no-store");
        res.json({ ok: true, action, result });
      } catch (err) {
        sendError(res, err, getKnownSecrets());
      }
    });
  }

  app.delete("/api/orgo/computers/:id", async (req, res) => {
    try {
      if (!isValidComputerId(req.params.id)) {
        res.status(400).json({ error: "Invalid computer ID.", code: "invalid_computer_id" });
        return;
      }
      const apiKey = configStore.getOrgoApiKey();
      if (!apiKey) {
        res.status(400).json({ error: "Set your Orgo API key in Settings first.", code: "missing_orgo_key" });
        return;
      }
      runRegistry.cancelByComputer(req.params.id, "Computer deleted");
      const result = await deleteComputer(apiKey, req.params.id, fetchImpl);
      res.setHeader("Cache-Control", "no-store");
      res.json(result);
    } catch (err) {
      sendError(res, err, getKnownSecrets());
    }
  });

  // OpenAI GPT-Live-1.2 WebRTC session creation
  app.post("/api/live/session", async (req, res) => {
    try {
      const openaiApiKey = configStore.getOpenAIApiKey();
      if (!openaiApiKey) {
        res.status(400).json({
          error: "Set your OpenAI API key in Settings before starting a GPT-Live voice session.",
          code: "missing_openai_key",
        });
        return;
      }
      const settings = configStore.getSettings();
      const body = (req.body || {}) as LiveSessionCreateRequest;

      const sessionRes = await createOpenAILiveSession(
        openaiApiKey,
        {
          ...body,
          liveModel: body.liveModel || settings.liveModel,
          voice: body.voice || settings.voice,
          speechEagerness: body.speechEagerness || settings.speechEagerness,
          autoGreet: body.autoGreet ?? settings.autoGreet,
        },
        fetchImpl,
      );

      res.setHeader("Cache-Control", "no-store");
      res.status(201).json(sessionRes);
    } catch (err) {
      sendError(res, err, getKnownSecrets());
    }
  });

  // Orgo built-in Computer Agent (SSE streaming + immediate cancellation)
  app.post("/api/agent/run", async (req, res) => {
    const apiKey = configStore.getOrgoApiKey();
    if (!apiKey) {
      res.status(400).json({ error: "Set your Orgo API key in Settings first.", code: "missing_orgo_key" });
      return;
    }

    const body = (req.body || {}) as Partial<AgentRunRequest>;
    if (
      !body.computerId ||
      !isValidComputerId(body.computerId) ||
      !Array.isArray(body.messages) ||
      body.messages.length === 0
    ) {
      res.status(400).json({
        error: "Valid computerId and non-empty messages array are required.",
        code: "invalid_agent_request",
      });
      return;
    }

    const settings = configStore.getSettings();
    const activeRun = runRegistry.register(body.computerId, body.delegationId ?? null);

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const writeEvent = (event: AgentStreamEvent) => {
      if (res.writableEnded) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    res.on("close", () => {
      if (!res.writableEnded) {
        runRegistry.cancelByRunId(activeRun.runId, "Client disconnected");
      }
    });

    const openaiKeyForByok = settings.useOwnOpenAIKeyForOrgo
      ? configStore.getOpenAIApiKey()
      : undefined;

    try {
      await runOrgoAgentStream({
        apiKey,
        computerId: body.computerId,
        messages: body.messages,
        model: body.model || settings.orgoAgentModel,
        threadId: body.threadId ?? null,
        maxSteps: body.maxSteps ?? settings.maxSteps,
        openaiKeyForByok,
        delegationId: body.delegationId ?? null,
        runId: activeRun.runId,
        signal: activeRun.controller.signal,
        onEvent: writeEvent,
        fetchImpl,
      });
    } finally {
      runRegistry.finish(activeRun.runId);
      if (!res.writableEnded) {
        res.write("data: [DONE]\n\n");
        res.end();
      }
    }
  });

  app.post("/api/agent/cancel", (req, res) => {
    const computerId = typeof req.body?.computerId === "string" ? req.body.computerId : undefined;
    const runId = typeof req.body?.runId === "string" ? req.body.runId : undefined;
    const reason = typeof req.body?.reason === "string" ? req.body.reason : "Stopped by user";

    let cancelled = false;
    if (runId) {
      cancelled = runRegistry.cancelByRunId(runId, reason);
    } else if (computerId) {
      cancelled = runRegistry.cancelByComputer(computerId, reason);
    }

    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, cancelled });
  });

  // Serve built frontend statically in Electron production mode
  if (options.staticDir && fs.existsSync(options.staticDir)) {
    app.use(express.static(options.staticDir));
    app.get("/{*splat}", (req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(path.join(options.staticDir!, "index.html"));
    });
  }

  return {
    app,
    runRegistry,
    configStore,
    getAuthToken: () => currentAuthToken,
    rotateAuthToken,
    registerBoundPort,
  };
}
