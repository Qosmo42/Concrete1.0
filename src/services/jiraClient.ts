import type { JiraIssueContext } from '../shared/types';

export interface JiraUserProfile {
  accountId: string;
  displayName: string;
  emailAddress?: string;
}

export interface JiraUserPermissions {
  permissions: Record<string, boolean>;
}

/**
 * Abstraction over Jira Cloud REST API v3 calls so tests can inject a deterministic fake.
 */
export interface JiraClient {
  getIssueContext(issueKey: string): Promise<JiraIssueContext>;
  postIssueComment(issueKey: string, bodyText: string): Promise<{ commentId?: string }>;
  getCurrentUserPermissions(projectKey?: string): Promise<JiraUserPermissions>;
  getUserProfile(accountId: string): Promise<JiraUserProfile>;
}

interface AdfNode {
  type?: string;
  text?: string;
  content?: AdfNode[];
}

/**
 * Recursively converts Atlassian Document Format (ADF) JSON into readable plain text.
 */
export function adfToPlainText(node: unknown): string {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return '';
  const adf = node as AdfNode;
  if (adf.type === 'text' && typeof adf.text === 'string') {
    return adf.text;
  }
  if (adf.type === 'hardBreak') {
    return '\n';
  }
  const children = Array.isArray(adf.content) ? adf.content.map(adfToPlainText) : [];
  if (adf.type === 'paragraph' || adf.type === 'heading' || adf.type === 'blockquote') {
    return children.join('') + '\n';
  }
  if (adf.type === 'listItem') {
    return '- ' + children.join('').trim() + '\n';
  }
  if (adf.type === 'codeBlock') {
    return '```\n' + children.join('') + '\n```\n';
  }
  return children.join('');
}

type AdfMark = { type: 'strong' } | { type: 'code' };

interface AdfInlineNode {
  type: 'text';
  text: string;
  marks?: AdfMark[];
}

interface AdfBlockNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: Array<AdfInlineNode | AdfBlockNode>;
}

/**
 * Parses inline markdown (**bold** and `code`) into ADF text nodes with marks.
 */
function parseInlineMarkdown(line: string): AdfInlineNode[] {
  const nodes: AdfInlineNode[] = [];
  const pattern = /(\*\*([^*]+)\*\*|`([^`]+)`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: 'text', text: line.slice(lastIndex, match.index) });
    }
    if (match[2] !== undefined) {
      nodes.push({ type: 'text', text: match[2], marks: [{ type: 'strong' }] });
    } else if (match[3] !== undefined) {
      nodes.push({ type: 'text', text: match[3], marks: [{ type: 'code' }] });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push({ type: 'text', text: line.slice(lastIndex) });
  }

  return nodes.length > 0 ? nodes : [{ type: 'text', text: '' }];
}

/**
 * Converts markdown/plain text into valid Atlassian Document Format (ADF) v1.
 * Supports headings, fenced code blocks, bullet lists, ordered lists, **bold**, and `code`.
 */
export function plainTextToAdf(text: string): {
  version: 1;
  type: 'doc';
  content: AdfBlockNode[];
} {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const content: AdfBlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block (```lang ... ```)
    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_-]*)$/);
    if (fenceMatch) {
      const language = fenceMatch[1] || undefined;
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing fence
      content.push({
        type: 'codeBlock',
        ...(language ? { attrs: { language } } : {}),
        content: [{ type: 'text', text: codeLines.join('\n') }],
      });
      continue;
    }

    // Headings (# ... ######)
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      content.push({
        type: 'heading',
        attrs: { level },
        content: parseInlineMarkdown(headingMatch[2]),
      });
      i++;
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      content.push({ type: 'rule' });
      i++;
      continue;
    }

    // Bullet list (- or *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: AdfBlockNode[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        const itemText = lines[i].trim().replace(/^[-*]\s+/, '');
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: parseInlineMarkdown(itemText) }],
        });
        i++;
      }
      content.push({ type: 'bulletList', content: items });
      continue;
    }

    // Ordered list (1. ...)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: AdfBlockNode[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const itemText = lines[i].trim().replace(/^\d+\.\s+/, '');
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: parseInlineMarkdown(itemText) }],
        });
        i++;
      }
      content.push({ type: 'orderedList', content: items });
      continue;
    }

    // Paragraph (join contiguous plain lines)
    const paragraphLines: string[] = [];
    while (i < lines.length) {
      const candidate = lines[i].trim();
      if (
        !candidate ||
        /^```/.test(candidate) ||
        /^#{1,6}\s+/.test(candidate) ||
        /^---+$/.test(candidate) ||
        /^[-*]\s+/.test(candidate) ||
        /^\d+\.\s+/.test(candidate)
      ) {
        break;
      }
      paragraphLines.push(candidate);
      i++;
    }
    content.push({
      type: 'paragraph',
      content: parseInlineMarkdown(paragraphLines.join(' ')),
    });
  }

  if (content.length === 0) {
    content.push({
      type: 'paragraph',
      content: [{ type: 'text', text: '(empty)' }],
    });
  }

  return {
    version: 1,
    type: 'doc',
    content,
  };
}

