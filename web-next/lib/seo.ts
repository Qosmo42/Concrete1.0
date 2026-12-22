import type { Metadata } from "next";
import { SITE_LOCALE, SITE_NAME, SITE_URL, absoluteUrl } from "./site";

export const OG_IMAGE = {
  url: "/og.png",
  width: 1200,
  height: 630,
  alt: "Fog Mode — Two trains. One connection. No fog.",
  type: "image/png",
};

export interface PageMetaInput {
  /** Page title without the brand suffix; the brand is appended once. */
  title: string;
  description: string;
  /** Site-relative canonical path, e.g. "/demo/". */
  path: string;
  /** Set for the home page, whose title already contains "Fog Mode". */
  brandInTitle?: boolean;
}

/**
 * Per-page metadata: unique title + description, self-referencing canonical,
 * and explicit Open Graph / Twitter fields (Next replaces, not merges, these
 * objects per segment, so every page restates them).
 */
export function pageMetadata({ title, description, path, brandInTitle = false }: PageMetaInput): Metadata {
  const fullTitle = brandInTitle ? title : `${title} · ${SITE_NAME}`;
  return {
    title: { absolute: fullTitle },
    description,
    alternates: { canonical: path },
    openGraph: {
      title: fullTitle,
      description,
      url: path,
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      type: "website",
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [OG_IMAGE.url],
    },
  };
}

/** JSON.stringify with "<" escaped so a string value can never close the script tag early. */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

const CONTEXT = "https://schema.org";

export function websiteJsonLd(description: string) {
  return {
    "@context": CONTEXT,
    "@type": "WebSite",
    name: SITE_NAME,
    url: absoluteUrl("/"),
    description,
    inLanguage: "en-IN",
  };
}

export function webPageJsonLd(input: { name: string; description: string; path: string }) {
  return {
    "@context": CONTEXT,
    "@type": "WebPage",
    name: input.name,
    description: input.description,
    url: absoluteUrl(input.path),
    inLanguage: "en-IN",
    isPartOf: { "@type": "WebSite", name: SITE_NAME, url: absoluteUrl("/") },
  };
}

export function webApplicationJsonLd(input: { name: string; description: string; path: string }) {
  return {
    "@context": CONTEXT,
    "@type": "WebApplication",
    name: input.name,
    url: absoluteUrl(input.path),
    description: input.description,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any modern web browser",
    browserRequirements: "Requires JavaScript for the interactive replay and trip form.",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
    inLanguage: "en-IN",
    publisher: { "@type": "Organization", name: SITE_NAME, url: absoluteUrl("/") },
  };
}

export interface FaqEntry {
  question: string;
  answer: string;
}

export function faqJsonLd(faqs: readonly FaqEntry[]) {
  return {
    "@context": CONTEXT,
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  };
}

export interface Crumb {
  name: string;
  path: string;
}

export function breadcrumbJsonLd(crumbs: readonly Crumb[]) {
  return {
    "@context": CONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  };
}

export function techArticleJsonLd(input: {
  headline: string;
  description: string;
  path: string;
  datePublished: string;
  dateModified: string;
  keywords: string[];
}) {
  return {
    "@context": CONTEXT,
    "@type": "TechArticle",
    headline: input.headline,
    description: input.description,
    url: absoluteUrl(input.path),
    mainEntityOfPage: absoluteUrl(input.path),
    datePublished: input.datePublished,
    dateModified: input.dateModified,
    inLanguage: "en-IN",
    keywords: input.keywords.join(", "),
    author: { "@type": "Organization", name: SITE_NAME, url: absoluteUrl("/") },
    publisher: { "@type": "Organization", name: SITE_NAME, url: absoluteUrl("/") },
  };
}

export function itemListJsonLd(input: { name: string; items: Array<{ name: string; path: string }> }) {
  return {
    "@context": CONTEXT,
    "@type": "ItemList",
    name: input.name,
    numberOfItems: input.items.length,
    itemListElement: input.items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: absoluteUrl(item.path),
    })),
  };
}
