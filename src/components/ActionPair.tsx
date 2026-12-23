import Link from 'next/link';
import { BRAND_NAME, DOWNLOAD_APP_URL, ROUTES } from '@/lib/constants';

type ActionPairProps = {
  className?: string;
  align?: 'center' | 'start';
};

export default function ActionPair({ className = '', align = 'center' }: ActionPairProps) {
  return (
    <div
      className={`${align === 'center' ? 'mx-auto' : ''} flex w-full max-w-sm items-stretch gap-3 ${className}`}
    >
      <Link
        href={ROUTES.register}
        className="inline-flex h-12 flex-1 items-center justify-center rounded-2xl border border-accent/70 bg-secondary px-4 text-sm font-bold tracking-wide text-ink hover:border-accent hover:text-accent"
      >
        Register
      </Link>
      <a
        href={DOWNLOAD_APP_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Play ${BRAND_NAME}`}
        className="download-btn inline-flex h-12 flex-1 items-center justify-center rounded-2xl px-4 text-sm font-bold tracking-wide text-[#0a1f1c]"
      >
        Play
      </a>
    </div>
  );
}
