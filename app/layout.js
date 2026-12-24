import Script from 'next/script';
import { renderShell } from '@/lib/site';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: {
    default: 'پاپیروس | چاپ و بسته‌بندی اختصاصی',
    template: '%s',
  },
  description:
    'پاپیروس؛ تولیدکننده ساک دستی، جعبه، لیوان کاغذی و محصولات چاپی با کیفیت. سفارش آنلاین محصولات آماده و چاپ اختصاصی با قیمت شفاف.',
};

export const viewport = {
  themeColor: '#acc7bf',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  const { top, bottom } = renderShell();
  return (
    <html lang="fa" dir="rtl">
      <head>
        <link rel="icon" href="/images/favicon.svg" type="image/svg+xml" />
        <link rel="preload" href="/fonts/KalamehWeb-Regular.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="stylesheet" href="/css/app.css" />
      </head>
      <body className="flex min-h-dvh flex-col">
        <div dangerouslySetInnerHTML={{ __html: top }} />
        <main id="main" className="flex-1">
          {children}
        </main>
        <div dangerouslySetInnerHTML={{ __html: bottom }} />
        <Script src="/js/app.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
