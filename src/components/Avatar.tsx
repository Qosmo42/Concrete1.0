import { useState } from 'react';

export function Avatar({
  src,
  name,
  size = 'md',
}: {
  src?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const [failed, setFailed] = useState(false);
  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
      ? 'w-12 h-12 text-base'
      : size === 'xl'
      ? 'w-16 h-16 text-xl'
      : 'w-10 h-10 text-sm';

  const initials = (name || '?')
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dims} rounded-full object-cover object-top shrink-0 border border-slate-200 dark:border-slate-700`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-full shrink-0 flex items-center justify-center font-semibold bg-[#102a43] text-white dark:bg-sky-900 dark:text-sky-100 select-none`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}
