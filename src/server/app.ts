import express, { type Express } from 'express';
import type { Router } from '../core/router.js';
import { RouterError } from '../core/router.js';
import type { Logger } from '../utils/logger.js';
import {
  parseAnthropicRequest,
  toAnthropicResponse,
  pipeAsAnthropicSSE,
  sendAnthropicError,
  type AnthropicWireRequest
} from './anthropic-wire.js';
import {
  parseOpenAIRequest,
  toOpenAIResponse,
  pipeAsOpenAISSE,
  sendOpenAIError,
  type OpenAIWireRequest
} from './openai-wire.js';

export function createApp(router: Router, logger: Logger): Express {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Anthropic-compatible endpoint: point Claude Code / any Anthropic-SDK
  // tool's base URL here and it works unmodified.
  app.post('/v1/messages', async (req, res) => {
    const body = req.body as AnthropicWireRequest;
    try {
      const request = parseAnthropicRequest(body);
      if (request.stream) {
        await pipeAsAnthropicSSE(res, router.chatStream(request));
      } else {
        const response = await router.chat(request);
        res.json(toAnthropicResponse(response));
      }
    } catch (err) {
      handleError(err, logger, (status, message) => sendAnthropicError(res, status, message));
    }
  });

  // OpenAI-compatible endpoint: point any "custom OpenAI base URL" tool here.
  app.post('/v1/chat/completions', async (req, res) => {
    const body = req.body as OpenAIWireRequest;
    try {
      const request = parseOpenAIRequest(body);
      if (request.stream) {
        await pipeAsOpenAISSE(res, router.chatStream(request));
      } else {
        const response = await router.chat(request);
        res.json(toOpenAIResponse(response));
      }
    } catch (err) {
      handleError(err, logger, (status, message) => sendOpenAIError(res, status, message));
    }
  });

  app.use((_req, res) => {
    res.status(404).json({ error: 'not found' });
  });

  return app;
}

function handleError(
  err: unknown,
  logger: Logger,
  send: (status: number, message: string) => void
): void {
  if (err instanceof RouterError) {
    logger.error({ attempts: err.attempts }, err.message);
    send(
      502,
      `${err.message}: ${err.attempts.map((a) => `${a.providerId}: ${a.error}`).join('; ')}`
    );
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  logger.error({ error: message }, 'unhandled request error');
  send(500, message);
}
