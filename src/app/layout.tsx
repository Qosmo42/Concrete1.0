import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import localFont from 'next/font/local';

import { Entrance } from '@/site/entrance';
import { shareMeta, SITE_BLURB, SITE_NAME, SITE_URL } from '@/site/site';

import './kit.css';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
/** Inter's Ş and ş alone. Google keeps them in an 85 KB file of rarer letters, and one name is all this site needs from it. */
const cedilla = localFont({
  src: './fonts/inter-s-cedilla.woff2',
  weight: '100 900',
  variable: '--font-inter-s',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+15E-15F' }],
});
/** One weight is all the code needs. */
const mono = JetBrains_Mono({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-mono',
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  ...shareMeta(SITE_NAME, SITE_BLURB, '/'),
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#121212',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${cedilla.variable} ${mono.variable}`}>
      <body>
        {children}
        <Entrance />
      </body>
    </html>
  );
}
