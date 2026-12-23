import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import BreadcrumbSchema from '@/components/BreadcrumbSchema';
import { BRAND_NAME, SITE_URL, SUPPORT_EMAIL } from '@/lib/constants';

const PAGE_URL = `${SITE_URL}/contact-us`;
const TITLE = `Contact ${BRAND_NAME} Support | Help & Questions`;
const DESCRIPTION = `Contact the ${BRAND_NAME} guide at ${SUPPORT_EMAIL} for help with this website, deposits, withdrawals, login or privacy questions. Adults 18+ only.`;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: [
    'contact VH777',
    'VH777 support',
    'VH777 help',
    'VH777 deposit support',
    'VH777 withdrawal support',
  ],
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    siteName: BRAND_NAME,
    type: 'website',
    images: [{ url: `${SITE_URL}/VH777-game-message-center.webp`, alt: `${BRAND_NAME} support` }],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: [`${SITE_URL}/VH777-game-message-center.webp`],
  },
  alternates: { canonical: PAGE_URL },
  robots: { index: true, follow: true },
};

const helpLinks = [
  {
    title: 'Deposit Help',
    text: 'EasyPaisa QR, JazzCash, PK wallet and delayed credit.',
    href: '/deposit-money-in-vh777',
    cta: 'Deposit Guide',
  },
  {
    title: 'Withdraw Help',
    text: 'Requirements, delays and scam warnings.',
    href: '/withdraw-money-from-vh777',
    cta: 'Withdraw Guide',
  },
  {
    title: 'Privacy Policy',
    text: 'How we handle your information.',
    href: '/privacy',
    cta: 'Read Policy',
  },
];

const includeList = [
  'Your registered +92 mobile number (never your password, PIN or OTP)',
  'A short description of the problem',
  'For payments: amount, date and time, method and the Transaction ID (TID)',
  'A screenshot of the receipt or error message',
];

export default function Contact() {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'ContactPage',
    url: PAGE_URL,
    name: TITLE,
    mainEntity: {
      '@type': 'Organization',
      name: BRAND_NAME,
      url: SITE_URL,
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'Customer Support',
        email: SUPPORT_EMAIL,
        url: PAGE_URL,
        areaServed: 'PK',
        availableLanguage: ['English', 'Urdu'],
      },
    },
  };

  return (
    <div className="min-h-screen bg-primary py-12 px-4">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'Contact Us', url: PAGE_URL },
        ]}
      />
      <div className="container mx-auto">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <h1 className="text-4xl md:text-5xl font-bold mb-6 text-ink">Contact VH777</h1>
            <p className="text-lg text-muted">We&apos;re here to help.</p>
          </div>

          <div className="bg-secondary rounded-2xl shadow-xl p-8 md:p-12 mb-8">
            <p className="text-lg text-muted leading-relaxed mb-8">
              Have a question about{' '}
              <Link href="/" className="text-accent hover:underline font-semibold">
                {BRAND_NAME}
              </Link>
              , our guides, the{' '}
              <Link href="/privacy" className="text-accent hover:underline font-semibold">
                privacy policy
              </Link>{' '}
              or{' '}
              <Link href="/about-us" className="text-accent hover:underline font-semibold">
                this site
              </Link>
              ? Email us or use the in-app Message Center for account and payment issues. Use the guides
              below for step-by-step help.
            </p>

            <div className="grid md:grid-cols-3 gap-6 items-center">
              <div className="relative w-40 h-72 mx-auto rounded-xl overflow-hidden border border-line">
                <Image
                  src="/VH777-game-message-center.webp"
                  alt={`${BRAND_NAME} support screen`}
                  fill
                  sizes="160px"
                  className="object-cover object-top"
                />
              </div>
              <div className="md:col-span-2 bg-secondary rounded-xl p-8 border-2 border-accent/50">
                <div className="flex items-center justify-center mb-4">
                  <svg
                    className="w-14 h-14 text-accent"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                    />
                  </svg>
                </div>
                <h2 className="text-2xl md:text-3xl font-bold text-center mb-3 text-ink">Email Us</h2>
                <p className="text-center mb-5 text-muted">
                  Send your question or issue to our support team.
                </p>
                <div className="text-center">
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="inline-flex items-center justify-center bg-accent hover:bg-accent/90 text-ink font-bold py-3 px-6 rounded-full text-base md:text-lg transition-all duration-300 shadow-lg hover:shadow-xl break-all"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-secondary rounded-2xl shadow-xl p-8 mb-8">
            <h2 className="text-2xl font-bold text-ink mb-4">What to include in your email</h2>
            <ul className="list-disc pl-6 space-y-2 text-muted">
              {includeList.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div className="bg-red-900/20 border-l-4 border-red-500 rounded-r-lg p-4 mt-6">
              <p className="text-muted text-sm leading-relaxed">
                <strong className="text-ink">Beware of impostors:</strong> we will never ask for your PIN,
                OTP or password, and we will never ask you to pay a &quot;release fee&quot; to a private
                number. Our only official support email is {SUPPORT_EMAIL}.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            {helpLinks.map((item) => (
              <div
                key={item.title}
                className="bg-secondary rounded-xl shadow-lg p-6 text-center border border-line hover:border-accent transition-colors"
              >
                <h3 className="text-xl font-bold mb-2 text-ink">{item.title}</h3>
                <p className="text-muted mb-4">{item.text}</p>
                <Link href={item.href} className="text-accent hover:underline font-semibold">
                  {item.cta} →
                </Link>
              </div>
            ))}
          </div>

          <p className="text-center text-gray-500 text-sm">
            {BRAND_NAME} is for adults aged 18+. If gaming is affecting your life, please take a break and
            seek support.
          </p>
        </div>
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
      />
    </div>
  );
}
