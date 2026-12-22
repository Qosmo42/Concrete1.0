import type { AgentType, RemoteUsageTelemetry } from './types.js';

export interface LiteLLMClientOptions {
  baseUrl: string;
  masterKey?: string;
  fetchFn?: typeof fetch;
  defaultClaudeModel?: string;
  defaultCodexModel?: string;
  timeoutMs?: number;
  enableVirtualKeys?: boolean;
}

export interface VirtualKeyRequest {
  maxBudgetUsd: number;
  accountId: string;
  projectKey: string;
  issueKey: string;
  agent: AgentType;
  runId: string;
  model: string;
}

export interface GatewayCallParams {
  model: string;
  system: string;
  prompt: string;
  apiKey?: string | null;
  maxTokens?: number;
  metadata: {
    accountId: string;
    projectKey: string;
    issueKey: string;
    agent: AgentType;
    runId: string;
  };
}

export interface GatewayCallResult {
  deliverable: string;
  usage: RemoteUsageTelemetry;
}

export class BudgetExceededError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'BudgetExceededError';
    this.status = status;
  }
}

export class LiteLLMGatewayError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'LiteLLMGatewayError';
    this.status = status;
  }
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

function toFiniteNonNegative(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return null;
}

function toNonNegativeInt(value: unknown): number {
  const num = toFiniteNonNegative(value);
  return num === null ? 0 : Math.floor(num);
}

function isBudgetExceededResponse(status: number, bodyText: string): boolean {
  if (status !== 400 && status !== 402 && status !== 429) {
    return false;
  }
  return /budget|max_budget|exceeded|quota|hard.?limit|insufficient.?funds/i.test(bodyText);
}

function extractErrorMessage(bodyText: string, status: number): string {
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: string | { message?: string };
      message?: string;
      detail?: string;
    };
    if (typeof parsed.error === 'string' && parsed.error.length > 0) {
      return parsed.error;
    }
    if (parsed.error && typeof parsed.error === 'object' && typeof parsed.error.message === 'string') {
      return parsed.error.message;
    }
    if (typeof parsed.message === 'string' && parsed.message.length > 0) {
      return parsed.message;
    }
    if (typeof parsed.detail === 'string' && parsed.detail.length > 0) {
      return parsed.detail;
    }
  } catch {
    // Plain-text error body; truncate below.
  }
  const snippet = bodyText.trim().slice(0, 240);
  return snippet.length > 0 ? snippet : `LiteLLM HTTP ${status}`;
}

function extractCostUsd(headers: Headers, data: Record<string, unknown>): number | null {
  const headerCost = toFiniteNonNegative(headers.get('x-litellm-response-cost'));
  if (headerCost !== null) {
    return headerCost;
  }

  const directCandidates: unknown[] = [
    data.cost,
    data.response_cost,
    data.total_cost,
  ];
  if (data._hidden_params && typeof data._hidden_params === 'object') {
    directCandidates.push((data._hidden_params as Record<string, unknown>).response_cost);
  }
  if (data.usage && typeof data.usage === 'object') {
    directCandidates.push((data.usage as Record<string, unknown>).cost);
  }

  for (const candidate of directCandidates) {
    const parsed = toFiniteNonNegative(candidate);
    if (parsed !== null) {
      return parsed;
    }
  }

  return null;
}

function extractMessagesText(data: Record<string, unknown>): string {
  const content = data.content;
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const block of content) {
      if (block && typeof block === 'object') {
        const record = block as Record<string, unknown>;
        if (record.type === 'text' && typeof record.text === 'string') {
          parts.push(record.text);
        }
      }
    }
    if (parts.length > 0) {
      return parts.join('\n\n');
    }
  }
  if (typeof data.output_text === 'string') {
    return data.output_text;
  }
  return '';
}

