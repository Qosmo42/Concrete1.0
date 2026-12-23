import Link from 'next/link';
import { BRAND_NAME, DOWNLOAD_APP_URL, ROUTES } from '@/lib/constants';

export default function StickyActions() {
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-secondary/95 px-3 pt-2 backdrop-blur-md"
      style={{ paddingBottom: 'max(0.6rem, env(safe-area-inset-bottom))' }}
    >
      <div className="mx-auto flex max-w-lg items-center gap-2">
        <Link
          href={ROUTES.register}
          className="inline-flex h-12 flex-1 items-center justify-center rounded-xl border border-accent/70 bg-secondary px-4 text-sm font-bold uppercase tracking-wide text-ink hover:border-accent hover:text-accent"
        >
          Register
        </Link>
        <a
          href={DOWNLOAD_APP_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Play ${BRAND_NAME}`}
          className="download-btn inline-flex h-12 flex-1 items-center justify-center rounded-xl px-4 text-sm font-bold uppercase tracking-wide text-[#0a1f1c]"
        >
          Play
        </a>
      </div>
    </div>
  );
}
