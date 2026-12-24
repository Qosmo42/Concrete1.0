import { BadRequestException } from '@nestjs/common';
import {
  formatDomainRow,
  getDefaultCnameTarget,
  stripPortFromHost,
  type SiteFaqDomainInfo,
} from './faq-portal-config.js';
import type { ChatMode, MarketingConfig } from './marketing-defaults.js';

export type ChatLaunchMode = 'embedded' | 'standalone_redirect' | 'responsive_hybrid';
export type ChatOpenTarget = 'new_tab' | 'popup_window' | 'same_tab';
export type ChatMobileLaunchMode = 'embedded' | 'same_tab' | 'new_tab';
export type ChatDomainMode = 'platform' | 'custom_domain' | 'custom_url';
export type ChatLayoutMode = 'centered_card' | 'fullscreen';
export type ChatEntryChannel =
  | 'widget_embedded'
  | 'widget_redirect'
  | 'widget_popout'
  | 'standalone_direct'
  | 'faq_portal';

export interface ChatSidebarSlide {
  id: string;
  imageUrl: string;
  caption?: string;
  linkUrl?: string;
}

export interface PlatformChatSettings {
  publicBaseUrl: string;
  cnameTarget: string;
  defaultFooterText: string;
}

export interface SiteChatPageConfig {
  enabled: boolean;
  launchMode: ChatLaunchMode;
  openTarget: ChatOpenTarget;
  mobileLaunchMode: ChatMobileLaunchMode;
  showPopoutButtonInWidget: boolean;
  domainMode: ChatDomainMode;
  customUrl: string;
  allowPlatformPathAccess: boolean;
  forcePrimaryDomain: boolean;
  layoutMode: ChatLayoutMode;
  pageTitle: string;
  headerTitle: string;
  headerColor: string;
  logoUrl: string;
  hotlinePhone: string;
  soundEnabledDefault: boolean;
  showPoweredBy: boolean;
  poweredByText: string;
  showNoticeBanner: boolean;
  noticeText: string;
  showStatusTip: boolean;
  statusTipText: string;
  openingMessage: string;
  showQuickPromptsBar: boolean;
  quickPrompts: string[];
  showInlinePhoneBar: boolean;
  inlinePhonePlaceholder: string;
  inlinePhoneButtonText: string;
  showSidebar: boolean;
  sidebarSlides: ChatSidebarSlide[];
  companyIntro: string;
  wechatQrUrl: string;
  wechatQrCaption: string;
  showSidebarHotline: boolean;
  showSidebarFaqs: boolean;
}

export type SiteChatDomainInfo = SiteFaqDomainInfo;

export function formatChatDomainRow(row: Record<string, unknown>): SiteChatDomainInfo {
  return formatDomainRow(row);
}

export function normalizeEntryChannel(raw: unknown): ChatEntryChannel {
  switch (String(raw || '').trim()) {
    case 'widget_redirect':
      return 'widget_redirect';
    case 'widget_popout':
      return 'widget_popout';
    case 'standalone_direct':
      return 'standalone_direct';
    case 'faq_portal':
      return 'faq_portal';
    default:
      return 'widget_embedded';
  }
}

export function sanitizeAssetOrHttpUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('/api/v1/public/site-assets/')) {
    return /^\/api\/v1\/public\/site-assets\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(png|jpe?g|webp|gif|ico)$/i.test(
      s,
    )
      ? s
      : '';
  }
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, 600);
  } catch {
    return '';
  }
}

export function sanitizeSafeHttpUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, 800);
  } catch {
    return '';
  }
}

export function sanitizeHexColor(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s)) return s;
  return '';
}

export function validatePublicBaseUrl(raw: string | null | undefined): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException(
      `Agent 客服域名格式无效，必须以 http:// 或 https:// 开头（例如 https://chat.yourcompany.com）：${trimmed}`,
    );
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestException('Agent 客服域名仅允许 http:// 或 https:// 协议');
  }
  return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
}

