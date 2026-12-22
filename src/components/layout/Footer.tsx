import { NAV_ITEMS } from '@/data/landing';
import { Container } from '@/components/ui';

export function Footer() {
  return (
    <footer className="border-t border-cream-300/80 bg-cream-200/70 py-12">
      <Container>
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600">
                <svg className="h-4 w-4" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                  <path d="M14 34h36c0 10.493-8.059 19-18 19S14 44.493 14 34Z" fill="#FFF8F1" />
                  <path
                    d="M22 23c0-3.2 2.6-4.8 2.6-7.6M32 21.5c0-3.8 2.6-5.4 2.6-8.6M42 23c0-3.2 2.6-4.8 2.6-7.6"
                    stroke="#FED7AA"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span className="font-display text-base font-extrabold tracking-tight text-ink-900">
                Campus<span className="text-brand-600">Bite</span> AI
              </span>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-ink-500">
              A modern, responsive frontend foundation for campus meal discovery. Designed for future backend API, AI, and Swiggy MCP integration.
            </p>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-700">Explore</h3>
            <ul className="space-y-2">
              {NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    className="text-sm text-ink-500 transition-colors hover:text-brand-700"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-700">Transparency Note</h3>
            <p className="text-sm leading-relaxed text-ink-500">
              This build contains the initial UI foundation only. No live Swiggy integration, backend endpoints, customer metrics, or ordering flows are active yet.
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-cream-300/90 pt-6 text-xs text-ink-500 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} CampusBite AI. Frontend Foundation.</p>
          <p>React · TypeScript · Vite · Tailwind CSS</p>
        </div>
      </Container>
    </footer>
  );
}
