import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Icon } from './Icon';

interface SheetProps {
  title?: string;
  onClose: () => void;
  children: ComponentChildren;
  full?: boolean;
  class?: string;
}

export function Sheet({ title, onClose, children, full = false, class: className }: SheetProps) {
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  return (
    <div
      class="sheet-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeRef.current();
      }}
    >
      <section
        ref={panelRef}
        class={`sheet ${full ? 'sheet-full' : ''} ${className ?? ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title ?? 'Диалог'}
        tabIndex={-1}
      >
        <div class="sheet-handle" aria-hidden="true" />
        {title && (
          <header class="sheet-head">
            <h2>{title}</h2>
            <button type="button" class="icon-btn" onClick={() => closeRef.current()} aria-label="Закрыть">
              <Icon name="x" size={22} />
            </button>
          </header>
        )}
        <div class="sheet-body">{children}</div>
      </section>
    </div>
  );
}
