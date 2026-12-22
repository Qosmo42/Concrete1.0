import { cn } from '../lib/clases';

/** Reemplazo mínimo del `buttonVariants` de shadcn que usan los componentes de Kokonut UI. */
export const buttonVariants = ({ variant }: { variant?: 'outline' | 'default' } = {}) =>
  cn(
    'inline-flex items-center justify-center gap-2 text-sm font-medium transition-colors',
    variant === 'outline'
      ? 'border border-zinc-200 bg-white hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900'
      : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-50 dark:text-zinc-900',
  );
