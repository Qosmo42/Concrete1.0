import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { tokenizeCode } from '../lib/highlight';

interface CodeBlockProps {
  language: string;
  code: string;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard fallback ignored
    }
  };

  const tokens = tokenizeCode(code);

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/10 bg-[#0A0C10]">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/[0.08] bg-white/[0.03]">
        <span className="text-xs font-mono text-zinc-400">{language || 'code'}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="flex items-center gap-1.5 text-xs text-zinc-300 hover:text-amber-300 transition min-h-[28px] px-2 rounded cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-[13px] leading-relaxed font-mono text-zinc-200">
        <code>
          {tokens.map((t, idx) =>
            t.type === 'plain' ? (
              <React.Fragment key={idx}>{t.value}</React.Fragment>
            ) : (
              <span key={idx} className={`tok-${t.type}`}>
                {t.value}
              </span>
            )
          )}
        </code>
      </pre>
    </div>
  );
};

// Render inline bold, italic, inline code safely without dangerouslySetInnerHTML
function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={i} className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[0.88em] text-amber-200">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-zinc-50">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={i} className="italic text-zinc-200">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

interface MarkdownProps {
  content: string;
}

export const MarkdownRenderer: React.FC<MarkdownProps> = ({ content }) => {
  // Split fenced code blocks
  const segments = content.split(/(```[\w+-]*\n[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-[15px] leading-relaxed text-zinc-200 break-words">
      {segments.map((seg, idx) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const inner = seg.slice(3, -3);
          const firstNl = inner.indexOf('\n');
          const lang = firstNl > -1 ? inner.slice(0, firstNl).trim() : '';
          const code = firstNl > -1 ? inner.slice(firstNl + 1) : inner;
          return <CodeBlock key={idx} language={lang} code={code} />;
        }

        const lines = seg.split('\n');
        return (
          <div key={idx} className="space-y-1.5">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lIdx} className="h-1" />;
              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={lIdx} className="text-[15px] font-semibold text-zinc-50 pt-2">
                    {renderInline(trimmed.slice(4))}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h3 key={lIdx} className="text-base font-semibold text-zinc-50 pt-2">
                    {renderInline(trimmed.slice(3))}
                  </h3>
                );
              }
              if (trimmed.startsWith('# ')) {
                return (
                  <h2 key={lIdx} className="text-lg font-semibold text-zinc-50 pt-2">
                    {renderInline(trimmed.slice(2))}
                  </h2>
                );
              }
              if (/^[-*•]\s+/.test(trimmed)) {
                return (
                  <div key={lIdx} className="flex gap-2.5 pl-1">
                    <span className="text-amber-400 select-none mt-0.5">·</span>
                    <span className="flex-1">{renderInline(trimmed.replace(/^[-*•]\s+/, ''))}</span>
                  </div>
                );
              }
              if (/^\d+\.\s+/.test(trimmed)) {
                const m = /^(\d+\.)\s+(.*)$/.exec(trimmed);
                if (m) {
                  return (
                    <div key={lIdx} className="flex gap-2 pl-1">
                      <span className="text-amber-400 font-mono text-sm tabular-nums shrink-0 mt-0.5">{m[1]}</span>
                      <span className="flex-1">{renderInline(m[2])}</span>
                    </div>
                  );
                }
              }
              return <p key={lIdx}>{renderInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
};
