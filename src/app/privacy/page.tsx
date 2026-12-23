import { Metadata } from 'next';
import Link from 'next/link';

import BreadcrumbSchema from '@/components/BreadcrumbSchema';
import { BRAND_NAME, SITE_DOMAIN, SITE_URL } from '@/lib/constants';

const PAGE_URL = `${SITE_URL}/privacy`;
const TITLE = `Privacy Policy | ${BRAND_NAME}`;
const DESCRIPTION = `How ${BRAND_NAME} (${SITE_DOMAIN}) collects, uses and protects your information, including cookies, payments data and your data rights. Services are for adults 18+ only.`;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: ['VH777 privacy policy', 'privacy', 'data protection', 'user privacy', 'cookies'],
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    siteName: BRAND_NAME,
    type: 'website',
    images: [{ url: `${SITE_URL}/feature/og-image.webp`, alt: `${BRAND_NAME} privacy policy` }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
  alternates: { canonical: PAGE_URL },
  robots: { index: true, follow: true },
};

const personalData = [
  'Mobile phone number (for account registration and OTP)',
  'Device information (model, operating system, identifiers)',
  'IP address and approximate location',
  'JazzCash / EasyPaisa or bank details you provide for transactions',
  'Transaction history, Transaction IDs (TID) and payment references',
  'Gameplay activity and account statistics',
];

const usageData = [
  'Games and features you use, and time spent',
  'Deposits and withdrawals made through JazzCash, EasyPaisa or bank',
  'Bonuses and rewards claimed',
  'Performance data and crash reports',
  'Referral and invitation activity',
  'Pages viewed and downloads clicked on this website',
];

const uses = [
  `To provide and maintain the ${BRAND_NAME} service and this website`,
  'To verify identity, confirm age (18+) and prevent fraud or abuse',
  'To process deposits and withdrawals and match TIDs to accounts',
  'To notify you about changes, updates or account activity',
  'To provide customer support in the app Message Center',
  'To send offers or notices you have agreed to receive',
  'To monitor fair play and keep the service secure',
  'To comply with legal obligations in Pakistan',
];

const security = [
  'Encrypted connections (SSL/TLS) for data in transit',
  'Access controls and authentication for systems that hold personal data',
  'Your JazzCash / EasyPaisa PIN is entered only in the wallet app and is never requested by us',
  'Monitoring and updates to address security issues',
];

