import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import BreadcrumbSchema from '@/components/BreadcrumbSchema';
import {
  BRAND_NAME,
  LOGO_PATH,
  SITE_DOMAIN,
  SITE_URL,
} from '@/lib/constants';

const PAGE_URL = `${SITE_URL}/about-us`;
const TITLE = `About ${BRAND_NAME}: Pakistan Gaming APK Guide`;
const DESCRIPTION = `Learn about ${BRAND_NAME} on ${SITE_DOMAIN}: independent guides for download, register, login, EasyPaisa and JazzCash deposits, withdrawals and safe play for adults 18+ in Pakistan.`;

export const metadata: Metadata = {
  title: { absolute: `${TITLE} | ${BRAND_NAME}` },
  description: DESCRIPTION,
  keywords: [
    'about VH777',
    'VH777 Pakistan',
    'VH777 guide',
    'VH777 support',
    'vh777.org.pk',
  ],
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    siteName: BRAND_NAME,
    locale: 'en_US',
    type: 'website',
    images: [
      {
        url: `${SITE_URL}/feature/og-image.webp`,
        width: 1200,
        height: 630,
        alt: `About ${BRAND_NAME}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: [`${SITE_URL}/feature/og-image.webp`],
  },
};

const values = [
  {
    title: 'Clear, practical guides',
    text: 'Step-by-step help for download, registration, deposits with TID and QR, and withdrawals, written for Pakistani players.',
  },
  {
    title: 'Safety first',
    text: 'We warn about fake APKs, release-fee scams and fake support, and we remind readers never to share a PIN or OTP.',
  },
  {
    title: 'Responsible play',
    text: `${BRAND_NAME} is for adults aged 18+. Gaming is entertainment, never a guaranteed income, and losses are possible.`,
  },
];

export default function AboutPage() {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    '@id': `${PAGE_URL}#webpage`,
    url: PAGE_URL,
    name: TITLE,
    description: DESCRIPTION,
    mainEntity: {
      '@type': 'Organization',
      name: BRAND_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}${LOGO_PATH}`,
      description: `${BRAND_NAME} guide site for Pakistan: download, register, login, EasyPaisa and JazzCash deposits and withdrawals, and responsible play for adults 18+.`,
      areaServed: { '@type': 'Country', name: 'Pakistan' },
    },
  };

  return (
    <div className="min-h-screen bg-primary py-12 px-4">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'About Us', url: PAGE_URL },
        ]}
      />
      <div className="container mx-auto">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <h1 className="text-4xl md:text-5xl font-bold mb-6 text-ink">
              About <span className="text-accent">{BRAND_NAME}</span>
            </h1>
          </div>

          <div className="bg-secondary rounded-2xl shadow-xl p-8 md:p-12 mb-12">
            <div className="flex flex-col md:flex-row items-center gap-10 md:gap-14">
              <div className="w-full md:w-1/3 flex-shrink-0 flex justify-center md:justify-start">
                <Link href="/" className="block">
                  <div className="relative w-[240px] h-[240px] md:w-[280px] md:h-[280px] mx-auto md:mx-0 rounded-lg overflow-hidden bg-primary">
                    <Image
                      src={LOGO_PATH}
                      alt={`${BRAND_NAME} logo`}
                      width={280}
                      height={280}
                      sizes="(max-width: 768px) 240px, 280px"
                      className="object-contain p-4 w-full h-full"
                      priority
                    />
                  </div>
                </Link>
              </div>
              <div className="w-full md:w-2/3 md:pl-4">
                <p className="text-lg text-muted leading-relaxed mb-6">
                  Welcome to{' '}
                  <Link href="/" className="text-accent hover:underline font-semibold">
                    {SITE_DOMAIN}
                  </Link>
                  , a guide site about{' '}
                  <Link href="/" className="text-accent hover:underline font-semibold">
                    {BRAND_NAME}
                  </Link>
                  , a mobile gaming lobby used in Pakistan with EasyPaisa, JazzCash and PK wallet payments.
                  We explain how to download it, register, log in, fund the wallet, cash out and stay protected.
                </p>
                <p className="text-lg text-muted leading-relaxed">
                  Ready to start? Begin with our{' '}
                  <Link href="/download-vh777" className="text-accent hover:underline font-semibold">
                    install guide
                  </Link>
                  .
                </p>
              </div>
            </div>
          </div>

          <div className="bg-accent rounded-2xl shadow-xl p-8 md:p-12 mb-12">
            <h2 className="text-3xl md:text-4xl font-bold mb-6 text-ink text-center">Our Aim</h2>
            <p className="text-lg md:text-xl text-ink leading-relaxed text-center">
              To give players accurate, up-to-date and honest information about {BRAND_NAME}, so you can
              make informed choices, avoid scams and play responsibly. Questions? Visit our{' '}
              <Link href="/contact-us" className="underline font-semibold">
                contact page
              </Link>
              .
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6 mb-12">
            {values.map((v) => (
              <div key={v.title} className="bg-secondary rounded-xl p-6 border border-line">
                <h3 className="text-xl font-bold text-accent mb-3">{v.title}</h3>
                <p className="text-muted text-sm leading-relaxed">{v.text}</p>
              </div>
            ))}
          </div>

          <div className="bg-secondary rounded-2xl shadow-xl p-8 mb-12 border-l-4 border-accent">
            <h2 className="text-2xl font-bold mb-3 text-ink">What we are and are not</h2>
            <p className="text-muted leading-relaxed mb-3">
              This website provides general information and guides. Online gaming rules in Pakistan can be
              complex, so you are responsible for checking the laws that apply to you.
            </p>
            <p className="text-muted leading-relaxed">
              Read our <Link href="/disclaimer" className="text-accent hover:underline">disclaimer</Link> and{' '}
              <Link href="/privacy" className="text-accent hover:underline">privacy policy</Link>. If gaming
              stops being fun, take a break and talk to someone you trust.
            </p>
          </div>

          <div className="bg-secondary rounded-2xl shadow-xl p-8 text-center">
            <h2 className="text-2xl font-bold mb-4 text-ink">Have Questions?</h2>
            <p className="text-muted mb-6 text-lg">
              Our team is happy to help with questions about {BRAND_NAME}.
            </p>
            <Link
              href="/contact-us"
              className="inline-block bg-accent hover:bg-accent/90 text-ink font-bold py-3 px-8 rounded-full transition-all duration-300 shadow-lg hover:shadow-xl transform hover:scale-105"
            >
              Contact Us
            </Link>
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