export function validateChatCustomUrl(
  raw: string | null | undefined,
  forbiddenHosts: string[] = [],
): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException(
      `外部跳转 URL 格式无效，必须以 http:// 或 https:// 开头：${trimmed}`,
    );
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestException('外部跳转 URL 仅允许 http:// 或 https:// 协议');
  }
  const targetHost = parsed.hostname.toLowerCase();
  const forbiddenSet = new Set(forbiddenHosts.map((h) => stripPortFromHost(h)).filter(Boolean));
  if (forbiddenSet.has(targetHost)) {
    throw new BadRequestException(
      `外部跳转目标 (${targetHost}) 不能指向本站已绑定的独立客服域名，否则可能产生重定向循环`,
    );
  }
  return parsed.toString().slice(0, 800);
}

export function normalizePlatformChatSettings(modelPolicyJson: unknown): PlatformChatSettings {
  const root = (
    modelPolicyJson && typeof modelPolicyJson === 'object' ? modelPolicyJson : {}
  ) as Record<string, unknown>;
  const chat = (
    root.chatDomain && typeof root.chatDomain === 'object' ? root.chatDomain : {}
  ) as Record<string, unknown>;

  const envPublicChat = (process.env.PUBLIC_CHAT_URL || '').trim().replace(/\/+$/, '');
  const rawPublic = typeof chat.publicBaseUrl === 'string' ? chat.publicBaseUrl.trim() : '';
  const publicBaseUrl = sanitizeSafeHttpUrl(rawPublic || envPublicChat).replace(/\/+$/, '');

  const envCname = (process.env.CHAT_CNAME_TARGET || '').trim().toLowerCase();
  const rawCname = typeof chat.cnameTarget === 'string' ? chat.cnameTarget.trim().toLowerCase() : '';
  const cnameTarget = rawCname || envCname || getDefaultCnameTarget();

  const defaultFooterText =
    typeof chat.defaultFooterText === 'string' && chat.defaultFooterText.trim()
      ? chat.defaultFooterText.trim().slice(0, 120)
      : '猎看Agent客服提供智能咨询支持';

  return {
    publicBaseUrl,
    cnameTarget,
    defaultFooterText,
  };
}

export function extractDefaultHotlineFromMarketing(marketing?: Partial<MarketingConfig> | null): string {
  const actions = Array.isArray(marketing?.quickActions) ? marketing.quickActions : [];
  for (const act of actions) {
    if (act && act.enabled !== false && act.phoneNumber && String(act.phoneNumber).trim()) {
      return String(act.phoneNumber).trim().slice(0, 40);
    }
  }
  return '';
}

export function buildDefaultSiteChatPageConfig(
  siteName: string,
  chatMode: ChatMode = 'hybrid',
  marketing?: Partial<MarketingConfig> | null,
  welcome?: string,
): SiteChatPageConfig {
  const cleanName = String(siteName || '企业客服').trim() || '企业客服';
  const hotline = extractDefaultHotlineFromMarketing(marketing);
  const hotlinePart = hotline ? `详情请拨打 ==${hotline}== 获取专属整体解决方案。` : '欢迎在线咨询专属顾问获取 1 对 1 定制方案。';
  return {
    enabled: true,
    launchMode: 'embedded',
    openTarget: 'new_tab',
    mobileLaunchMode: 'same_tab',
    showPopoutButtonInWidget: true,
    domainMode: 'platform',
    customUrl: '',
    allowPlatformPathAccess: true,
    forcePrimaryDomain: false,
    layoutMode: 'centered_card',
    pageTitle: `${cleanName} - 在线咨询`,
    headerTitle: `${cleanName}正在为您服务`,
    headerColor: '',
    logoUrl: '',
    hotlinePhone: hotline,
    soundEnabledDefault: true,
    showPoweredBy: true,
    poweredByText: '',
    showNoticeBanner: true,
    noticeText: `您好！欢迎光临${cleanName}，我们为您提供专业产品咨询与 1 对 1 专属服务。${hotlinePart}`,
    showStatusTip: true,
    statusTipText: '当前由专属 AI 顾问实时在线接待 · 沟通记录严格保密',
    openingMessage: welcome || '',
    showQuickPromptsBar: true,
    quickPrompts: [],
    showInlinePhoneBar: chatMode !== 'service',
    inlinePhonePlaceholder: '输入电话号码',
    inlinePhoneButtonText: '电话联系',
    showSidebar: true,
    sidebarSlides: [],
    companyIntro: `欢迎来到${cleanName}！我们致力于为客户提供高效、可靠的产品与整体解决方案，详情欢迎随时咨询在线顾问。`,
    wechatQrUrl: '',
    wechatQrCaption: '微信扫码添加专属顾问',
    showSidebarHotline: true,
    showSidebarFaqs: true,
  };
}