const rights = [
  ['Access', 'Request a copy of the personal data we hold about you'],
  ['Correction', 'Ask us to fix inaccurate or incomplete information'],
  ['Deletion', 'Request deletion of your account and data, subject to legal limits'],
  ['Objection', 'Object to certain types of processing'],
  ['Portability', 'Ask for your data in a structured format where applicable'],
  ['Withdraw consent', 'Withdraw consent for optional processing at any time'],
];

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc pl-6 space-y-2 text-muted">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export default function PrivacyPolicyPage() {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    url: PAGE_URL,
    name: TITLE,
    description: DESCRIPTION,
    publisher: { '@type': 'Organization', name: BRAND_NAME, url: SITE_URL },
  };

  return (
    <div className="min-h-screen bg-primary py-12 px-4">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'Privacy Policy', url: PAGE_URL },
        ]}
      />
      <div className="container mx-auto">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <h1 className="text-4xl md:text-5xl font-bold mb-6 text-ink">Privacy Policy</h1>
            <p className="text-lg text-muted">Last Updated: November 26, 2026</p>
          </div>

          <div className="bg-secondary rounded-2xl shadow-xl p-8 md:p-12">
            <div className="max-w-none">
              <div className="bg-[#eef8df] border-l-4 border-accent rounded-r-lg p-6 mb-8">
                <h2 className="text-2xl font-bold mb-4 text-ink">Introduction</h2>
                <p className="text-muted mb-4">
                  <Link href="/" className="text-accent hover:underline font-semibold">
                    {BRAND_NAME}
                  </Link>{' '}
                  (&quot;we&quot;, &quot;our&quot; or &quot;us&quot;) respects your privacy. This Privacy
                  Policy explains how we collect, use, disclose and safeguard information when you visit{' '}
                  <a href={SITE_URL} className="text-accent hover:underline">
                    {SITE_DOMAIN}
                  </a>{' '}
                  or use the {BRAND_NAME} app (together, the &quot;Service&quot;).
                </p>
                <p className="text-muted">
                  Please read this policy carefully. By using the Service you confirm that you have read
                  and understood it.
                </p>
              </div>

              <div className="bg-red-900/20 border-l-4 border-red-500 rounded-r-lg p-6 mb-8">
                <h2 className="text-2xl font-bold mb-3 text-ink">Age Restriction (18+)</h2>
                <p className="text-muted mb-3">
                  <strong className="text-ink">Important:</strong> {BRAND_NAME} is intended only for
                  adults aged 18 or older. We do not knowingly collect personal information from anyone
                  under 18.
                </p>
                <p className="text-muted">
                  If you are a parent or guardian and believe a minor has provided us with personal
                  information, contact us at{' '}
                  <Link href="/contact-us" className="text-accent hover:underline">Contact Us</Link>{' '}
                  and we will take steps to remove it.
                </p>
              </div>

              <h2 className="text-3xl font-bold mt-12 mb-6 text-ink">Information We Collect</h2>
              <div className="bg-secondary rounded-xl p-6 mb-6">
                <h3 className="text-2xl font-semibold mb-4 text-accent">Personal Data</h3>
                <p className="text-muted mb-4">
                  When you use the Service we may collect personally identifiable information such as:
                </p>
                <BulletList items={personalData} />
              </div>
              <div className="bg-secondary rounded-xl p-6 mb-8">
                <h3 className="text-2xl font-semibold mb-4 text-accent">Usage Data</h3>
                <p className="text-muted mb-4">
                  We may also collect information about how the Service is accessed and used, including:
                </p>
                <BulletList items={usageData} />
              </div>

              <h2 className="text-3xl font-bold mt-12 mb-6 text-ink">How We Use Your Information</h2>
              <div className="bg-secondary rounded-xl p-6 mb-8">
                <BulletList items={uses} />
              </div>

              <h2 className="text-3xl font-bold mt-12 mb-6 text-ink">Payment Information</h2>
              <div className="bg-secondary rounded-xl p-6 mb-8">
                <p className="text-muted mb-4">
                  When you deposit or withdraw using JazzCash, EasyPaisa or bank transfer, payments are
                  handled by those providers under their own terms and privacy policies. We keep only the
                  information needed to credit your account, process withdrawals, resolve disputes and
                  prevent fraud, such as amounts, times, account references and TIDs.
                </p>
                <p className="text-muted">
                  We never ask for your wallet PIN, OTP or password. If someone claiming to be from{' '}
                  {BRAND_NAME} asks for them, do not respond and report it via the in-app Message Center or our Contact Us page.
                </p>
              </div>

              <h2 className="text-3xl font-bold mt-12 mb-6 text-ink">Disclosure of Data</h2>
              <div className="bg-secondary rounded-xl p-6 mb-6">
                <h3 className="text-2xl font-semibold mb-4 text-accent">Legal Requirements</h3>
                <p className="text-muted">
                  We may disclose personal data if required by law or in response to valid requests from
                  public authorities in Pakistan, such as a court or government agency.
                </p>
              </div>
              <div className="bg-secondary rounded-xl p-6 mb-8">
                <h3 className="text-2xl font-semibold mb-4 text-accent">Service Providers</h3>
                <p className="text-muted mb-4">We may share limited data with:</p>
                <BulletList
                  items={[
                    'Payment providers (JazzCash, EasyPaisa, banks) to process transactions',
                    'Analytics tools that help us understand and improve performance',
                    'Support and security tools that help us assist you and prevent abuse',
                  ]}
                />
                <p className="text-muted mt-4">
                  We do not sell your personal information.
                </p>
              </div>

              <h2 className="text-3xl font-bold mt-12 mb-6 text-ink">Data Security</h2>
              <div className="bg-secondary rounded-xl p-6 mb-8">
                <p className="text-muted mb-4">
                  We use reasonable measures to protect your information, including:
                </p>
                <BulletList items={security} />
                <p className="text-muted mt-4">
                  No method of transmission or storage is 100% secure, so we cannot guarantee absolute
                  security. Protect your own account by using a strong password and never sharing
                  credentials.
                </p>
              </div>

              <h2 className="text-3xl font-bold mt-12 mb-6 text-ink">Your Data Protection Rights</h2>
              <div className="bg-secondary rounded-xl p-6 mb-8">
                <p className="text-muted mb-4">Depending on applicable law, you may have the right to:</p>
                <ul className="list-disc pl-6 space-y-2 text-muted">
                  {rights.map(([title, text]) => (
                    <li key={title}>
                      <strong className="text-ink">{title}:</strong> {text}
                    </li>
                  ))}
                </ul>
                <p className="text-muted mt-4">
                  To exercise any of these rights, visit{' '}
                  <Link href="/contact-us" className="text-accent hover:underline">Contact Us</Link>
                  .
                </p>
              </div>

              <h2 className="text-3xl font-bold mt-12 mb-6 text-ink">Cookies and Tracking</h2>
              <div className="bg-secondary rounded-xl p-6 mb-8">
                <p className="text-muted mb-4">
                  We use cookies and similar technologies to keep the website working, remember
                  preferences and understand traffic. Cookies are small files that may include an
                  anonymous identifier.
                </p>
                <p className="text-muted">
                  You can set your browser to refuse cookies or to alert you when one is sent. Some parts of
                  the Service may not work properly if you do.
                </p>
              </div>

              <h2 className="text-3xl font-bold mt-12 mb-6 text-ink">External Links</h2>
              <div className="bg-secondary rounded-xl p-6 mb-8">
                <p className="text-muted">
                  Our website links to the official {BRAND_NAME} app page and other third-party sites. We
                  are not responsible for the privacy practices of those sites, so please review their
                  policies. See also our{' '}
                  <Link href="/disclaimer" className="text-accent hover:underline">
                    disclaimer
                  </Link>
                  .
                </p>
              </div>

              <h2 className="text-3xl font-bold mt-12 mb-6 text-ink">Changes to This Privacy Policy</h2>
              <div className="bg-secondary rounded-xl p-6 mb-8">
                <p className="text-muted mb-4">
                  We may update this policy from time to time for legal, regulatory or operational reasons.
                  When we do, we will:
                </p>
                <BulletList
                  items={[
                    'Post the updated policy on this page',
                    'Update the "Last Updated" date at the top',
                    'Give additional notice where a change is significant',
                  ]}
                />
                <p className="text-muted mt-4">
                  Changes are effective when posted. Please review this page periodically.
                </p>
              </div>

              <h2 className="text-3xl font-bold mt-12 mb-6 text-ink">Contact Us</h2>
              <div className="bg-accent/10 border-l-4 border-accent rounded-r-lg p-6 mb-4">
                <p className="text-muted mb-4">
                  Questions or requests about this Privacy Policy or our data practices? Contact us:
                </p>
                <ul className="space-y-3 text-muted">
                  <li>
                    <strong className="text-ink mr-2">Email:</strong>
                    <Link href="/contact-us" className="text-accent hover:underline">Contact Us</Link>
                  </li>
                  <li>
                    <strong className="text-ink mr-2">Website:</strong>
                    <a href={SITE_URL} className="text-accent hover:underline">
                      {SITE_DOMAIN}
                    </a>
                  </li>
                  <li>
                    <strong className="text-ink mr-2">Support:</strong>
                    <Link href="/contact-us" className="text-accent hover:underline">
                      Visit the Contact Us page
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="bg-secondary rounded-xl p-6 mt-8 text-center">
                <p className="text-muted text-sm mb-4">
                  By using {BRAND_NAME}, you consent to this Privacy Policy. Services are for adults 18+
                  only.
                </p>
                <p className="text-muted text-sm">© 2026 {BRAND_NAME}. All rights reserved.</p>
              </div>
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
