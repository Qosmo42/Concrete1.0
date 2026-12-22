import type { Provider } from '../providers/index.js';
import type { ChatRequest, ChatResponse, StreamEvent } from '../types/common.js';
import { isProviderError } from '../types/common.js';
import type { Config, RouteConfig } from '../types/config.js';
import type { Logger } from '../utils/logger.js';

export interface RouteTarget {
  providerId: string;
  model: string;
}

/**
 * Finds the first route whose `match` pattern matches the requested model
 * name. Patterns are either an exact string or end with "*" for a prefix
 * match (e.g. "claude-*" matches "claude-sonnet-4-20250514"). Routes are
 * tried in the order they appear in the config, so put specific patterns
 * before "*".
 */
export function resolveTargets(routes: RouteConfig[], requestedModel: string): RouteTarget[] {
  for (const route of routes) {
    if (matches(route.match, requestedModel)) {
      return route.targets.map((t) => ({ providerId: t.provider, model: t.model }));
    }
  }
  throw new Error(
    `No route matches model "${requestedModel}". Add a route for it, or a catch-all "*" route, in config.yaml.`
  );
}

function matches(pattern: string, model: string): boolean {
  if (pattern === '*') return true;
  if (pattern.endsWith('*')) return model.startsWith(pattern.slice(0, -1));
  return pattern === model;
}

export class RouterError extends Error {
  constructor(
    message: string,
    public readonly attempts: Array<{ providerId: string; model: string; error: string }>
  ) {
    super(message);
    this.name = 'RouterError';
  }
}

/**
 * Walks the resolved target chain for a request, retrying each target up
 * to `maxAttemptsPerTarget` times before falling through to the next one.
 * Only errors marked `retryable` get a retry; everything else fails the
 * target immediately and moves to the next one in the chain.
 */
export class Router {
  constructor(
    private readonly providers: Map<string, Provider>,
    private readonly config: Config,
    private readonly logger: Logger
  ) {}

  private getProvider(id: string): Provider {
    const provider = this.providers.get(id);
    if (!provider) throw new Error(`Route references unknown provider "${id}"`);
    return provider;
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    const targets = resolveTargets(this.config.routes, request.model);
    const attempts: Array<{ providerId: string; model: string; error: string }> = [];

    for (const target of targets) {
      const provider = this.getProvider(target.providerId);
      const maxAttempts = this.config.retry.maxAttemptsPerTarget;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          this.logger.info(
            { provider: target.providerId, model: target.model, attempt },
            'dispatching request'
          );
          return await provider.chat(request, target.model);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          attempts.push({ providerId: target.providerId, model: target.model, error: message });
          this.logger.warn(
            { provider: target.providerId, model: target.model, attempt, error: message },
            'target failed'
          );

          const retryable = isProviderError(err) ? err.retryable : true;
          if (!retryable || attempt === maxAttempts) break;
          await sleep(this.config.retry.backoffMs * attempt);
        }
      }
    }

    throw new RouterError(
      `All ${targets.length} target(s) failed for model "${request.model}"`,
      attempts
    );
  }

  async *chatStream(request: ChatRequest): AsyncGenerator<StreamEvent, void, unknown> {
    const targets = resolveTargets(this.config.routes, request.model);
    const attempts: Array<{ providerId: string; model: string; error: string }> = [];

    for (const target of targets) {
      const provider = this.getProvider(target.providerId);
      const maxAttempts = this.config.retry.maxAttemptsPerTarget;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          this.logger.info(
            { provider: target.providerId, model: target.model, attempt },
            'dispatching streaming request'
          );
          // Streaming can't be silently retried mid-stream once bytes have
          // reached the caller, so we only fall back if the *first* chunk
          // throws (i.e. the connection/handshake itself failed).
          const iterator = provider.chatStream(request, target.model);
          const first = await iterator.next();
          if (!first.done) yield first.value;
          if (!first.done) yield* iterator;
          return;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          attempts.push({ providerId: target.providerId, model: target.model, error: message });
          this.logger.warn(
            { provider: target.providerId, model: target.model, attempt, error: message },
            'streaming target failed before first chunk'
          );

          const retryable = isProviderError(err) ? err.retryable : true;
          if (!retryable || attempt === maxAttempts) break;
          await sleep(this.config.retry.backoffMs * attempt);
        }
      }
    }

    throw new RouterError(
      `All ${targets.length} target(s) failed for model "${request.model}"`,
      attempts
    );
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
