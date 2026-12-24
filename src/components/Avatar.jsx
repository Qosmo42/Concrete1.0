import React from 'react';
import { getInitials, classNames } from '../utils/helpers';

export default function Avatar({ src, name = 'Volunteer', size = 'md', className = '' }) {
  const sizes = {
    xs: 'h-5 w-5 text-[9px]',
    sm: 'h-7 w-7 text-[10px]',
    md: 'h-10 w-10 text-xs',
    lg: 'h-14 w-14 text-base',
    xl: 'h-20 w-20 text-xl', 
  };

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={classNames(
          'rounded-full object-cover object-top shrink-0',
          sizes[size] || sizes.md,
          className
        )}
      />
    );
  }

  return (
    <span
      aria-label={name}
      className={classNames(
        'rounded-full shrink-0 inline-flex items-center justify-center font-display font-bold text-white bg-gradient-to-br from-forest to-sage-500 select-none',
        sizes[size] || sizes.md,
        className
      )}
    >
      {getInitials(name)}
    </span>
  ); 
}
