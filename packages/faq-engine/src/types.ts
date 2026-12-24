export type FaqPortalPageType = 'home' | 'list' | 'detail' | 'unavailable';

export interface FaqHeaderLink {
  label: string;
  url: string;
  external?: boolean;
}

export interface FaqPortalSiteView {
  id: string | null;
  siteKey: string | null;
  name: string;
  shortName: string;
  portalTitle: string;
  portalSubtitle: string;
  themeColor: string;
  logoUrl: string;
  faviconUrl: string;
  homeUrl: string;
  footerText: string;
  headerLinks: FaqHeaderLink[];
  embedWidget: boolean;
  isGlobalHub: boolean;
  isCustomDomain: boolean;
  primaryDomain: string | null;
}

export interface FaqPortalPaths {
  mode: 'custom_domain' | 'site_path' | 'global_hub';
  basePath: string; // '' for custom_domain, '/faq/site/:siteKey' for site_path, '/faq' for global_hub
  home: string;
  list: string;
  sitemap: string;
  assetBase: string;
  assetVersion: string;
  feedbackApiBase: string;
  widgetScriptUrl: string;
}

export interface FaqPortalSeoMeta {
  title: string;
  description: string;
  keywords: string[];
  canonicalUrl: string;
  robots: string;
  ogType: 'website' | 'article';
  jsonLd: Record<string, unknown>[];
  prevUrl?: string | null;
  nextUrl?: string | null;
}

export interface FaqCardItem {
  id: string;
  slug: string;
  url: string;
  question: string;
  summary: string;
  category: string;
  categoryUrl: string;
  keywords: string[];
  siteName: string;
  siteShortName: string;
  siteKey: string | null;
  version: number;
  pageViews: number;
  questionHitCount: number;
  helpfulYes: number;
  helpfulNo: number;
  updatedAt: string;
  updatedDate: string;
}

export interface FaqCategorySummary {
  name: string;
  count: number;
  url: string;
  active?: boolean;
}

export interface FaqKeywordTag {
  keyword: string;
  count?: number;
  url: string;
  active?: boolean;
}

export interface FaqTocItem {
  id: string;
  level: number;
  text: string;
}

export interface FaqPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
  prevUrl: string | null;
  nextUrl: string | null;
  pages: Array<{ number: number; url: string; active: boolean }>;
}

export interface FaqSiteNavPill {
  id: string;
  siteKey: string;
  name: string;
  url: string;
  active: boolean;
}

export interface FaqPortalBaseContext {
  pageType: FaqPortalPageType;
  themeKey: string;
  releaseNo: string;
  site: FaqPortalSiteView;
  paths: FaqPortalPaths;
  seo: FaqPortalSeoMeta;
  customCss: string;
  sitePills?: FaqSiteNavPill[];
  nowYear: number;
}

export interface FaqPortalHomeContext extends FaqPortalBaseContext {
  pageType: 'home';
  home: {
    totalFaqs: number;
    totalCategories: number;
    hotKeywords: FaqKeywordTag[];
    categories: FaqCategorySummary[];
    featuredFaqs: FaqCardItem[];
    recentFaqs: FaqCardItem[];
  };
}

export interface FaqPortalListContext extends FaqPortalBaseContext {
  pageType: 'list';
  list: {
    query: string;
    activeCategory: string;
    activeTag: string;
    sort: 'hot' | 'newest' | 'helpful';
    sortUrls: {
      hot: string;
      newest: string;
      helpful: string;
    };
    total: number;
    categories: FaqCategorySummary[];
    popularTags: FaqKeywordTag[];
    items: FaqCardItem[];
    pagination: FaqPagination;
  };
}

export interface FaqPortalDetailContext extends FaqPortalBaseContext {
  pageType: 'detail';
  detail: {
    id: string;
    slug: string;
    question: string;
    summary: string;
    answerHtml: string;
    category: string;
    categoryUrl: string;
    keywords: FaqKeywordTag[];
    siteName: string;
    version: number;
    pageViews: number;
    sourceConversationCount: number;
    helpfulYes: number;
    helpfulNo: number;
    updatedAt: string;
    updatedDate: string;
    toc: FaqTocItem[];
    relatedFaqs: FaqCardItem[];
    prevFaq: { slug: string; question: string; url: string } | null;
    nextFaq: { slug: string; question: string; url: string } | null;
  };
}

export interface FaqPortalUnavailableContext extends FaqPortalBaseContext {
  pageType: 'unavailable';
  unavailable: {
    headline: string;
    message: string;
    homeUrl: string;
    homeLabel: string;
  };
}

export type FaqPortalRenderContext =
  | FaqPortalHomeContext
  | FaqPortalListContext
  | FaqPortalDetailContext
  | FaqPortalUnavailableContext;

export interface FaqThemeManifest {
  themeKey: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  supportedPages?: FaqPortalPageType[];
  designTokens?: Record<string, string>;
}

export interface ThemeValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  manifest: FaqThemeManifest | null;
  checkedPages: FaqPortalPageType[];
}
