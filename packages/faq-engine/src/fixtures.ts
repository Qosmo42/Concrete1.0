import type {
  FaqCardItem,
  FaqPortalDetailContext,
  FaqPortalHomeContext,
  FaqPortalListContext,
  FaqPortalUnavailableContext,
} from './types.js';

function baseContext(themeKey: string, releaseNo: string) {
  return {
    themeKey,
    releaseNo,
    site: {
      id: '22222222-2222-4222-8222-222222222299',
      siteKey: 'sk_demo_zhiyun_01',
      name: '智云科技官网',
      shortName: '智云官网',
      portalTitle: '智云科技 · 帮助中心',
      portalSubtitle: '基于权威知识库与真实客户问答持续进化的官方 FAQ 文档中心',
      themeColor: '#0F62FE',
      logoUrl: '',
      faviconUrl: '',
      homeUrl: 'https://www.example.com',
      footerText: '© 2026 智云科技 · 由 猎看Agent客服系统（AIChat）自进化 FAQ 引擎驱动',
      headerLinks: [
        { label: '产品官网', url: 'https://www.example.com', external: true },
        { label: '更新日志', url: 'https://www.example.com/changelog', external: true },
      ],
      embedWidget: true,
      isGlobalHub: false,
      isCustomDomain: true,
      primaryDomain: 'help.example.com',
    },
    paths: {
      mode: 'custom_domain' as const,
      basePath: '',
      home: '/',
      list: '/list',
      sitemap: '/sitemap.xml',
      assetBase: `/faq-assets/${themeKey}`,
      assetVersion: releaseNo,
      feedbackApiBase: '/api/v1/public/faqs',
      widgetScriptUrl: '/widget/omnidesk.js',
    },
    customCss: '',
    nowYear: 2026,
  };
}

const sampleCards: FaqCardItem[] = [
  {
    id: 'faq-1',
    slug: 'spa-route-context-tracking',
    url: '/p/spa-route-context-tracking',
    question: 'React / Next.js 单页应用接入客服 Widget 后，切换路由上下文会自动同步吗？',
    summary:
      '支持自动同步。开启 SPA 路由自动监听后自动追踪 pushState 与 popstate 事件，也可通过 window.OmniDesk.setContext 传入业务属性。',
    category: '技术接入',
    categoryUrl: '/category/%E6%8A%80%E6%9C%AF%E6%8E%A5%E5%85%A5',
    keywords: ['SPA 路由', 'Next.js', 'Widget 接入'],
    siteName: '智云科技官网',
    siteShortName: '智云官网',
    siteKey: 'sk_demo_zhiyun_01',
    version: 2,
    pageViews: 326,
    questionHitCount: 18,
    helpfulYes: 42,
    helpfulNo: 1,
    updatedAt: '2026-12-10T08:00:00.000Z',
    updatedDate: '2026-12-10',
  },
  {
    id: 'faq-2',
    slug: 'private-deployment-pricing',
    url: '/p/private-deployment-pricing',
    question: '多品牌官网能否统一后台管理 AI 客服并支持私有化部署？',
    summary:
      '支持单后台管理无限多品牌白标站点与独立 FAQ 域名，并提供 Docker Compose / Kubernetes 私有化交付方案。',
    category: '价格方案',
    categoryUrl: '/category/%E4%BB%B7%E6%A0%BC%E6%96%B9%E6%A1%88',
    keywords: ['私有化部署', '多站点白标', '企业版'],
    siteName: '智云科技官网',
    siteShortName: '智云官网',
    siteKey: 'sk_demo_zhiyun_01',
    version: 3,
    pageViews: 512,
    questionHitCount: 25,
    helpfulYes: 63,
    helpfulNo: 2,
    updatedAt: '2026-12-11T09:30:00.000Z',
    updatedDate: '2026-12-11',
  },
];