function extractResponsesText(data: Record<string, unknown>): string {
  if (typeof data.output_text === 'string' && data.output_text.length > 0) {
    return data.output_text;
  }

  const output = data.output;
  if (Array.isArray(output)) {
    const parts: string[] = [];
    for (const item of output) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const record = item as Record<string, unknown>;
      if (typeof record.text === 'string') {
        parts.push(record.text);
      }
      if (Array.isArray(record.content)) {
        for (const block of record.content) {
          if (block && typeof block === 'object') {
            const c = block as Record<string, unknown>;
            if (
              (c.type === 'output_text' || c.type === 'text') &&
              typeof c.text === 'string'
            ) {
              parts.push(c.text);
            }
          }
        }
      }
    }
    if (parts.length > 0) {
      return parts.join('\n\n');
    }
  }

  // Defensive fallback if gateway translates back to chat-completions shape.
  const choices = data.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0] as Record<string, unknown>;
    const message = first?.message as Record<string, unknown> | undefined;
    if (message && typeof message.content === 'string') {
      return message.content;
    }
  }

  return '';
}

export class LiteLLMClient {
  private readonly baseUrl: string;
  private readonly masterKey: string;
  private readonly fetchFn: typeof fetch;
  private readonly defaultClaudeModel: string;
  private readonly defaultCodexModel: string;
  private readonly timeoutMs: number;
  private readonly enableVirtualKeys: boolean;

