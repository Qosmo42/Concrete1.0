import { useReveal } from '../hooks/useReveal';

export default function SectionHeader({ eyebrow, title, subtitle }) {
  const { ref, isVisible } = useReveal();

  return (
    <header ref={ref} className={`section-header reveal ${isVisible ? 'is-visible' : ''}`}>
      <span className="section-eyebrow">{eyebrow}</span>
      <h2 className="section-title">{title}</h2>
      {subtitle ? <p className="section-subtitle">{subtitle}</p> : null}
    </header>
  );
}
