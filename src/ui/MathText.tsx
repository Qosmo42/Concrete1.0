/**
 * CircuitLoft — Genuine KaTeX Mathematical Typesetting Component (Phase 8)
 *
 * Parses mixed bilingual (Persian RTL / English LTR) engineering strings via
 * `parseMathSegments()` and renders inline `$...$`, display `$$...$$`, and
 * auto-detected engineering subscripts/powers (`V_1`, `V_out`, `R_eq`, `I_max`,
 * `A_OL`, `f_c`, `10^{-3}`) using KaTeX with strict LTR bidi isolation so
 * formulas render like a real university electronics textbook inside RTL prose!
 */

import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { parseMathSegments } from '../core/mathFormat';

const MAX_CACHE_ENTRIES = 600;
const katexHtmlCache = new Map<string, string>();

function renderKatexHtml(latex: string, displayMode: boolean): string {
  const key = `${displayMode ? 'D' : 'I'}:${latex}`;
  const cached = katexHtmlCache.get(key);
  if (cached !== undefined) return cached;

  let html: string;
  try {
    html = katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
    });
  } catch {
    html = latex
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  if (katexHtmlCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = katexHtmlCache.keys().next().value;
    if (oldestKey !== undefined) {
      katexHtmlCache.delete(oldestKey);
    }
  }
  katexHtmlCache.set(key, html);
  return html;
}

export interface MathTextProps {
  text: string;
  className?: string;
  /** Optional: render the entire string directly as KaTeX LaTeX */
  asFormula?: boolean;
  /** Used with `asFormula` to render in centered displayMode */
  displayMode?: boolean;
}

const MathTextInner: React.FC<MathTextProps> = ({
  text,
  className,
  asFormula = false,
  displayMode = false,
}) => {
  const rendered = useMemo(() => {
    if (!text) return null;

    if (asFormula) {
      const cleaned = text.trim().replace(/^\$\$|\$\$$/g, '').replace(/^\$|\$$/g, '').trim();
      const html = renderKatexHtml(cleaned, displayMode);
      if (displayMode) {
        return (
          <div
            dir="ltr"
            className={`vc-math-block eng-ltr ${className ?? ''}`.trim()}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      }
      return (
        <span
          dir="ltr"
          className={`vc-math-inline eng-ltr ${className ?? ''}`.trim()}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }

    const segments = parseMathSegments(text);
    if (segments.length === 0) return null;
    if (segments.length === 1 && segments[0].kind === 'text') {
      return className ? <span className={className}>{segments[0].content}</span> : segments[0].content;
    }

    const nodes = segments.map((seg, idx) => {
      if (seg.kind === 'text') {
        return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
      }
      if (seg.kind === 'display-math') {
        return (
          <div
            key={idx}
            dir="ltr"
            className="vc-math-block eng-ltr"
            dangerouslySetInnerHTML={{ __html: renderKatexHtml(seg.content, true) }}
          />
        );
      }
      return (
        <span
          key={idx}
          dir="ltr"
          className="vc-math-inline eng-ltr"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(seg.content, false) }}
        />
      );
    });

    return className ? <span className={className}>{nodes}</span> : <>{nodes}</>;
  }, [text, className, asFormula, displayMode]);

  return <>{rendered}</>;
};

export const MathText = React.memo(MathTextInner);