interface JiraIssueResponse {
  id?: string;
  key: string;
  fields?: {
    project?: { key?: string };
    summary?: string;
    description?: unknown;
    comment?: {
      comments?: Array<{
        id?: string;
        author?: { displayName?: string };
        body?: unknown;
        created?: string;
      }>;
    };
  };
}

/**
 * Production JiraClient implementation backed by `@forge/api` (`asUser` / `asApp`).
 */
export function createForgeJiraClient(): JiraClient {
  return {
    async getIssueContext(issueKey: string): Promise<JiraIssueContext> {
      const api = await import('@forge/api');
      const { route } = api;
      const response = await api.default
        .asUser()
        .requestJira(
          route`/rest/api/3/issue/${issueKey}?fields=summary,description,comment,project`
        );

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(`Failed to fetch Jira issue ${issueKey} (HTTP ${response.status}): ${body}`);
      }

      const data = (await response.json()) as JiraIssueResponse;
      const fields = data.fields ?? {};
      const comments = (fields.comment?.comments ?? []).map((c) => ({
        id: c.id,
        author: c.author?.displayName ?? 'Unknown',
        body: adfToPlainText(c.body).trim(),
        created: c.created,
      }));

      return {
        issueKey: data.key ?? issueKey,
        issueId: data.id,
        projectKey: fields.project?.key ?? issueKey.split('-')[0] ?? '',
        summary: fields.summary ?? '',
        description: adfToPlainText(fields.description).trim(),
        comments,
      };
    },

    async postIssueComment(issueKey: string, bodyText: string): Promise<{ commentId?: string }> {
      const api = await import('@forge/api');
      const { route } = api;
      const response = await api.default
        .asApp()
        .requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            body: plainTextToAdf(bodyText),
          }),
        });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(`Failed to post comment on ${issueKey} (HTTP ${response.status}): ${body}`);
      }

      const data = (await response.json().catch(() => ({}))) as { id?: string };
      return { commentId: data.id };
    },

    async getCurrentUserPermissions(projectKey?: string): Promise<JiraUserPermissions> {
      const api = await import('@forge/api');
      const { route } = api;
      const query = projectKey
        ? route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=ADMINISTER,ADMINISTER_PROJECTS`
        : route`/rest/api/3/mypermissions?permissions=ADMINISTER,ADMINISTER_PROJECTS`;
      const response = await api.default.asUser().requestJira(query);

      if (!response.ok) {
        return { permissions: {} };
      }

      const data = (await response.json().catch(() => ({}))) as {
        permissions?: Record<string, { havePermission?: boolean }>;
      };
      const permissions: Record<string, boolean> = {};
      for (const [key, val] of Object.entries(data.permissions ?? {})) {
        permissions[key] = Boolean(val?.havePermission);
      }
      return { permissions };
    },

    async getUserProfile(accountId: string): Promise<JiraUserProfile> {
      const api = await import('@forge/api');
      const { route } = api;
      const response = await api.default
        .asUser()
        .requestJira(route`/rest/api/3/user?accountId=${accountId}`);

      if (!response.ok) {
        return { accountId, displayName: accountId };
      }

      const data = (await response.json().catch(() => ({}))) as {
        accountId?: string;
        displayName?: string;
        emailAddress?: string;
      };
      return {
        accountId: data.accountId ?? accountId,
        displayName: data.displayName ?? accountId,
        emailAddress: data.emailAddress,
      };
    },
  };
}
