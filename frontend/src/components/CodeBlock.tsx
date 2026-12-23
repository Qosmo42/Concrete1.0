import { useMemo, useState, type ReactNode } from "react";
import { Check, Copy, Download } from "lucide-react";
import { TOKEN_CLASS, prettyJson, tokenizeJson } from "../lib/json";
import { copyText, downloadText, mimeFor } from "../lib/download";
import { cx } from "./ui";

/** Render text as syntax-coloured JSON tokens. */
export function JsonHighlight({ text }: { text: string }): ReactNode {
  const tokens = useMemo(() => tokenizeJson(text), [text]);
  return (
    <>
      {tokens.map((token, index) =>
        token.type === "plain" ? (
          <span key={index}>{token.text}</span>
        ) : (
          <span key={index} className={TOKEN_CLASS[token.type]}>
            {token.text}
          </span>
        ),
      )}
    </>
  );
}

/** Read-only JSON block (already parsed or raw text). */
export function JsonBlock({
  value,
  text,
  className,
  maxHeight = "420px",
  emptyLabel = "No content",
}: {
  value?: unknown;
  text?: string;
  className?: string;
  maxHeight?: string;
  emptyLabel?: string;
}) {
  const source = text !== undefined ? text : value !== undefined && value !== null ? prettyJson(value) : "";
  if (!source) {
    return (
      <div className={cx("code-surface flex items-center justify-center p-6 text-[12.5px] text-mist-500", className)}>
        {emptyLabel}
      </div>
    );
  }
  return (
    <pre
      className={cx("code-surface scroll-thin m-0 overflow-auto p-4 whitespace-pre", className)}
      style={{ maxHeight }}
    >
      <code>
        <JsonHighlight text={source} />
      </code>
    </pre>
  );
}

/** Code block with a filename bar, copy and download actions. */
export function CodeBlock({
  code,
  filename,
  language,
  maxHeight = "520px",
  className,
  actions,
}: {
  code: string;
  filename?: string;
  language?: string;
  maxHeight?: string;
  className?: string;
  actions?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyText(code);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <div className={cx("overflow-hidden rounded-xl border border-ink-750/80 bg-ink-950/85", className)}>
      <div className="flex items-center justify-between gap-2 border-b border-ink-800/80 bg-ink-900/70 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2 font-mono text-[11.5px] text-mist-400">
          {filename ? <span className="truncate text-mist-200">{filename}</span> : null}
          {language ? <span className="badge shrink-0">{language}</span> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          <button type="button" className="btn btn-ghost btn-xs" onClick={handleCopy} aria-label="Copy to clipboard">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
          {filename ? (
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => downloadText(filename, code, mimeFor(filename))}
              aria-label={`Download ${filename}`}
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </button>
          ) : null}
        </div>
      </div>
      <pre className="scroll-thin m-0 overflow-auto p-4 font-mono text-[12.5px] leading-[1.65] whitespace-pre text-mist-200" style={{ maxHeight }}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