  constructor(options: LiteLLMClientOptions) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.masterKey = options.masterKey?.trim() ?? '';
    this.fetchFn = options.fetchFn ?? fetch;
    this.defaultClaudeModel = options.defaultClaudeModel?.trim() || 'claude-agent-default';
    this.defaultCodexModel = options.defaultCodexModel?.trim() || 'codex-agent-default';
    this.timeoutMs = options.timeoutMs ?? 120_000;
    this.enableVirtualKeys = options.enableVirtualKeys ?? true;
  }

  resolveModel(requestedModel: string | undefined, agent: AgentType): string {
    const trimmed = requestedModel?.trim();
    if (trimmed && trimmed.length > 0) {
      return trimmed;
    }
    return agent === 'claude' ? this.defaultClaudeModel : this.defaultCodexModel;
  }

  /**
   * Attempts to mint a budget-scoped LiteLLM virtual key for this Agent Run.
   * Returns null (clean fallback to master key) when disabled, unconfigured, or unsupported.
   */
  async createVirtualKey(params: VirtualKeyRequest): Promise<string | null> {
    if (!this.enableVirtualKeys || !this.masterKey) {
      return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(this.timeoutMs, 10_000));

    try {
      const response = await this.fetchFn(`${this.baseUrl}/key/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.masterKey}`,
        },
        body: JSON.stringify({
          max_budget: params.maxBudgetUsd,
          duration: '1h',
          models: [params.model],
          metadata: {
            user: params.accountId,
            team_id: params.projectKey,
            issueKey: params.issueKey,
            agent: params.agent,
            runId: params.runId,
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        // Fallback gracefully if virtual key DB/admin endpoint is unavailable.
        return null;
      }

      const data = (await response.json()) as { key?: unknown };
      if (typeof data.key === 'string' && data.key.length > 0) {
        return data.key;
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Calls LiteLLM's Anthropic Messages API endpoint (`/v1/messages`) for Claude Agent runs.
   */
  async callMessagesEndpoint(params: GatewayCallParams): Promise<GatewayCallResult> {
    const authKey = params.apiKey || this.masterKey;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'anthropic-version': '2023-06-01',
    };
    if (authKey) {
      headers['x-api-key'] = authKey;
      headers['Authorization'] = `Bearer ${authKey}`;
    }

    const body = {
      model: params.model,
      max_tokens: params.maxTokens ?? 4096,
      system: params.system,
      messages: [{ role: 'user', content: params.prompt }],
      metadata: {
        user_id: params.metadata.accountId,
        team_id: params.metadata.projectKey,
        issueKey: params.metadata.issueKey,
        agent: params.metadata.agent,
        runId: params.metadata.runId,
      },
    };

    const { responseHeaders, data } = await this.postJson('/v1/messages', headers, body);
    const usageRaw = (data.usage && typeof data.usage === 'object'
      ? data.usage
      : {}) as Record<string, unknown>;

    const inputTokens = toNonNegativeInt(usageRaw.input_tokens ?? usageRaw.prompt_tokens);
    const outputTokens = toNonNegativeInt(usageRaw.output_tokens ?? usageRaw.completion_tokens);
    const cachedTokens = toNonNegativeInt(
      usageRaw.cache_read_input_tokens ?? usageRaw.cached_tokens
    );

    const confirmedCostUsd = extractCostUsd(responseHeaders, data);
    const backingModel =
      typeof data.model === 'string' && data.model.length > 0 ? data.model : params.model;

    return {
      deliverable: extractMessagesText(data),
      usage: {
        inputTokens,
        outputTokens,
        cachedTokens,
        costUsd: confirmedCostUsd,
        costBasis: confirmedCostUsd !== null ? 'actual' : 'estimated',
        backingModel,
      },
    };
  }

  /**
   * Calls LiteLLM's OpenAI Responses API endpoint (`/v1/responses`) for Codex Agent runs.
   */
  async callResponsesEndpoint(params: GatewayCallParams): Promise<GatewayCallResult> {
    const authKey = params.apiKey || this.masterKey;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authKey) {
      headers['Authorization'] = `Bearer ${authKey}`;
    }

    const body = {
      model: params.model,
      instructions: params.system,
      input: params.prompt,
      max_output_tokens: params.maxTokens ?? 4096,
      metadata: {
        user: params.metadata.accountId,
        team_id: params.metadata.projectKey,
        issueKey: params.metadata.issueKey,
        agent: params.metadata.agent,
        runId: params.metadata.runId,
      },
    };

    const { responseHeaders, data } = await this.postJson('/v1/responses', headers, body);
    const usageRaw = (data.usage && typeof data.usage === 'object'
      ? data.usage
      : {}) as Record<string, unknown>;

    const inputDetails = (usageRaw.input_tokens_details &&
    typeof usageRaw.input_tokens_details === 'object'
      ? usageRaw.input_tokens_details
      : usageRaw.prompt_tokens_details && typeof usageRaw.prompt_tokens_details === 'object'
        ? usageRaw.prompt_tokens_details
        : {}) as Record<string, unknown>;

    const inputTokens = toNonNegativeInt(usageRaw.input_tokens ?? usageRaw.prompt_tokens);
    const outputTokens = toNonNegativeInt(usageRaw.output_tokens ?? usageRaw.completion_tokens);
    const cachedTokens = toNonNegativeInt(
      inputDetails.cached_tokens ?? usageRaw.cached_tokens ?? usageRaw.cache_read_input_tokens
    );

    const confirmedCostUsd = extractCostUsd(responseHeaders, data);
    const backingModel =
      typeof data.model === 'string' && data.model.length > 0 ? data.model : params.model;

    return {
      deliverable: extractResponsesText(data),
      usage: {
        inputTokens,
        outputTokens,
        cachedTokens,
        costUsd: confirmedCostUsd,
        costBasis: confirmedCostUsd !== null ? 'actual' : 'estimated',
        backingModel,
      },
    };
  }

  private async postJson(
    path: string,
    headers: Record<string, string>,
    body: unknown
  ): Promise<{ responseHeaders: Headers; data: Record<string, unknown> }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        const message = extractErrorMessage(errorText, response.status);
        if (isBudgetExceededResponse(response.status, errorText)) {
          throw new BudgetExceededError(message, response.status);
        }
        throw new LiteLLMGatewayError(message, response.status);
      }

      const data = (await response.json()) as Record<string, unknown>;
      return { responseHeaders: response.headers, data };
    } finally {
      clearTimeout(timer);
    }
  }
}
