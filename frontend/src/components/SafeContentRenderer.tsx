import React, { Component, useCallback, useMemo, useState } from 'react';
import Markdown, { Components, UrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, ExternalLink, ImageOff, ShieldAlert, ShieldCheck } from 'lucide-react';

interface SafeContentRendererProps {
  content: string;
  mode?: 'markdown' | 'plain';
  showModeHint?: boolean;
  className?: string;
}

const DISALLOWED_ELEMENTS: ReadonlyArray<string> = [
  'script',
  'style',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'svg',
  'math',
  'form',
  'button',
  'textarea',
  'select',
  'audio',
  'video',
  'source',
  'track',
  'link',
  'meta',
  'base',
];

/**
 * Strict HTTP/HTTPS URL validator defeating whitespace/control-char obfuscation,
 * protocol-relative URLs, embedded credentials, and unsafe protocols
 * (javascript:, data:, file:, vbscript:, blob:, etc.).
 */
export function sanitizeSafeHttpUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  // Strip ASCII control chars, whitespace, and invisible bidi/zero-width chars used to obfuscate schemes
  const compact = rawUrl.replace(/[\u0000-\u0020\u007f-\u009f\u200b-\u200f\u202a-\u202e\ufeff]/g, '');
  if (!compact || compact.startsWith('//')) return null;

  // Reject any explicit non-http/https scheme early
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(compact);
  if (!schemeMatch) return null;
  const scheme = schemeMatch[1].toLowerCase();
  if (scheme !== 'http' && scheme !== 'https') return null;

  try {
    const parsed = new URL(compact);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

const safeUrlTransform: UrlTransform = (url, key) => {
  // Never allow automatic remote media/image loading
  if (key === 'src' || key === 'poster' || key === 'cite' || key === 'action' || key === 'formAction') {
    return '';
  }
  if (key === 'href') {
    return sanitizeSafeHttpUrl(url) ?? '';
  }
  return '';
};

function extractPlainText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractPlainText).join('');
  if (React.isValidElement(node)) {
    return extractPlainText((node.props as { children?: React.ReactNode }).children);
  }
  return '';
}

const CodeBlockWithCopy: React.FC<{ language: string; codeText: string }> = ({ language, codeText }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    // Strictly copies displayed plain text only — never evaluates or executes code
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(codeText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = codeText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }, [codeText]);

  return (
    <div className="md-codeblock" data-testid="md-codeblock">
      <div className="md-codeblock-header">
        <span className="md-codeblock-lang mono">{language || 'text'}</span>
        <button
          type="button"
          className={`btn btn-ghost btn-sm md-copy-btn ${copied ? 'md-copy-btn-copied' : ''}`}
          onClick={handleCopy}
          aria-label={`Copy ${language || 'code'} snippet`}
        >
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <span className="skip-link" aria-live="polite">
        {copied ? 'Code snippet copied to clipboard' : ''}
      </span>
      <pre className="md-pre">
        <code className="mono">{codeText}</code>
      </pre>
    </div>
  );
};

