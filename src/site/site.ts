import type { Metadata } from 'next';

export const AUTHOR = { name: 'Eugen Eşanu', url: 'https://eugenesanu.com' };

/** Where the site lives. Page addresses and share pictures are built on it: the one line to change with the domain. */
export const SITE_URL = 'https://rim-light.vercel.app';
export const SITE_NAME = 'Rim Light';
export const SITE_BLURB = 'Glowing shapes for dark pages. Take one as a prompt for your AI, as code or as a picture.';
export const REPO = 'https://github.com/eugenesanu/rim-light';

/** A page's title, description and address, for search results and shared links. */
export const shareMeta = (title: string, description: string, path: string): Metadata => ({
  title,
  description,
  alternates: { canonical: path },
  openGraph: { title, description, url: path, siteName: SITE_NAME, type: 'website', locale: 'en' },
  twitter: { card: 'summary_large_image', title, description },
});
