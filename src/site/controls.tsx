'use client';

import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { Check, TriangleAlert, X } from 'lucide-react';

export function Fader({
  label,
  value,
  range,
  unit = '',
  onChange,
}: {
  label: string;
  value: number;
  range: readonly [number, number, number];
  unit?: string;
  onChange: (value: number) => void;
}) {
  const [low, high, step] = range;
  return (
    <label className="fader">
      <span>{label}</span>
      <output>
        {value}
        {unit}
      </output>
      <input
        type="range"
        min={low}
        max={high}
        step={step}
        value={value}
        aria-valuetext={`${value}${unit}`}
        style={{ '--at': (value - low) / (high - low) } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

/** A fader that can also move by itself. While it is `live` it shows what `ref` was last called with, and only it draws again. */
export function LiveFader({
  ref,
  live,
  value,
  ...rest
}: ComponentProps<typeof Fader> & { ref: Ref<(value: number) => void>; live: boolean }) {
  const [now, setNow] = useState(value);
  useImperativeHandle(ref, () => setNow, []);
  return <Fader {...rest} value={live ? now : value} />;
}

export function Switch<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  /** An option with an icon shows only that, and its label becomes its name. */
  options: readonly { value: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const at = options.findIndex((option) => option.value === value);
  return (
    <div
      className="switch"
      role="group"
      aria-label={label}
      data-none={at < 0}
      style={{ '--count': options.length, '--at': Math.max(at, 0) } as CSSProperties}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          aria-label={option.icon ? option.label : undefined}
          data-tip={option.icon ? option.label : undefined}
          onClick={() => onChange(option.value)}
        >
          {option.icon ?? option.label}
        </button>
      ))}
    </div>
  );
}

export function Well({
  label,
  value,
  off,
  onChange,
}: {
  label: string;
  value: string;
  /** Not seen in the picture right now. It still answers. */
  off?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="well" data-off={off}>
      <input type="color" value={value} onChange={(event) => onChange(event.target.value)} />
      <span>{label}</span>
    </label>
  );
}

/**
 * A key that does something and says how it went: its icon turns into a check, or a warning if it failed.
 * A job that tells how far it is shows that on the key, and a second press stops it.
 */
export function DoKey({
  icon,
  children,
  act,
  done,
  failed,
  main,
  small,
  tip,
  note,
}: {
  icon: ReactNode;
  children?: ReactNode;
  /** `tell` takes how much is done, 0 to 1. */
  act: (tell: (part: number) => void, signal: AbortSignal) => Promise<void>;
  /** What a screen reader hears. */
  done: string;
  failed: string;
  main?: boolean;
  small?: boolean;
  /** The name of a key that shows only an icon. */
  tip?: string;
  /** What a key with words on it will do, in a few more words. */
  note?: string;
}) {
  const [state, setState] = useState<'rest' | 'busy' | 'done' | 'failed'>('rest');
  const [percent, setPercent] = useState<number | null>(null);
  const timer = useRef(0);
  const job = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      job.current?.abort();
    },
    [],
  );
  const stoppable = percent !== null;

  const press = async (event: MouseEvent) => {
    if (state === 'busy') {
      // The second half of a double click is not a change of mind.
      if (event.detail < 2) job.current?.abort();
      return;
    }
    window.clearTimeout(timer.current);
    const { signal } = (job.current = new AbortController());
    setState('busy');
    try {
      await act((part) => setPercent(Math.floor(part * 100)), signal);
      setState('done');
    } catch {
      setState(signal.aborted ? 'rest' : 'failed');
    }
    setPercent(null);
    timer.current = window.setTimeout(() => setState('rest'), 1600);
  };

  return (
    <>
      <button
        type="button"
        className="key"
        data-main={main}
        data-size={small ? 'small' : undefined}
        data-tip={tip ?? (stoppable ? 'Cancel' : note)}
        aria-label={tip}
        aria-description={stoppable ? undefined : note}
        aria-busy={state === 'busy'}
        disabled={state === 'busy' && !stoppable}
        onClick={press}
      >
        <span className="key-icon" key={stoppable ? 'stop' : state === 'busy' ? 'rest' : state}>
          {stoppable ? (
            <X aria-hidden />
          ) : state === 'done' ? (
            <Check aria-hidden />
          ) : state === 'failed' ? (
            <TriangleAlert aria-hidden />
          ) : (
            icon
          )}
        </span>
        {stoppable ? (
          <>
            <span className="sr">Cancel</span>
            <span className="key-part" aria-hidden>
              {percent}%
            </span>
          </>
        ) : (
          children
        )}
      </button>
      <span className="sr" role="status">
        {/* Every quarter is news enough to hear. */}
        {stoppable ? `${percent - (percent % 25)}% done` : state === 'done' ? done : state === 'failed' ? failed : ''}
      </span>
    </>
  );
}
