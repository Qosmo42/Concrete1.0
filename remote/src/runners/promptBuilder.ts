import type { DeliverableStyle, RemoteRunRequest } from '../types.js';

export interface BuiltPrompt {
  system: string;
  prompt: string;
}

const DELIVERABLE_INSTRUCTIONS: Record<DeliverableStyle, string> = {
  plan: 'Produce a concise, actionable implementation plan with phases, files/components to change, edge cases, and verification steps.',
  diff: 'Produce a focused, reviewable unified diff or targeted code patch illustrating the exact changes required, followed by a brief verification checklist.',
  review: 'Produce a thorough technical review covering correctness risks, architectural trade-offs, security/budget implications, and recommended follow-ups.',
};

export function buildJiraPrompt(request: RemoteRunRequest): BuiltPrompt {
  const { issue, agent, deliverableStyle, instructions, workspacePath, effectiveCeilingUsd } =
    request;

  const systemLines = [
    `You are the SlopWatcher ${agent === 'claude' ? 'Claude' : 'Codex'} Agent assisting on Jira issue ${issue.issueKey}.`,
    'Stay strictly scoped to the provided Jira context and instructions.',
    DELIVERABLE_INSTRUCTIONS[deliverableStyle],
  ];

  if (effectiveCeilingUsd !== null) {
    systemLines.push(
      `Budget ceiling for this run: $${effectiveCeilingUsd.toFixed(4)} USD. Keep your response concise and high-signal.`
    );
  }

  const promptSections: string[] = [
    `# Jira Issue: ${issue.issueKey} (${issue.projectKey})`,
    `## Summary\n${issue.summary}`,
    `## Description\n${issue.description || '(no description provided)'}`,
  ];

  if (issue.acceptanceCriteria && issue.acceptanceCriteria.trim().length > 0) {
    promptSections.push(`## Acceptance Criteria\n${issue.acceptanceCriteria.trim()}`);
  }

  if (issue.comments && issue.comments.length > 0) {
    const formattedComments = issue.comments
      .map((c) => `- **${c.author}**${c.created ? ` (${c.created})` : ''}: ${c.body}`)
      .join('\n');
    promptSections.push(`## Comments\n${formattedComments}`);
  }

  if (workspacePath && workspacePath.trim().length > 0) {
    promptSections.push(
      `## Configured Repository Workspace\nPath: \`${workspacePath.trim()}\` (reference only; remote stateless run does not mount local disk directly unless provided).`
    );
  }

  if (instructions && instructions.trim().length > 0) {
    promptSections.push(`## Additional Instructions\n${instructions.trim()}`);
  }

  promptSections.push(
    `## Requested Deliverable Style\n${deliverableStyle}`
  );

  return {
    system: systemLines.join('\n'),
    prompt: promptSections.join('\n\n'),
  };
}
