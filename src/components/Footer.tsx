import Image from 'next/image';
import Link from 'next/link';
import ActionPair from '@/components/ActionPair';
import { BRAND_NAME, HEADER_LOGO_PATH, ROUTES, SITE_DOMAIN } from '@/lib/constants';

export default function Footer() {
  return (
    <footer className="bg-secondary text-ink pt-8 pb-2 px-4 md:px-8 border-t border-line relative z-20">
      <div className="container mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div>
            <Link href="/" className="mb-4 inline-flex items-center" aria-label={BRAND_NAME}>
              <span className="inline-flex items-center rounded-lg bg-[#07140f] px-2 py-1">
                <Image
                  src={HEADER_LOGO_PATH}
                  alt={BRAND_NAME}
                  width={132}
                  height={40}
                  className="h-9 w-auto"
                  unoptimized
                />
              </span>
            </Link>
            <p className="text-sm text-muted mb-4">
              {BRAND_NAME} guide for Pakistan: APK download, register, login, EasyPaisa, JazzCash and
              PK wallet payments. Adults 18+ only. Play responsibly.
            </p>
          </div>

          <div>
            <h3 className="text-lg font-semibold mb-4 text-accent">Quick Links</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href="/" className="text-muted hover:text-accent transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link href={ROUTES.download} className="text-muted hover:text-accent transition-colors">
                  Download VH777
                </Link>
              </li>
              <li>
                <Link href={ROUTES.register} className="text-muted hover:text-accent transition-colors">
                  VH777 Register
                </Link>
              </li>
              <li>
                <Link href={ROUTES.login} className="text-muted hover:text-accent transition-colors">
                  VH777 Login
                </Link>
              </li>
              <li>
                <Link href="/blog" className="text-muted hover:text-accent transition-colors">
                  Blog
                </Link>
              </li>
              <li>
                <Link href="/about-us" className="text-muted hover:text-accent transition-colors">
                  About Us
                </Link>
              </li>
              <li>
                <Link href="/contact-us" className="text-muted hover:text-accent transition-colors">
                  Contact Us
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-lg font-semibold mb-4 text-accent">Resources</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href={ROUTES.deposit} className="text-muted hover:text-accent transition-colors">
                  Deposit Guide
                </Link>
              </li>
              <li>
                <Link href={ROUTES.withdraw} className="text-muted hover:text-accent transition-colors">
                  Withdraw Guide
                </Link>
              </li>
              <li>
                <Link href={ROUTES.bonus} className="text-muted hover:text-accent transition-colors">
                  Bonus & Referral
                </Link>
              </li>
              <li>
                <Link href={ROUTES.review} className="text-muted hover:text-accent transition-colors">
                  VH777 Review
                </Link>
              </li>
              <li>
                <Link href={ROUTES.safety} className="text-muted hover:text-accent transition-colors">
                  Real or Fake
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="text-muted hover:text-accent transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/disclaimer" className="text-muted hover:text-accent transition-colors">
                  Disclaimer
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-lg font-semibold mb-4 text-accent">Open VH777</h3>
            <p className="text-sm text-muted mb-4">
              Register or play from this guide. Adults 18+ only.
            </p>
            <div className="flex flex-col gap-3 items-start">
              <ActionPair align="start" className="max-w-none" />
              <Link
                href={ROUTES.download}
                className="inline-flex w-fit items-center justify-center px-4 py-2 rounded-full border border-line text-sm text-ink font-semibold hover:border-accent hover:text-accent transition-colors"
              >
                Installation Guide
              </Link>
            </div>
          </div>
        </div>

        <div className="border-t border-line mt-8 pt-4 pb-3 text-center text-sm text-muted">
          <p className="mb-0">
            © 2026 {BRAND_NAME}. All rights reserved. |{' '}
            <Link href="/" className="hover:text-accent">
              {SITE_DOMAIN}
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
