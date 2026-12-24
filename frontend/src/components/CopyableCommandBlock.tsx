import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';

interface CopyableCommandBlockProps {
  command: string;
  label?: string;
}

export const CopyableCommandBlock: React.FC<CopyableCommandBlockProps> = ({
  command,
  label = 'Terminal command',
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(command);
      } else {
        const ta = document.createElement('textarea');
        ta.value = command;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="cmd-block">
      <div className="cmd-block-header">
        <span className="cmd-block-label">
          <Terminal size={12} aria-hidden="true" />
          <span>{label}</span>
        </span>
        <button
          type="button"
          className={`btn btn-ghost btn-sm cmd-copy-btn ${copied ? 'cmd-copy-btn-copied' : ''}`}
          onClick={handleCopy}
          aria-label={`Copy ${label}`}
        >
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="cmd-block-pre mono">
        <code>{command}</code>
      </pre>
    </div>
  );
};

