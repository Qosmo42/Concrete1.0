import { useCounter } from '../../../hooks/useCounter';

export function Counter({ value, prefix = '', suffix = '', label, shouldStart }) {
  const count = useCounter(value, shouldStart);

  return (
    <div className="flex flex-col items-center text-center">
      <span className="font-heading text-3xl font-bold tabular-nums text-accent sm:text-4xl">
        {prefix}
        {count.toLocaleString()}
        {suffix}
      </span>
      <span className="mt-1.5 text-xs font-medium uppercase tracking-wider text-text-muted sm:text-sm">
        {label}
      </span>
    </div>
  );
}