export function normalizeSiteChatPageConfig(
  rawJson: unknown,
  siteName: string,
  chatMode: ChatMode = 'hybrid',
  marketing?: Partial<MarketingConfig> | null,
  welcome?: string,
): SiteChatPageConfig {
  const def = buildDefaultSiteChatPageConfig(siteName, chatMode, marketing, welcome);
  const raw = (rawJson && typeof rawJson === 'object' ? rawJson : {}) as Record<string, unknown>;

  const launchMode: ChatLaunchMode =
    raw.launchMode === 'standalone_redirect' || raw.launchMode === 'responsive_hybrid'
      ? raw.launchMode
      : 'embedded';
  const openTarget: ChatOpenTarget =
    raw.openTarget === 'popup_window' || raw.openTarget === 'same_tab'
      ? raw.openTarget
      : 'new_tab';
  const mobileLaunchMode: ChatMobileLaunchMode =
    raw.mobileLaunchMode === 'embedded' || raw.mobileLaunchMode === 'new_tab'
      ? raw.mobileLaunchMode
      : 'same_tab';
  const domainMode: ChatDomainMode =
    raw.domainMode === 'custom_domain' || raw.domainMode === 'custom_url'
      ? raw.domainMode
      : 'platform';
  const layoutMode: ChatLayoutMode =
    raw.layoutMode === 'fullscreen' ? 'fullscreen' : 'centered_card';

  const rawSlides = Array.isArray(raw.sidebarSlides) ? raw.sidebarSlides : [];
  const sidebarSlides: ChatSidebarSlide[] = rawSlides
    .map((item, idx): ChatSidebarSlide | null => {
      if (!item || typeof item !== 'object') return null;
      const rec = item as Record<string, unknown>;
      const imageUrl = sanitizeAssetOrHttpUrl(rec.imageUrl);
      if (!imageUrl) return null;
      const caption = typeof rec.caption === 'string' ? rec.caption.trim().slice(0, 120) : '';
      const linkUrl = sanitizeSafeHttpUrl(rec.linkUrl);
      return {
        id: String(rec.id || `slide_${idx + 1}`).slice(0, 40),
        imageUrl,
        ...(caption ? { caption } : {}),
        ...(linkUrl ? { linkUrl } : {}),
      };
    })
    .filter((v): v is ChatSidebarSlide => v !== null)
    .slice(0, 5);

  const quickPrompts = Array.isArray(raw.quickPrompts)
    ? raw.quickPrompts
        .map((q) => String(q || '').trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 6)
    : def.quickPrompts;

  return {
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : def.enabled,
    launchMode,
    openTarget,
    mobileLaunchMode,
    showPopoutButtonInWidget:
      raw.showPopoutButtonInWidget !== undefined
        ? Boolean(raw.showPopoutButtonInWidget)
        : def.showPopoutButtonInWidget,
    domainMode,
    customUrl: sanitizeSafeHttpUrl(raw.customUrl),
    allowPlatformPathAccess:
      raw.allowPlatformPathAccess !== undefined
        ? Boolean(raw.allowPlatformPathAccess)
        : def.allowPlatformPathAccess,
    forcePrimaryDomain:
      raw.forcePrimaryDomain !== undefined ? Boolean(raw.forcePrimaryDomain) : def.forcePrimaryDomain,
    layoutMode,
    pageTitle:
      typeof raw.pageTitle === 'string' && raw.pageTitle.trim()
        ? raw.pageTitle.trim().slice(0, 100)
        : def.pageTitle,
    headerTitle:
      typeof raw.headerTitle === 'string' && raw.headerTitle.trim()
        ? raw.headerTitle.trim().slice(0, 100)
        : def.headerTitle,
    headerColor: sanitizeHexColor(raw.headerColor),
    logoUrl: sanitizeAssetOrHttpUrl(raw.logoUrl),
    hotlinePhone:
      typeof raw.hotlinePhone === 'string'
        ? raw.hotlinePhone.trim().slice(0, 40)
        : def.hotlinePhone,
    soundEnabledDefault:
      raw.soundEnabledDefault !== undefined
        ? Boolean(raw.soundEnabledDefault)
        : def.soundEnabledDefault,
    showPoweredBy:
      raw.showPoweredBy !== undefined ? Boolean(raw.showPoweredBy) : def.showPoweredBy,
    poweredByText:
      typeof raw.poweredByText === 'string' ? raw.poweredByText.trim().slice(0, 120) : '',
    showNoticeBanner:
      raw.showNoticeBanner !== undefined ? Boolean(raw.showNoticeBanner) : def.showNoticeBanner,
    noticeText:
      typeof raw.noticeText === 'string'
        ? raw.noticeText.trim().slice(0, 600)
        : def.noticeText,
    showStatusTip:
      raw.showStatusTip !== undefined ? Boolean(raw.showStatusTip) : def.showStatusTip,
    statusTipText:
      typeof raw.statusTipText === 'string' && raw.statusTipText.trim()
        ? raw.statusTipText.trim().slice(0, 200)
        : def.statusTipText,
    openingMessage:
      typeof raw.openingMessage === 'string'
        ? raw.openingMessage.trim().slice(0, 1000)
        : def.openingMessage,
    showQuickPromptsBar:
      raw.showQuickPromptsBar !== undefined
        ? Boolean(raw.showQuickPromptsBar)
        : def.showQuickPromptsBar,
    quickPrompts,
    showInlinePhoneBar:
      raw.showInlinePhoneBar !== undefined
        ? Boolean(raw.showInlinePhoneBar)
        : def.showInlinePhoneBar,
    inlinePhonePlaceholder:
      typeof raw.inlinePhonePlaceholder === 'string' && raw.inlinePhonePlaceholder.trim()
        ? raw.inlinePhonePlaceholder.trim().slice(0, 32)
        : def.inlinePhonePlaceholder,
    inlinePhoneButtonText:
      typeof raw.inlinePhoneButtonText === 'string' && raw.inlinePhoneButtonText.trim()
        ? raw.inlinePhoneButtonText.trim().slice(0, 16)
        : def.inlinePhoneButtonText,
    showSidebar: raw.showSidebar !== undefined ? Boolean(raw.showSidebar) : def.showSidebar,
    sidebarSlides,
    companyIntro:
      typeof raw.companyIntro === 'string'
        ? raw.companyIntro.trim().slice(0, 600)
        : def.companyIntro,
    wechatQrUrl: sanitizeAssetOrHttpUrl(raw.wechatQrUrl),
    wechatQrCaption:
      typeof raw.wechatQrCaption === 'string' && raw.wechatQrCaption.trim()
        ? raw.wechatQrCaption.trim().slice(0, 60)
        : def.wechatQrCaption,
    showSidebarHotline:
      raw.showSidebarHotline !== undefined
        ? Boolean(raw.showSidebarHotline)
        : def.showSidebarHotline,
    showSidebarFaqs:
      raw.showSidebarFaqs !== undefined ? Boolean(raw.showSidebarFaqs) : def.showSidebarFaqs,
  };
}

export function resolveStandaloneChatUrl(params: {
  siteKey: string;
  config: SiteChatPageConfig;
  platform: PlatformChatSettings;
  primaryChatDomain: SiteChatDomainInfo | null;
  fallbackOrigin: string;
}): string {
  const { siteKey, config, platform, primaryChatDomain, fallbackOrigin } = params;
  if (config.domainMode === 'custom_url' && config.customUrl) {
    return config.customUrl;
  }
  if (config.domainMode === 'custom_domain' && primaryChatDomain) {
    return `${primaryChatDomain.protocol}://${primaryChatDomain.domain}/`;
  }
  const base = (platform.publicBaseUrl || fallbackOrigin || '').replace(/\/+$/, '');
  return `${base}/chat/${encodeURIComponent(siteKey)}`;
}
