import React from 'react';
import { Link } from 'react-router-dom';
import { classNames } from '../../utils/helpers';

const VARIANTS = {
  primary:
    'bg-forest text-white hover:bg-forest-600 active:bg-forest-800 shadow-soft hover:shadow-elevated',
  peach:
    'bg-peach text-forest-900 hover:bg-peach-500 hover:text-white shadow-glow font-semibold',
  secondary:
    'bg-white text-forest border border-forest/15 hover:border-forest/35 hover:bg-forest-50 shadow-sm',
  ghost:
    'bg-transparent text-charcoal-600 hover:text-forest hover:bg-forest-50',
  sage:
    'bg-sage-100 text-forest hover:bg-sage-200',
  white:
    'bg-white text-forest hover:bg-cream-200 shadow-elevated',
  'outline-light':
    'bg-white/10 text-white border border-white/30 hover:bg-white/20 backdrop-blur-md',
  danger:
    'bg-red-50 text-red-700 hover:bg-red-100 border border-red-200',
};

const SIZES = {
  sm: 'px-3.5 py-2 text-xs gap-1.5 rounded-full',
  md: 'px-5 py-2.5 text-sm gap-2 rounded-full',
  lg: 'px-7 py-3.5 text-sm md:text-base gap-2.5 rounded-full',
  icon: 'h-10 w-10 rounded-full justify-center p-0',
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  to,
  href,
  type = 'button',
  loading = false,
  disabled = false,
  ...props
}) {
  const classes = classNames(
    'inline-flex items-center justify-center font-medium transition-all duration-200 ease-out select-none whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 active:scale-[0.98]',
    VARIANTS[variant] || VARIANTS.primary,
    SIZES[size] || SIZES.md,
    className
  );

  const inner = (
    <>
      {loading && (
        <span
          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      )}
      {children}
    </>
  );

  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {inner}
      </Link>
    );
  }

  if (href) {
    return (
      <a href={href} className={classes} {...props}>
        {inner}
      </a>
    );
  }

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={classes}
      {...props}
    >
      {inner}
    </button>
  );
}
