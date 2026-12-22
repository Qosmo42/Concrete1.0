import type { RemoteRunRequest } from '../types.js';
import type { RunnerExecutionResult } from './claudeRunner.js';

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Deterministic dry-run runner producing realistic deliverables and synthetic
 * token counts tagged with `costBasis: 'simulated'`. Requires zero API keys.
 */
export async function runSimulatedAgent(
  request: RemoteRunRequest
): Promise<RunnerExecutionResult> {
  const seedText = [
    request.issue.issueKey,
    request.issue.summary,
    request.issue.description,
    request.instructions,
    request.agent,
    request.deliverableStyle,
  ].join('|');

  const seed = stableHash(seedText);
  const inputTokens = 650 + (seed % 900);
  const outputTokens = 320 + ((seed >>> 8) % 650);
  const cachedTokens = 120 + ((seed >>> 16) % 300);

  const syntheticCostUsd = Number(
    ((inputTokens * 0.3 + outputTokens * 2.5 + cachedTokens * 0.075) / 1_000_000).toFixed(6)
  );

  const agentLabel = request.agent === 'claude' ? 'Claude Agent' : 'Codex Agent';
  const backingModel = request.backingModel || (request.agent === 'claude' ? 'claude-agent-default' : 'codex-agent-default');

  let deliverable: string;
  if (request.deliverableStyle === 'diff') {
    deliverable = [
      `## Simulated Patch (${agentLabel} · ${backingModel})`,
      `Issue: **${request.issue.issueKey}** — ${request.issue.summary}`,
      '',
      '```diff',
      `--- a/src/${request.issue.projectKey.toLowerCase()}/handler.ts`,
      `+++ b/src/${request.issue.projectKey.toLowerCase()}/handler.ts`,
      '@@ -10,4 +10,9 @@ export function handleIssue() {',
      '-  return { ok: false };',
      `+  // Simulated fix for ${request.issue.issueKey}`,
      '+  return { ok: true, simulated: true };',
      ' }',
      '```',
      '',
      '_Note: Generated in Simulated mode (Cost Basis: `simulated`). No provider API was called._',
    ].join('\n');
  } else if (request.deliverableStyle === 'review') {
    deliverable = [
      `## Simulated Technical Review (${agentLabel} · ${backingModel})`,
      `Issue: **${request.issue.issueKey}** — ${request.issue.summary}`,
      '',
      '### Key Findings',
      '1. Confirm acceptance criteria cover error and timeout paths.',
      '2. Verify budget ceiling enforcement before launching live runs.',
      '3. Add idempotency tests for callback and poll reconciliation.',
      '',
      '_Note: Generated in Simulated mode (Cost Basis: `simulated`). No provider API was called._',
    ].join('\n');
  } else {
    deliverable = [
      `## Simulated Implementation Plan (${agentLabel} · ${backingModel})`,
      `Issue: **${request.issue.issueKey}** — ${request.issue.summary}`,
      '',
      '### Phases',
      '1. Scope affected modules and confirm existing contracts.',
      '2. Implement the minimal change matching acceptance criteria.',
      '3. Add focused automated tests covering success and failure paths.',
      '4. Validate in staging and publish summary back to Jira.',
      '',
      '_Note: Generated in Simulated mode (Cost Basis: `simulated`). No provider API was called._',
    ].join('\n');
  }

  return {
    status: 'COMPLETED',
    deliverable,
    errorMessage: null,
    usage: {
      inputTokens,
      outputTokens,
      cachedTokens,
      costUsd: syntheticCostUsd,
      costBasis: 'simulated',
      backingModel,
    },
  };
}