export function buildSmokeFixtures(
  themeKey = 'default',
  releaseNo = 'PREVIEW-000',
): {
  home: FaqPortalHomeContext;
  list: FaqPortalListContext;
  detail: FaqPortalDetailContext;
  unavailable: FaqPortalUnavailableContext;
} {
  const base = baseContext(themeKey, releaseNo);

  const home: FaqPortalHomeContext = {
    ...base,
    pageType: 'home',
    seo: {
      title: '智云科技 · 帮助中心',
      description: '智云科技官方常见问题与操作指南',
      keywords: ['私有化部署', 'SPA 路由', '多站点白标'],
      canonicalUrl: 'https://help.example.com/',
      robots: 'index,follow',
      ogType: 'website',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: sampleCards.map((c) => ({
            '@type': 'Question',
            name: c.question,
            acceptedAnswer: { '@type': 'Answer', text: c.summary },
          })),
        },
      ],
    },
    home: {
      totalFaqs: 24,
      totalCategories: 4,
      hotKeywords: [
        { keyword: '私有化部署', count: 18, url: '/tag/%E7%A7%81%E6%9C%89%E5%8C%96%E9%83%A8%E7%BD%B2' },
        { keyword: 'SPA 路由', count: 15, url: '/tag/SPA%20%E8%B7%AF%E7%94%B1' },
        { keyword: '独立域名', count: 12, url: '/tag/%E7%8B%AC%E7%AB%8B%E5%9F%9F%E5%90%8D' },
      ],
      categories: [
        { name: '技术接入', count: 9, url: '/category/%E6%8A%80%E6%9C%AF%E6%8E%A5%E5%85%A5' },
        { name: '价格方案', count: 6, url: '/category/%E4%BB%B7%E6%A0%BC%E6%96%B9%E6%A1%88' },
        { name: '售后政策', count: 5, url: '/category/%E5%94%AE%E5%90%8E%E6%94%BF%E7%AD%96' },
        { name: '常见问题', count: 4, url: '/category/%E5%B8%B8%E8%A7%81%E9%97%AE%E9%A2%98' },
      ],
      featuredFaqs: sampleCards,
      recentFaqs: [...sampleCards].reverse(),
    },
  };

  const list: FaqPortalListContext = {
    ...base,
    pageType: 'list',
    seo: {
      title: '全部常见问题 - 智云科技 · 帮助中心',
      description: '按分类与关键词浏览全部公开 FAQ 文档',
      keywords: ['FAQ', '帮助中心'],
      canonicalUrl: 'https://help.example.com/list',
      robots: 'index,follow',
      ogType: 'website',
      jsonLd: [],
      prevUrl: null,
      nextUrl: '/list?page=2',
    },
    list: {
      query: '',
      activeCategory: '',
      activeTag: '',
      sort: 'hot',
      sortUrls: {
        hot: '/list?sort=hot',
        newest: '/list?sort=newest',
        helpful: '/list?sort=helpful',
      },
      total: 24,
      categories: home.home.categories,
      popularTags: home.home.hotKeywords,
      items: sampleCards,
      pagination: {
        page: 1,
        pageSize: 12,
        total: 24,
        totalPages: 2,
        hasPrev: false,
        hasNext: true,
        prevUrl: null,
        nextUrl: '/list?page=2',
        pages: [
          { number: 1, url: '/list?page=1', active: true },
          { number: 2, url: '/list?page=2', active: false },
        ],
      },
    },
  };

  const detail: FaqPortalDetailContext = {
    ...base,
    pageType: 'detail',
    seo: {
      title: `${sampleCards[0].question} - 智云科技 · 帮助中心`,
      description: sampleCards[0].summary,
      keywords: sampleCards[0].keywords,
      canonicalUrl: 'https://help.example.com/p/spa-route-context-tracking',
      robots: 'index,follow',
      ogType: 'article',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: sampleCards[0].question,
              acceptedAnswer: { '@type': 'Answer', text: sampleCards[0].summary },
            },
          ],
        },
      ],
    },
    detail: {
      id: sampleCards[0].id,
      slug: sampleCards[0].slug,
      question: sampleCards[0].question,
      summary: sampleCards[0].summary,
      answerHtml:
        '<h2 id="sec-1">核心结论</h2><p>开启 SPA 路由自动监听即可自动同步上下文。</p><h2 id="sec-2">代码示例</h2><pre data-lang="javascript"><code>window.OmniDesk?.setContext({ page: "pricing" });</code></pre>',
      category: sampleCards[0].category,
      categoryUrl: sampleCards[0].categoryUrl,
      keywords: sampleCards[0].keywords.map((k) => ({
        keyword: k,
        url: `/tag/${encodeURIComponent(k)}`,
      })),
      siteName: sampleCards[0].siteName,
      version: 2,
      pageViews: 326,
      sourceConversationCount: 5,
      helpfulYes: 42,
      helpfulNo: 1,
      updatedAt: sampleCards[0].updatedAt,
      updatedDate: sampleCards[0].updatedDate,
      toc: [
        { id: 'sec-1', level: 2, text: '核心结论' },
        { id: 'sec-2', level: 2, text: '代码示例' },
      ],
      relatedFaqs: [sampleCards[1]],
      prevFaq: null,
      nextFaq: {
        slug: sampleCards[1].slug,
        question: sampleCards[1].question,
        url: sampleCards[1].url,
      },
    },
  };

  const unavailable: FaqPortalUnavailableContext = {
    ...base,
    pageType: 'unavailable',
    seo: {
      title: '帮助中心暂未开放 - 智云科技',
      description: '当前帮助中心正在维护或暂未对外开放',
      keywords: [],
      canonicalUrl: 'https://help.example.com/',
      robots: 'noindex,nofollow',
      ogType: 'website',
      jsonLd: [],
    },
    unavailable: {
      headline: '帮助中心暂未开放',
      message: '当前站点正在升级或暂未启用在线 FAQ 帮助中心，请返回官网或联系在线顾问获取支持。',
      homeUrl: 'https://www.example.com',
      homeLabel: '返回官网',
    },
  };

  return { home, list, detail, unavailable };
}
