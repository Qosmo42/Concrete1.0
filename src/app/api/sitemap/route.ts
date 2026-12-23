import { NextResponse } from 'next/server';

const baseUrl = 'https://vh777.org.pk';

const blogSlugs = [
  'vh777-game-review-2026',
  'is-vh777-real-or-fake',
  'vh777-bonus-referral-guide',
];

export async function GET() {
  type PageType = {
    url: string;
    lastMod: string;
    changeFreq: string;
    priority: number;
    images?: Array<{ loc: string; title: string; caption: string }>;
  };

  const now = new Date().toISOString();

  const mainPages: PageType[] = [
    {
      url: '/',
      lastMod: now,
      changeFreq: 'daily',
      priority: 1.0,
      images: [
        { loc: '/vh777-logo.webp', title: 'VH777 Logo', caption: 'VH777 Game guide for Pakistan' },
        { loc: '/VH777-game-menu.webp', title: 'VH777 Lobby', caption: 'VH777 game lobby menu' },
      ],
    },
    {
      url: '/download-vh777',
      lastMod: now,
      changeFreq: 'weekly',
      priority: 0.9,
      images: [
        { loc: '/vh777-ios-install.webp', title: 'VH777 iPhone install', caption: 'Add VH777 to the iPhone Home Screen' },
        { loc: '/VH777-game-download-app-bonus.webp', title: 'VH777 download', caption: 'VH777 download prompt' },
      ],
    },
    {
      url: '/vh777-register',
      lastMod: now,
      changeFreq: 'weekly',
      priority: 0.9,
      images: [{ loc: '/VH777-game-register.webp', title: 'VH777 Register', caption: 'VH777 register screen' }],
    },
    {
      url: '/vh777-login',
      lastMod: now,
      changeFreq: 'weekly',
      priority: 0.9,
      images: [{ loc: '/VH777-game-login.webp', title: 'VH777 Login', caption: 'VH777 login screen' }],
    },
    {
      url: '/deposit-money-in-vh777',
      lastMod: now,
      changeFreq: 'weekly',
      priority: 0.9,
      images: [{ loc: '/VH777-game-deposit.webp', title: 'VH777 Deposit', caption: 'Deposit in VH777 with EasyPaisa, JazzCash or PK wallet' }],
    },
    {
      url: '/withdraw-money-from-vh777',
      lastMod: now,
      changeFreq: 'weekly',
      priority: 0.9,
      images: [
        { loc: '/VH777-game-withdrawal.webp', title: 'VH777 Withdraw', caption: 'Withdraw from VH777' },
        { loc: '/VH777-game-receiving-account.webp', title: 'VH777 Receiving Account', caption: 'Add a VH777 withdrawal account' },
      ],
    },
    { url: '/about-us', lastMod: now, changeFreq: 'monthly', priority: 0.7 },
    { url: '/blog', lastMod: now, changeFreq: 'weekly', priority: 0.8 },
    {
      url: '/contact-us',
      lastMod: now,
      changeFreq: 'monthly',
      priority: 0.7,
      images: [{ loc: '/VH777-game-message-center.webp', title: 'VH777 Support', caption: 'VH777 message center' }],
    },
    { url: '/privacy', lastMod: now, changeFreq: 'yearly', priority: 0.6 },
    { url: '/disclaimer', lastMod: now, changeFreq: 'yearly', priority: 0.6 },
  ];

  const blogPosts: PageType[] = blogSlugs.map((slug) => ({
    url: `/blog/${slug}`,
    lastMod: now,
    changeFreq: 'monthly',
    priority: 0.8,
  }));

  const allPages = [...mainPages, ...blogPosts];

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  ${allPages
    .map(
      (page) => `
  <url>
    <loc>${baseUrl}${page.url}</loc>
    <lastmod>${page.lastMod}</lastmod>
    <changefreq>${page.changeFreq}</changefreq>
    <priority>${page.priority}</priority>
    ${
      page.images
        ?.map(
          (img) => `
    <image:image>
      <image:loc>${baseUrl}${img.loc}</image:loc>
      <image:title>${img.title}</image:title>
      <image:caption>${img.caption}</image:caption>
    </image:image>`
        )
        .join('') || ''
    }
  </url>`
    )
    .join('')}
</urlset>`;

  return new NextResponse(sitemap, {
    headers: {
      'Content-Type': 'application/xml',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    },
  });
}
