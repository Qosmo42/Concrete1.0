import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BRAND_NAME } from '@/lib/constants';

export type RelatedLink = { href: string; label: string };

type BlogArticleProps = {
  title: string;
  subtitle: string;
  heroImage: string;
  heroAlt: string;
  readTime: string;
  published: string;
  related: RelatedLink[];
  children: ReactNode;
};

const proseClasses = [
  'text-muted leading-relaxed text-base md:text-lg',
  '[&_p]:mb-5',
  '[&_h2]:text-2xl [&_h2]:md:text-3xl [&_h2]:font-bold [&_h2]:text-ink [&_h2]:mt-12 [&_h2]:mb-4',
  '[&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-accent [&_h3]:mt-8 [&_h3]:mb-3',
  '[&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-6 [&_ul]:space-y-2',
  '[&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-6 [&_ol]:space-y-3',
  '[&_a]:text-accent [&_a]:font-semibold [&_a:hover]:underline',
  '[&_strong]:text-ink',
  '[&_table]:w-full [&_table]:text-left [&_table]:text-sm [&_table]:md:text-base',
  '[&_th]:py-3 [&_th]:px-3 [&_th]:text-accent [&_th]:border-b [&_th]:border-line',
  '[&_td]:py-3 [&_td]:px-3 [&_td]:border-b [&_td]:border-line [&_td]:align-top',
].join(' ');

export function Callout({
  title,
  tone = 'info',
  children,
}: {
  title: string;
  tone?: 'info' | 'warning';
  children: ReactNode;
}) {
  const border = tone === 'warning' ? 'border-[#FFA500]' : 'border-accent';
  const heading = tone === 'warning' ? 'text-[#FFA500]' : 'text-accent';
  return (
    <aside className={`bg-secondary border-l-4 ${border} rounded-r-xl p-5 md:p-6 my-8`}>
      <p className={`font-bold text-lg mb-2 ${heading}`}>{title}</p>
      <div className="text-muted [&_p:last-child]:mb-0 [&_ul]:mb-0">{children}</div>
    </aside>
  );
}

export function Figure({
  src,
  alt,
  caption,
}: {
  src: string;
  alt: string;
  caption: string;
}) {
  return (
    <figure className="my-8 mx-auto max-w-[260px]">
      <div className="rounded-xl overflow-hidden border border-line bg-secondary">
        <Image
          src={src}
          alt={alt}
          width={720}
          height={1280}
          sizes="260px"
          className="w-full h-auto"
        />
      </div>
      <figcaption className="text-sm text-muted text-center mt-3">{caption}</figcaption>
    </figure>
  );
}

export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto bg-secondary rounded-xl border border-line my-8 p-2">
      {children}
    </div>
  );
}

export default function BlogArticle({
  title,
  subtitle,
  heroImage,
  heroAlt,
  readTime,
  published,
  related,
  children,
}: BlogArticleProps) {
  return (
    <div className="min-h-screen bg-primary">
      <header className="bg-secondary border-b border-line py-10 md:py-14">
        <div className="container mx-auto px-4 max-w-4xl">
          <nav aria-label="Breadcrumb" className="text-sm text-muted mb-6">
            <Link href="/" className="hover:text-accent">Home</Link>
            <span className="mx-2">/</span>
            <Link href="/blog" className="hover:text-accent">Blog</Link>
            <span className="mx-2">/</span>
            <span className="text-muted">{title}</span>
          </nav>
          <div className="flex flex-col md:flex-row gap-8 items-center">
            <div className="flex-1">
              <h1 className="text-3xl md:text-4xl font-bold text-ink mb-4">{title}</h1>
              <p className="text-lg text-muted mb-4">{subtitle}</p>
              <p className="text-sm text-muted">
                {published} &bull; {readTime} &bull; By {BRAND_NAME} Team
              </p>
            </div>
            <div className="w-40 md:w-48 shrink-0 rounded-xl overflow-hidden border border-line">
              <Image
                src={heroImage}
                alt={heroAlt}
                width={720}
                height={1280}
                priority
                sizes="(max-width: 768px) 160px, 192px"
                className="w-full h-auto"
              />
            </div>
          </div>
        </div>
      </header>

      <article className="container mx-auto px-4 max-w-3xl py-10 md:py-14">
        <div className={proseClasses}>{children}</div>

        <section className="mt-14 bg-secondary border border-line rounded-2xl p-6 md:p-8">
          <h2 className="text-xl md:text-2xl font-bold text-ink mb-4">Related guides</h2>
          <ul className="grid sm:grid-cols-2 gap-3">
            {related.map((r) => (
              <li key={r.href}>
                <Link href={r.href} className="text-accent font-semibold hover:underline">
                  {r.label} &rarr;
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-8 text-sm text-gray-500">
          18+ only. {BRAND_NAME} is for adult entertainment; never play with money you cannot afford to
          lose. We are an independent guide site. Questions? Visit our{' '}
          <Link href="/contact-us" className="text-accent hover:underline">
            Contact Us
          </Link>{' '}
          page or use the in-app Message Center.
        </p>
      </article>
    </div>
  );
}