interface BoundaryProps {
  fallbackText: string;
  children: React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

class MarkdownErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: BoundaryProps): void {
    if (prevProps.fallbackText !== this.props.fallbackText && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="md-fallback" role="status">
          <div className="md-fallback-notice">
            <ShieldAlert size={13} aria-hidden="true" />
            <span>Markdown rendering fell back to escaped plain text.</span>
          </div>
          <div className="break-anywhere" style={{ whiteSpace: 'pre-wrap' }}>
            {this.props.fallbackText}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const markdownComponents: Components = {
  a({ href, children }) {
    const safeHref = sanitizeSafeHttpUrl(href);
    if (!safeHref) {
      return (
        <span className="md-blocked-link" title="Unsafe link protocol blocked" data-blocked-link="true">
          <span>{children}</span>
          <span className="md-blocked-tag">[blocked link]</span>
        </span>
      );
    }
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="md-link"
      >
        <span>{children}</span>
        <ExternalLink size={11} aria-hidden="true" style={{ flexShrink: 0 }} />
      </a>
    );
  },

  img({ alt }) {
    // Strictly block automatic remote image loading and tracking pixels
    const label = alt && alt.trim() ? `: ${alt.trim()}` : '';
    return (
      <span className="md-blocked-media" role="note" data-blocked-image="true">
        <ImageOff size={12} aria-hidden="true" />
        <span>[Remote image blocked{label}]</span>
      </span>
    );
  },

  input({ type, checked }) {
    // Render GFM task-list checkboxes as strictly non-interactive visual indicators
    if (type === 'checkbox') {
      return (
        <span
          role="img"
          aria-label={checked ? 'Completed task item' : 'Incomplete task item'}
          className={`md-task-box ${checked ? 'md-task-box-checked' : ''}`}
          data-task-checked={checked ? 'true' : 'false'}
        >
          {checked ? '✓' : ''}
        </span>
      );
    }
    return null;
  },

  pre({ children }) {
    // Extract language class and raw text from child <code> element cleanly
    const childArray = React.Children.toArray(children);
    const firstChild = childArray[0];
    let language = 'text';
    let codeText = '';
    if (React.isValidElement(firstChild)) {
      const props = firstChild.props as { className?: string; children?: React.ReactNode };
      const match = /language-([a-zA-Z0-9_+-]+)/.exec(props.className || '');
      if (match) {
        language = match[1].toLowerCase();
      }
      codeText = extractPlainText(props.children).replace(/\n$/, '');
    } else {
      codeText = extractPlainText(children).replace(/\n$/, '');
    }
    return <CodeBlockWithCopy language={language} codeText={codeText} />;
  },

  code({ children, className }) {
    return <code className={`md-inline-code mono ${className || ''}`}>{children}</code>;
  },

  table({ children }) {
    return (
      <div className="md-table-wrap">
        <table className="md-table">{children}</table>
      </div>
    );
  },
};

const REMARK_PLUGINS = [remarkGfm];

/**
 * Safe untrusted content renderer powered by pinned `react-markdown@10.1.0` + `remark-gfm@4.0.1`.
 *
 * Security invariants:
 * - `skipHtml={true}`, zero `rehype-raw`, zero `dangerouslySetInnerHTML`.
 * - Disallows executable/embedded HTML tags (`script`, `iframe`, `svg`, `form`, `button`, etc.).
 * - Strict HTTP/HTTPS link validation (rejects javascript:, data:, file:, vbscript:, obfuscated schemes).
 * - Blocks all automatic remote image loading (never renders `<img>`).
 * - Non-interactive GFM task list markers.
 * - Copy-code controls copy displayed text only, never executing code.
 * - Automatic escaped plain-text fallback via React ErrorBoundary.
 */
export const SafeContentRenderer: React.FC<SafeContentRendererProps> = React.memo(
  ({ content, mode = 'markdown', showModeHint = false, className = '' }) => {
    const safeText = useMemo(() => (typeof content === 'string' ? content : String(content ?? '')), [content]);

    if (mode === 'plain') {
      return (
        <div className={className} style={{ minWidth: 0 }}>
          <div
            className="break-anywhere"
            style={{
              whiteSpace: 'pre-wrap',
              fontSize: 'var(--fs-sm)',
              lineHeight: 1.55,
              color: 'var(--text-primary)',
            }}
          >
            {safeText}
          </div>
        </div>
      );
    }

    return (
      <div className={`md-root ${className}`} style={{ minWidth: 0 }}>
        <MarkdownErrorBoundary fallbackText={safeText}>
          <div className="md-prose">
            <Markdown
              skipHtml
              remarkPlugins={REMARK_PLUGINS}
              disallowedElements={DISALLOWED_ELEMENTS}
              urlTransform={safeUrlTransform}
              components={markdownComponents}
            >
              {safeText}
            </Markdown>
          </div>
        </MarkdownErrorBoundary>
        {showModeHint && (
          <div className="md-mode-hint">
            <ShieldCheck size={12} aria-hidden="true" />
            <span>Safe Markdown (GFM • skipHtml • remote media blocked)</span>
          </div>
        )}
      </div>
    );
  }
);

SafeContentRenderer.displayName = 'SafeContentRenderer';
