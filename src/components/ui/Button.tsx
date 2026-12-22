import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface BaseProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
  className?: string;
}

type ButtonProps = BaseProps &
  ButtonHTMLAttributes<HTMLButtonElement> & {
    href?: undefined;
  };

type AnchorButtonProps = BaseProps &
  AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
  };

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-brand-600 text-white shadow-[0_10px_24px_-12px_rgba(234,88,12,0.75)] hover:bg-brand-700 active:bg-brand-800 focus-visible:ring-brand-500',
  secondary:
    'bg-ink-900 text-cream-50 hover:bg-ink-800 active:bg-black focus-visible:ring-ink-700',
  outline:
    'bg-white text-ink-900 border border-cream-300 hover:border-brand-300 hover:bg-brand-50/70 focus-visible:ring-brand-400',
  ghost:
    'bg-transparent text-ink-700 hover:text-brand-700 hover:bg-brand-50/80 focus-visible:ring-brand-400',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'px-4 py-2 text-sm',
  md: 'px-5 py-2.5 text-sm',
  lg: 'px-6 py-3.5 text-base',
};

const baseClasses =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-cream-100 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed';

export function Button(props: ButtonProps | AnchorButtonProps) {
  const { variant = 'primary', size = 'md', className = '', children } = props;
  const combined = `${baseClasses} ${variantClasses[variant]} ${sizeClasses[size]} ${className}`;

  if (typeof props.href === 'string') {
    const { href, variant: _v, size: _s, className: _c, children: _ch, ...rest } = props;
    return (
      <a href={href} className={combined} {...rest}>
        {children}
      </a>
    );
  }

  const { variant: _v, size: _s, className: _c, children: _ch, type = 'button', ...rest } = props;
  return (
    <button type={type} className={combined} {...rest}>
      {children}
    </button>
  );
}
