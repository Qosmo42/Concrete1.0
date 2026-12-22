import Link from "next/link";
import type { ReactElement, ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { fileAnchor, highlight } from "@/lib/builder/content";
import { fileStepMap, STEPS } from "@/lib/builder/steps";
import CopyButton from "./CopyButton";

const fileSteps = fileStepMap();

/** Map links inside chapters (../minillm/x.py, 04-tokenizer.md) to pages of this site. */
function mapHref(href: string): { href: string; internal: boolean } {
  if (/^https?:\/\//.test(href)) return { href, internal: false };
  if (href === "README.md") return { href: "/model-builder/chapters", internal: true };
  const chapter = href.match(/^(\d\d-[\w-]+)\.md(#.*)?$/);
  if (chapter) return { href: `/model-builder/chapters/${chapter[1]}${chapter[2] ?? ""}`, internal: true };
  const repoPath = href.replace(/^(\.\.\/)+/, "").replace(/#.*$/, "");
  const step = fileSteps.get(repoPath);
  if (step) return { href: `/model-builder/${STEPS[step - 1].slug}#${fileAnchor(repoPath)}`, internal: true };
  if (href.startsWith("#")) return { href, internal: true };
  return { href: "/model-builder", internal: true }; // a folder or other project path
}

async function Pre({ children }: { children?: ReactNode }) {
  const codeEl = children as ReactElement<{ className?: string; children?: ReactNode }>;
  const text = String(codeEl?.props?.children ?? "").replace(/\n$/, "");
  const lang = codeEl?.props?.className?.replace("language-", "");
  if (!lang) {
    // Plain fences are ASCII diagrams: keep them exactly as drawn.
    return <pre className="md-diagram">{text}</pre>;
  }
  const html = await highlight(text, lang === "sh" ? "bash" : lang);
  return (
    <div className="md-code relative">
      <div className="absolute right-2 top-2 z-10">
        <CopyButton text={text} />
      </div>
      <div className="builder-code" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

export default function Markdown({ source }: { source: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: Pre as never,
          a: ({ href = "", children }) => {
            const m = mapHref(href);
            return m.internal ? (
              <Link href={m.href}>{children}</Link>
            ) : (
              <a href={m.href} target="_blank" rel="noreferrer">
                {children}
              </a>
            );
          },
          table: ({ children }) => (
            <div className="md-table">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}
