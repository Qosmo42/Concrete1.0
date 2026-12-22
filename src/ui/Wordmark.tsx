import { brand } from '@/brand/brand'

/** Logo de texto con desfase de impresión CMYK. */
export function Wordmark({ className = '', offset = 0.035 }: { className?: string; offset?: number }) {
  return (
    <span className={`misprint display ${className}`} aria-label={brand.name} role="img">
      <span aria-hidden="true" style={{ color: 'var(--color-cyan)', transform: `translate(${offset}em, ${offset * 0.6}em)` }}>
        {brand.name}
      </span>
      <span aria-hidden="true" style={{ color: 'var(--color-magenta)', transform: `translate(${-offset * 0.7}em, ${-offset * 0.4}em)` }}>
        {brand.name}
      </span>
      <span aria-hidden="true" style={{ color: 'var(--color-yellow)', transform: `translate(${offset * 0.3}em, ${-offset * 0.8}em)` }}>
        {brand.name}
      </span>
      <span aria-hidden="true" style={{ position: 'relative', mixBlendMode: 'normal' }}>
        {brand.name}
      </span>
    </span>
  )
}
