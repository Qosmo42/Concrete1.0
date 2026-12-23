import { NextResponse } from 'next/server';

export async function GET() {
  const baseUrl = 'https://vh777.org.pk';

  const robotsTxt = `# robots.txt for vh777.org.pk

User-agent: *
Allow: /
Disallow: /api/
Disallow: /admin/

Allow: /download-vh777
Allow: /vh777-register
Allow: /vh777-login
Allow: /deposit-money-in-vh777
Allow: /withdraw-money-from-vh777
Allow: /about-us
Allow: /blog
Allow: /contact-us
Allow: /privacy
Allow: /disclaimer

User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

Sitemap: ${baseUrl}/index.xml
Sitemap: ${baseUrl}/sitemap-index.xml
Sitemap: ${baseUrl}/sitemap.xml
Sitemap: ${baseUrl}/image-sitemap.xml
`;

  return new NextResponse(robotsTxt, {
    headers: {
      'Content-Type': 'text/plain',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    },
  });
}
