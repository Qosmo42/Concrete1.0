import type { Metadata } from 'next';
import Link from 'next/link';

import BreadcrumbSchema from '@/components/BreadcrumbSchema';
import { BRAND_NAME, SITE_DOMAIN, SITE_URL } from '@/lib/constants';

const PAGE_URL = `${SITE_URL}/disclaimer`;
const TITLE = `Disclaimer | ${BRAND_NAME} Legal & Responsible Gaming Notice`;
const DESCRIPTION = `Important legal and responsible gaming information for ${BRAND_NAME} (${SITE_DOMAIN}). Real-money gaming involves risk. Adults 18+ only. Check your local laws.`;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: [
    'VH777 disclaimer',
    'legal disclaimer',
    'responsible gaming',
    'gaming risk warning',
    'VH777 18+',
  ],
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    siteName: BRAND_NAME,
    type: 'website',
    images: [{ url: `${SITE_URL}/feature/og-image.webp`, alt: `${BRAND_NAME} disclaimer` }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
  alternates: { canonical: PAGE_URL },
  robots: { index: true, follow: true },
};

const responsibleTips = [
  'Verify the laws that apply to you before using any gaming platform',
  'Set a budget before you play and never exceed it',
  'Never chase losses or borrow money to play',
  'Take regular breaks and stop when it is no longer fun',
  'Never share your PIN, OTP or password with anyone',
  'Seek professional help if gaming is affecting your finances, work or relationships',
];

export default function Disclaimer() {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    publisher: { '@type': 'Organization', name: BRAND_NAME, url: SITE_URL },
  };

  return (
    <div className="min-h-screen bg-primary py-12 px-4">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'Disclaimer', url: PAGE_URL },
        ]}
      />
      <div className="container mx-auto">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <h1 className="text-4xl md:text-5xl font-bold mb-6 text-ink">Disclaimer</h1>
            <p className="text-lg text-muted">
              Please read this disclaimer carefully before using our website
            </p>
          </div>

          <div className="bg-secondary rounded-2xl shadow-xl p-8 md:p-12">
            <div className="bg-[#eef8df] border-l-4 border-accent p-6 mb-8 rounded-r-lg">
              <div className="flex items-start">
                <svg
                  className="w-6 h-6 text-accent mr-3 flex-shrink-0 mt-1"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                    clipRule="evenodd"
                  />
                </svg>
                <div>
                  <h2 className="text-xl font-bold text-accent mb-2">18+ Only. Important Notice</h2>
                  <p className="text-muted mb-0">
                    {BRAND_NAME} is for adults aged 18 and over. By using this website you agree to the
                    terms below.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-6 text-muted">
              <p className="text-lg leading-relaxed">
                The information on this website ({SITE_DOMAIN}) about{' '}
                <Link href="/" className="text-accent hover:underline font-semibold">
                  {BRAND_NAME}
                </Link>{' '}
                is provided for <strong>general informational purposes only</strong>. We are an
                independent guide site. We do not operate the {BRAND_NAME} app, hold player funds or process
                payments, and we do not encourage anyone to gamble.
              </p>

              <div className="bg-secondary rounded-xl p-6 border border-accent">
                <h2 className="text-2xl font-bold mb-4 text-ink">Important Warnings</h2>
                <ul className="space-y-3 text-muted">
                  <li className="flex items-start">
                    <span className="text-accent mr-2 font-bold">•</span>
                    <span>
                      {BRAND_NAME} may involve <strong>real money</strong>. You can lose money, and
                      winnings are never guaranteed.
                    </span>
                  </li>
                  <li className="flex items-start">
                    <span className="text-accent mr-2 font-bold">•</span>
                    <span>
                      Online gaming rules in Pakistan can be complex and may change. You are responsible
                      for knowing and following your <strong>local laws and regulations</strong>.
                    </span>
                  </li>
                  <li className="flex items-start">
                    <span className="text-accent mr-2 font-bold">•</span>
                    <span>
                      Bonuses, VIP rewards and offers carry wagering, expiry and eligibility rules set by
                      the app. They are not free cash.
                    </span>
                  </li>
                  <li className="flex items-start">
                    <span className="text-accent mr-2 font-bold">•</span>
                    <span>
                      App features, limits, fees and payment options can change at any time. Always
                      confirm current details inside the official app.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="bg-secondary rounded-xl p-6 border border-red-500/40">
                <h2 className="text-2xl font-bold mb-4 text-red-700">No Liability</h2>
                <p className="text-muted leading-relaxed mb-0">
                  We are <strong>not responsible</strong> for any loss, damage or legal issue resulting
                  from your use of the {BRAND_NAME} app or any third-party platform, payment provider or
                  link mentioned on this site. Content is provided &quot;as is&quot; without warranties of
                  accuracy or completeness.
                </p>
              </div>

              <div className="bg-secondary rounded-xl p-6 border border-line">
                <h2 className="text-2xl font-bold mb-4 text-ink">Responsible Gaming</h2>
                <p className="text-muted leading-relaxed mb-4">
                  Any action you take based on our content is <strong>strictly at your own risk</strong>.
                  We encourage every reader to:
                </p>
                <ul className="space-y-2 text-muted">
                  {responsibleTips.map((tip) => (
                    <li key={tip} className="flex items-start">
                      <span className="text-accent mr-2">✓</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-secondary rounded-xl p-6 border border-line">
                <h2 className="text-2xl font-bold mb-4 text-ink">Scams and Fake Apps</h2>
                <p className="text-muted leading-relaxed mb-0">
                  Scammers impersonate gaming apps and support teams. Never pay a &quot;release fee&quot;
                  or &quot;tax&quot; to withdraw, never install an APK sent by a stranger, and only trust
                  the official download link on this site. See our{' '}
                  <Link href="/withdraw-money-from-vh777" className="text-accent hover:underline">
                    withdraw guide
                  </Link>{' '}
                  and{' '}
                  <Link href="/blog/is-vh777-real-or-fake" className="text-accent hover:underline">
                    safety guide
                  </Link>
                  .
                </p>
              </div>

              <div className="bg-secondary rounded-xl p-6 border border-line">
                <h2 className="text-2xl font-bold mb-4 text-ink">Trademarks &amp; Third Parties</h2>
                <p className="text-muted leading-relaxed mb-0">
                  All product names, logos and trademarks, including JazzCash, EasyPaisa and BlueStacks,
                  belong to their respective owners. Mentioning them does not imply endorsement or
                  partnership. Third-party links are provided for convenience and we do not control their
                  content.
                </p>
              </div>
            </div>

            <div className="mt-12 p-6 bg-secondary rounded-xl border-2 border-accent">
              <h2 className="text-2xl font-bold mb-4 text-ink">Questions?</h2>
              <p className="text-muted mb-4">
                If you have questions about this disclaimer, visit our contact page.
              </p>
              <Link
                href="/contact-us"
                className="inline-block bg-accent hover:bg-accent/90 text-ink font-bold py-3 px-6 rounded-full transition-all duration-300 shadow-lg hover:shadow-xl transform hover:scale-105"
              >
                Contact Us
              </Link>
            </div>
          </div>
        </div>
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
      />
    </div>
  );
}
