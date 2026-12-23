import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import BreadcrumbSchema from '@/components/BreadcrumbSchema';
import { BRAND_NAME, ROUTES, SITE_URL } from '@/lib/constants';

const TITLE = 'VH777 Blog: Review, Safety and Bonus Guides for Pakistan';
const DESCRIPTION =
  'VH777 articles based on Pakistan search demand: VH777 Game review 2026, whether VH777 is real or fake, and the bonus, lucky draw and referral guide.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: ['VH777 blog', 'VH777 review', 'VH777 real or fake', 'VH777 bonus', 'VH777 referral'],
  alternates: { canonical: `${SITE_URL}/blog` },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/blog`,
    siteName: BRAND_NAME,
    type: 'website',
    images: [{ url: `${SITE_URL}/feature/og-image.webp`, width: 1200, height: 630, alt: 'VH777 Blog' }],
  },
};

const posts = [
  {
    slug: 'vh777-game-review-2026',
    title: 'VH777 Game Review 2026',
    description: 'Lobby categories, Pakistan payments, account tools, bonuses, pros and cons.',
    readTime: '11 min read',
    img: '/VH777-game-menu.webp',
    featured: true,
  },
  {
    slug: 'is-vh777-real-or-fake',
    title: 'Is VH777 Real or Fake in Pakistan?',
    description: 'APK risk, lookalike sites, withdrawal-fee scams, and what can actually be checked.',
    readTime: '9 min read',
    img: '/VH777-game-message-center.webp',
    featured: false,
  },
  {
    slug: 'vh777-bonus-referral-guide',
    title: 'VH777 Bonus, Lucky Draw and Referral Guide',
    description: 'Registration gift, deposit promotions, task center, invite wheel and turnover.',
    readTime: '10 min read',
    img: '/VH777-game-invite-bonus-wheel.webp',
    featured: false,
  },
] as const;

const quickGuides = [
  { href: ROUTES.download, title: 'Download VH777', text: 'Android APK and iPhone Home Screen steps.', img: '/vh777-ios-install.webp' },
  { href: ROUTES.deposit, title: 'Deposit Guide', text: 'EasyPaisa QR, JazzCash and PK wallet.', img: '/VH777-game-deposit.webp' },
  { href: ROUTES.withdraw, title: 'Withdraw Guide', text: 'Password, receiving account and turnover.', img: '/VH777-game-withdrawal.webp' },
] as const;

export default function Blog() {
  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'Blog', url: `${SITE_URL}/blog` },
        ]}
      />
      <div className="container mx-auto px-4 py-12">
        <h1 className="text-3xl md:text-4xl font-bold mb-4 text-ink">VH777 Blog</h1>
        <p className="text-muted mb-4 text-lg max-w-3xl">
          These articles cover VH777 searches that are not already answered by the download,
          register, login, deposit and withdraw pages. 18+ only.
        </p>
        <p className="text-sm text-gray-500 mb-10">
          Step-by-step account help lives on{' '}
          <Link href={ROUTES.register} className="text-accent hover:underline">VH777 register</Link>
          {' '}and{' '}
          <Link href={ROUTES.login} className="text-accent hover:underline">VH777 login</Link>.
        </p>

        <section className="mb-14">
          <h2 className="text-2xl md:text-3xl font-bold text-ink mb-6">Quick Guides</h2>
          <div className="grid md:grid-cols-3 gap-6">
            {quickGuides.map((g) => (
              <Link
                key={g.href}
                href={g.href}
                className="bg-secondary rounded-xl overflow-hidden border border-line hover:border-accent group block"
              >
                <Image
                  src={g.img}
                  alt={`${g.title} - ${BRAND_NAME}`}
                  width={720}
                  height={1280}
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="w-full h-48 object-cover object-top"
                />
                <div className="p-5">
                  <h3 className="text-xl font-bold text-accent mb-2">{g.title}</h3>
                  <p className="text-muted text-sm">{g.text}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-6">Articles</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {posts.map((post) => (
            <article
              key={post.slug}
              className={`bg-secondary rounded-lg overflow-hidden border-2 flex flex-col ${
                post.featured ? 'border-accent' : 'border-line hover:border-accent'
              }`}
            >
              <Link href={`/blog/${post.slug}`}>
                <Image
                  src={post.img}
                  alt={post.title}
                  width={720}
                  height={1280}
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="w-full h-44 object-cover object-top"
                />
              </Link>
              <div className="px-6 py-6 flex flex-col flex-1">
                <h3 className="text-xl font-bold mb-3 text-ink">{post.title}</h3>
                <p className="text-muted mb-4 flex-1">{post.description}</p>
                <p className="text-sm text-muted mb-4">December 2026 · {post.readTime}</p>
                <Link href={`/blog/${post.slug}`} className="text-accent hover:underline font-semibold">
                  Read More →
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </>
  );
}
