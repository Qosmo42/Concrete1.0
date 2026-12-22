import type { ComponentChildren } from 'preact';

const INLINE_PATTERN = /(`[^`]+`|\*\*[^*]+\*\*)/g;

export function RichText({ text }: { text: string }) {
  const parts = text.split(INLINE_PATTERN);
  const nodes: ComponentChildren[] = parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="mx-0.5 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[0.86em] text-text"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-text">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });

  return <>{nodes}</>;
}
