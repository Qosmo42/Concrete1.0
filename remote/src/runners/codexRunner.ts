import { BudgetExceededError, type LiteLLMClient } from '../litellm.js';
import type { RemoteRunRequest } from '../types.js';
import type { RunnerExecutionResult } from './claudeRunner.js';
import { buildJiraPrompt } from './promptBuilder.js';

/**
 * Executes a Codex Agent run via LiteLLM's OpenAI Responses API (`/v1/responses`).
 * Never logs API keys or credentials.
 */
export async function runCodexAgent(
  request: RemoteRunRequest,
  litellmClient: LiteLLMClient
): Promise<RunnerExecutionResult> {
  const model = litellmClient.resolveModel(request.backingModel, 'codex');
  const { system, prompt } = buildJiraPrompt(request);

  let virtualKey: string | null = null;
  if (request.effectiveCeilingUsd !== null) {
    virtualKey = await litellmClient.createVirtualKey({
      maxBudgetUsd: request.effectiveCeilingUsd,
      accountId: request.accountId,
      projectKey: request.issue.projectKey,
      issueKey: request.issue.issueKey,
      agent: 'codex',
      runId: request.runId,
      model,
    });
  }

  try {
    const result = await litellmClient.callResponsesEndpoint({
      model,
      system,
      prompt,
      apiKey: virtualKey,
      metadata: {
        accountId: request.accountId,
        projectKey: request.issue.projectKey,
        issueKey: request.issue.issueKey,
        agent: 'codex',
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

    const message = err instanceof Error ? err.message : 'Codex agent execution failed';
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
