import React from 'react';
import Button from './Button';

export default function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  actionTo,
  className = '',
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center rounded-3xl border border-dashed border-sage-300 bg-white/80 px-6 py-16 ${className}`}
    >
      {Icon && (
        <div className="h-16 w-16 rounded-2xl bg-sage-100 text-forest flex items-center justify-center mb-5 shadow-sm">
          <Icon className="h-8 w-8" strokeWidth={1.75} />
        </div>
      )}
      <h3 className="font-display text-xl font-bold text-charcoal mb-2">{title}</h3>
      {description && (
        <p className="text-sm text-charcoal-400 max-w-md mb-6 leading-relaxed">
          {description}
        </p>
      )}
      {actionLabel && (actionTo ? (
        <Button to={actionTo} variant="primary">{actionLabel}</Button>
      ) : (
        <Button onClick={onAction} variant="primary">{actionLabel}</Button>
      ))}
    </div>
  );
}
