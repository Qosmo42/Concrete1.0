import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils.ts';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'outline';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-[#E11D2E] text-white hover:bg-[#C81726] shadow-[0_6px_20px_-6px_rgba(225,29,46,0.55)]',
      secondary: 'bg-white text-[#0B0B0F] hover:bg-zinc-200',
      outline:
        'bg-transparent border border-white/15 text-white hover:border-white/35 hover:bg-white/[0.05]',
      ghost: 'bg-transparent text-zinc-300 hover:text-white hover:bg-white/[0.06]',
    };

    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'h-9 px-3.5 text-xs',
      md: 'h-11 px-5 text-sm',
      lg: 'h-12 px-7 text-sm',
      icon: 'h-10 w-10 p-0',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap shrink-0 transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E11D2E]',
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full h-11 rounded-lg bg-[#0E0E14] border border-white/12 px-3.5 text-sm text-white placeholder:text-zinc-500 transition-colors focus-visible:outline-none focus-visible:border-[#E11D2E] focus-visible:ring-1 focus-visible:ring-[#E11D2E]/50 disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-lg bg-[#0E0E14] border border-white/12 p-3.5 text-sm text-white placeholder:text-zinc-500 transition-colors focus-visible:outline-none focus-visible:border-[#E11D2E] focus-visible:ring-1 focus-visible:ring-[#E11D2E]/50 disabled:opacity-50 resize-y',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <div className="relative w-full">
    <select
      ref={ref}
      className={cn(
        'w-full h-11 appearance-none rounded-lg bg-[#0E0E14] border border-white/12 pl-3.5 pr-9 text-sm text-white transition-colors focus-visible:outline-none focus-visible:border-[#E11D2E] focus-visible:ring-1 focus-visible:ring-[#E11D2E]/50 cursor-pointer',
        className,
      )}
      {...props}
    >
      {children}
    </select>
    <ChevronDown
      aria-hidden="true"
      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400"
    />
  </div>
));
Select.displayName = 'Select';

export function Label({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn('block text-xs font-medium text-zinc-300 mb-1.5', className)}
      {...props}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn('animate-pulse rounded-lg bg-white/[0.06]', className)}
      aria-hidden="true"
    />
  );
}

export function GlassCard({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn('glass-panel rounded-xl', className)}>{children}</div>;
}

export interface AccordionItemData {
  id: string;
  question: string;
  answer: string;
}

export function Accordion({
  items,
  defaultOpenId,
}: {
  items: AccordionItemData[];
  defaultOpenId?: string;
}) {
  const [openId, setOpenId] = React.useState<string | null>(defaultOpenId ?? items[0]?.id ?? null);

  return (
    <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
      {items.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div key={item.id}>
            <button
              type="button"
              onClick={() => setOpenId(isOpen ? null : item.id)}
              aria-expanded={isOpen}
              className="w-full py-5 flex items-center justify-between gap-6 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E11D2E] rounded"
            >
              <span className="font-display text-base sm:text-lg font-medium text-white group-hover:text-zinc-200 transition-colors">
                {item.question}
              </span>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  'h-5 w-5 text-zinc-400 shrink-0 transition-transform duration-200',
                  isOpen && 'rotate-180 text-[#E11D2E]',
                )}
              />
            </button>
            <div
              className={cn(
                'grid transition-[grid-template-rows,opacity] duration-200 ease-out',
                isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
              )}
            >
              <div className="overflow-hidden">
                <p className="pb-5 pr-8 text-sm leading-relaxed text-zinc-400 max-w-3xl">
                  {item.answer}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
