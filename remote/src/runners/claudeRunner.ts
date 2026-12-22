import { BudgetExceededError, type LiteLLMClient } from '../litellm.js';
import type { RemoteRunRequest, RemoteUsageTelemetry } from '../types.js';
import { buildJiraPrompt } from './promptBuilder.js';

export interface RunnerExecutionResult {
  status: 'COMPLETED' | 'FAILED' | 'CAPPED';
  deliverable: string | null;
  errorMessage: string | null;
  usage: RemoteUsageTelemetry;
}

/**
 * Executes a Claude Agent run via LiteLLM's Anthropic Messages API (`/v1/messages`).
 * Never logs API keys or credentials.
 */
export async function runClaudeAgent(
  request: RemoteRunRequest,
  litellmClient: LiteLLMClient
): Promise<RunnerExecutionResult> {
  const model = litellmClient.resolveModel(request.backingModel, 'claude');
  const { system, prompt } = buildJiraPrompt(request);

  let virtualKey: string | null = null;
  if (request.effectiveCeilingUsd !== null) {
    virtualKey = await litellmClient.createVirtualKey({
      maxBudgetUsd: request.effectiveCeilingUsd,
      accountId: request.accountId,
      projectKey: request.issue.projectKey,
      issueKey: request.issue.issueKey,
      agent: 'claude',
      runId: request.runId,
      model,
    });
  }

  try {
    const result = await litellmClient.callMessagesEndpoint({
      model,
      system,
      prompt,
      apiKey: virtualKey,
      metadata: {
        accountId: request.accountId,
        projectKey: request.issue.projectKey,
        issueKey: request.issue.issueKey,
        agent: 'claude',
        runId: request.runId,
      },
    });

    return {
      status: 'COMPLETED',
      deliverable: result.deliverable,
      errorMessage: null,
      usage: result.usage,
    };
  } catch (err) {
    if (err instanceof BudgetExceededError) {
      return {
        status: 'CAPPED',
        deliverable: null,
        errorMessage: `LiteLLM budget ceiling exceeded: ${err.message}`,
        usage: {
          inputTokens: 0,
          outputTokens: 0,
          cachedTokens: 0,
          costUsd: null,
          costBasis: 'estimated',
          backingModel: model,
        },
      };
    }

    const message = err instanceof Error ? err.message : 'Claude agent execution failed';
    return {
      status: 'FAILED',
      deliverable: null,
      errorMessage: message,
      usage: {
        inputTokens: 0,
        outputTokens: 0,
        cachedTokens: 0,
        costUsd: null,
        costBasis: 'estimated',
        backingModel: model,
      },
    };
  }
}
