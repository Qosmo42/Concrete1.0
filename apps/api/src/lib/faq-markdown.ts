import crypto from 'node:crypto';

export interface MarkdownTocItem {
  id: string;
  level: number;
  text: string;
}

export function escapeHtml(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineMarkdown(escapedLine: string): string {
  let out = escapedLine;
  // Inline code `code`
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold **text**
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Safe links [label](https://... or /...)
  out = out.replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/)[^\s)]+)\)/g, (_m, label: string, url: string) => {
    const safeUrl = url.replace(/"/g, '&quot;');
    const isExternal = safeUrl.startsWith('http://') || safeUrl.startsWith('https://');
    return isExternal
      ? `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`
      : `<a href="${safeUrl}">${label}</a>`;
  });
  return out;
}

/**
 * XSS-safe zero-dependency Markdown renderer with deterministic heading IDs, TOC extraction,
 * and code fence language metadata (`data-lang`).
 */
export function renderSafeMarkdownWithToc(markdown: string): {
  html: string;
  toc: MarkdownTocItem[];
} {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  const toc: MarkdownTocItem[] = [];
  let inUl = false;
  let inOl = false;
  let inCode = false;
  let codeLang = '';
  let codeLines: string[] = [];
  let headingSeq = 0;

  const closeLists = () => {
    if (inUl) {
      html.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      html.push('</ol>');
      inOl = false;
    }
  };

  const flushCode = () => {
    const safeLang = codeLang.replace(/[^a-zA-Z0-9_+-]/g, '').slice(0, 24);
    const langAttr = safeLang ? ` data-lang="${escapeHtml(safeLang)}"` : '';
    html.push(`<pre${langAttr}><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
    inCode = false;
    codeLang = '';
    codeLines = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      closeLists();
      if (!inCode) {
        inCode = true;
        codeLang = trimmed.slice(3).trim().split(/\s+/)[0] || '';
        codeLines = [];
      } else {
        flushCode();
      }
      continue;
    }

    if (inCode) {
      codeLines.push(rawLine);
      continue;
    }

    if (!trimmed) {
      closeLists();
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeLists();
      const level = Math.min(4, Math.max(2, hMatch[1].length));
      const rawText = hMatch[2].trim();
      headingSeq += 1;
      const anchorId = `sec-${headingSeq}`;
      if (level <= 3) {
        toc.push({
          id: anchorId,
          level,
          text: rawText.replace(/[`*]/g, '').trim(),
        });
      }
      html.push(`<h${level} id="${anchorId}">${renderInlineMarkdown(escapeHtml(rawText))}</h${level}>`);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      closeLists();
      html.push(`<blockquote>${renderInlineMarkdown(escapeHtml(trimmed.slice(2)))}</blockquote>`);
      continue;
    }

    // Unordered list (-, *, •)
    const ulMatch = trimmed.match(/^(?:[-*•])\s+(.+)$/);
    if (ulMatch) {
      if (inOl) {
        html.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        html.push('<ul>');
        inUl = true;
      }
      html.push(`<li>${renderInlineMarkdown(escapeHtml(ulMatch[1]))}</li>`);
      continue;
    }

    // Ordered list (1. )
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inUl) {
        html.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        html.push('<ol>');
        inOl = true;
      }
      html.push(`<li>${renderInlineMarkdown(escapeHtml(olMatch[1]))}</li>`);
      continue;
    }

    closeLists();
    html.push(`<p>${renderInlineMarkdown(escapeHtml(trimmed))}</p>`);
  }

  if (inCode) {
    flushCode();
  }
  closeLists();
  return { html: html.join('\n'), toc };
}

export function renderSafeMarkdownToHtml(markdown: string): string {
  return renderSafeMarkdownWithToc(markdown).html;
}

const SLUG_HINT_MAP: Array<[RegExp, string]> = [
  [/私有化|部署|独立部署|本地化/i, 'private-deployment'],
  [/多品牌|多站点|白标|独立域名/i, 'multi-site-whitelabel'],
  [/账单|超额|扣费|减免|计费/i, 'billing-overage-policy'],
  [/发票|专票|开票/i, 'vat-invoice-guide'],
  [/hmac|验签|签名|身份认证/i, 'hmac-sha256-auth'],
  [/429|限流|频控|速率/i, 'api-rate-limit-429'],
  [/spa|next\.?js|react|路由|上下文/i, 'spa-route-tracking'],
  [/跨域|白名单|cors|csp/i, 'cors-domain-whitelist'],
  [/物流|发货|顺丰|教材|订单/i, 'order-logistics-tracking'],
  [/退款|七天|无理由|售后/i, 'seven-day-refund-policy'],
  [/pdf|知识库|批量导入|文档/i, 'knowledge-base-batch-import'],
  [/版本|专业版|企业版|报价|收费/i, 'pricing-plans-comparison'],
];

export function buildSlugCandidate(input: string, preferredSlug?: string): string {
  const cleanPreferred = (preferredSlug || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  if (cleanPreferred && cleanPreferred.length >= 4) {
    return cleanPreferred;
  }

  const parts: string[] = [];
  for (const [regex, token] of SLUG_HINT_MAP) {
    if (regex.test(input) && !parts.includes(token)) {
      parts.push(token);
      if (parts.length >= 2) break;
    }
  }

  const asciiWords = input
    .toLowerCase()
    .match(/[a-z0-9]{2,}/g)
    ?.slice(0, 4);
  if (parts.length === 0 && asciiWords && asciiWords.length > 0) {
    parts.push(...asciiWords);
  }

  const hash = crypto.createHash('sha1').update(input).digest('hex').slice(0, 6);
  const base = parts.length > 0 ? `${parts.join('-')}-${hash}` : `faq-${hash}`;
  return base.slice(0, 72);
}

export function splitMarkdownIntoChunks(text: string, maxLen = 420): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  for (const para of paragraphs) {
    if (para.length <= maxLen) {
      chunks.push(para);
    } else {
      for (let i = 0; i < para.length; i += maxLen - 60) {
        chunks.push(para.slice(i, i + maxLen));
      }
    }
  }
  return chunks.length > 0 ? chunks : [text.trim()];
}
