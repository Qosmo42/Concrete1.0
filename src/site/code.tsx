import { Copy } from 'lucide-react';

import { DoKey } from './controls';

/** Comments step back, and a colour shows itself beside its code. */
const PARTS = /(\/\*[\s\S]*?\*\/|<!--.*?-->|(?<![:\w])\/\/.*|#[0-9a-f]{6}\b)/;

export function Code({ text, label, name }: { text: string; label: string; name?: string }) {
  return (
    <div className="code">
      <div className="code-head">
        <span>{name}</span>
        <DoKey
          small
          icon={<Copy aria-hidden />}
          act={() => navigator.clipboard.writeText(text)}
          done="Copied"
          failed="The browser blocked the copy"
        >
          Copy
        </DoKey>
      </div>
      <pre tabIndex={0} role="region" aria-label={label}>
        <code>
          {text.split(PARTS).map((part, i) =>
            i % 2 === 0 ? (
              part
            ) : part[0] === '#' ? (
              <span key={i}>
                <i className="dot" style={{ background: part }} />
                {part}
              </span>
            ) : (
              <span key={i} className="aside">
                {part}
              </span>
            ),
          )}
        </code>
      </pre>
    </div>
  );
}
