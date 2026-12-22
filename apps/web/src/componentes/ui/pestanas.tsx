import * as Tabs from '@radix-ui/react-tabs';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/clases';

/** Pestañas con subrayado de marca (Runs / Threads / Evaluators de la referencia). */
export const Pestanas = Tabs.Root;

export function ListaPestanas({ className, ...p }: ComponentProps<typeof Tabs.List>) {
  return <Tabs.List className={cn('flex gap-6 border-b border-linea px-1', className)} {...p} />;
}

export function Pestana({ className, ...p }: ComponentProps<typeof Tabs.Trigger>) {
  return (
    <Tabs.Trigger
      className={cn(
        '-mb-px relative inline-flex h-11 items-center text-sm text-tinta-suave transition-colors hover:text-tinta focus-visible:outline-principal-texto',
        "data-[state=active]:text-tinta data-[state=active]:after:absolute data-[state=active]:after:inset-x-0 data-[state=active]:after:bottom-0 data-[state=active]:after:h-0.5 data-[state=active]:after:bg-principal data-[state=active]:after:content-['']",
        className,
      )}
      {...p}
    />
  );
}

export function PanelPestana({ className, ...p }: ComponentProps<typeof Tabs.Content>) {
  return <Tabs.Content className={cn('pt-4', className)} {...p} />;
}
