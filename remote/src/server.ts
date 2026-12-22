import crypto from 'node:crypto';
import express, { type Express, type Request, type Response } from 'express';
import { createAuthMiddleware, type FitTokenVerifier } from './auth.js';
import { sendSignedCallback } from './callback.js';
import { JobStore } from './jobStore.js';
import type { LiteLLMClient } from './litellm.js';
import { runClaudeAgent, type RunnerExecutionResult } from './runners/claudeRunner.js';
import { runCodexAgent } from './runners/codexRunner.js';
import { runSimulatedAgent } from './runners/simulatedRunner.js';
import type {
  HealthStatus,
  RemoteRunCallbackPayload,
  RemoteRunRequest,
  RemoteRunStartResponse,
} from './types.js';

export interface AppHealthFlags {
  litellmConfigured: boolean;
  geminiConfigured: boolean;
  anthropicConfigured: boolean;
  openaiConfigured: boolean;
}

export interface AppLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

export interface AppDependencies {
  authVerifier: FitTokenVerifier;
  litellmClient: LiteLLMClient;
  callbackSecret: string;
  fetchFn?: typeof fetch;
  jobStore?: JobStore;
  healthFlags: AppHealthFlags;
  logger?: AppLogger;
}

function isValidRunRequest(body: unknown): body is RemoteRunRequest {
  if (!body || typeof body !== 'object') {
    return false;
  }
  const req = body as Record<string, unknown>;
  if (typeof req.runId !== 'string' || req.runId.trim().length === 0) return false;
  if (typeof req.cloudId !== 'string' || req.cloudId.trim().length === 0) return false;
  if (typeof req.accountId !== 'string' || req.accountId.trim().length === 0) return false;
  if (req.agent !== 'claude' && req.agent !== 'codex') return false;
  if (req.executionMode !== 'live' && req.executionMode !== 'simulated') return false;
  if (!req.issue || typeof req.issue !== 'object') return false;
  const issue = req.issue as Record<string, unknown>;
  if (typeof issue.issueKey !== 'string' || issue.issueKey.trim().length === 0) return false;
  if (typeof issue.projectKey !== 'string' || issue.projectKey.trim().length === 0) return false;
  if (typeof issue.summary !== 'string') return false;
  return true;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  const jobStore = deps.jobStore ?? new JobStore();
  const logger = deps.logger ?? console;
  const fetchFn = deps.fetchFn ?? fetch;

  app.use(express.json({ limit: '2mb' }));

  // Unauthenticated liveness & capability check. Never exposes secret values.
  app.get('/health', (_req: Request, res: Response) => {
    const status: HealthStatus = {
      status: 'ok',
      litellmConfigured: Boolean(deps.healthFlags.litellmConfigured),
      geminiConfigured: Boolean(deps.healthFlags.geminiConfigured),
      anthropicConfigured: Boolean(deps.healthFlags.anthropicConfigured),
      openaiConfigured: Boolean(deps.healthFlags.openaiConfigured),
    };
    res.status(200).json(status);
  });

  const requireFitAuth = createAuthMiddleware(deps.authVerifier);

  async function executeJobAsync(remoteJobId: string, request: RemoteRunRequest): Promise<void> {
    let result: RunnerExecutionResult;
    try {
      if (request.executionMode === 'simulated') {
        result = await runSimulatedAgent(request);
      } else if (request.agent === 'claude') {
        result = await runClaudeAgent(request, deps.litellmClient);
      } else {
        result = await runCodexAgent(request, deps.litellmClient);
      }
    } catch (err) {
      const fallbackModel = deps.litellmClient.resolveModel(request.backingModel, request.agent);
      result = {
        status: 'FAILED',
        deliverable: null,
        errorMessage: err instanceof Error ? err.message : 'Unexpected execution failure',
        usage: {
          inputTokens: 0,
          outputTokens: 0,
          cachedTokens: 0,
          costUsd: null,
          costBasis: request.executionMode === 'simulated' ? 'simulated' : 'estimated',
          backingModel: fallbackModel,
        },
      };
    }

    const completedAt = new Date().toISOString();
    jobStore.complete(remoteJobId, {
      status: result.status,
      deliverable: result.deliverable,
      errorMessage: result.errorMessage,
      usage: result.usage,
      completedAt,
    });

    if (request.callbackUrl && request.callbackUrl.trim().length > 0) {
      const payload: RemoteRunCallbackPayload = {
        runId: request.runId,
        remoteJobId,
        cloudId: request.cloudId,
        status: result.status,
        deliverable: result.deliverable,
        errorMessage: result.errorMessage,
        usage: result.usage,
        completedAt,
      };

      const callbackRes = await sendSignedCallback({
        url: request.callbackUrl.trim(),
        payload,
        secret: deps.callbackSecret,
        fetchFn,
      });

      if (!callbackRes.ok) {
        logger.warn(
          `[forge-remote] Callback failed for runId=${request.runId} remoteJobId=${remoteJobId} status=${callbackRes.status ?? 'network-error'}`
        );
      }
    }
  }

  app.post('/api/runs', requireFitAuth, (req: Request, res: Response) => {
    if (!isValidRunRequest(req.body)) {
      res.status(400).json({ error: 'Invalid RemoteRunRequest payload' });
      return;
    }

    const runRequest = req.body;
    const remoteJobId = crypto.randomUUID();
    jobStore.createRunning(remoteJobId, runRequest.runId);

    const startResponse: RemoteRunStartResponse = {
      remoteJobId,
      status: 'RUNNING',
    };

    // Respond immediately so Forge resolvers never hit their 25-second timeout (ADR-0002).
    res.status(202).json(startResponse);

    setImmediate(() => {
      void executeJobAsync(remoteJobId, runRequest);
    });
  });

  app.get('/api/runs/:remoteJobId', requireFitAuth, (req: Request, res: Response) => {
    const remoteJobId = req.params.remoteJobId;
    const job = jobStore.get(remoteJobId);
    if (!job) {
      res.status(404).json({ error: 'Remote job not found' });
      return;
    }
    res.status(200).json(job);
  });

  return app;
}
