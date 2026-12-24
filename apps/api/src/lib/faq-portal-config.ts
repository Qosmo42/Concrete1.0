import { BadRequestException } from '@nestjs/common';
import {
  isValidThemeKey,
  sanitizeCustomCss,
  sanitizeHttpUrl,
  type FaqHeaderLink,
} from '@omnidesk/faq-engine';
import { DEFAULT_FAQ_AUTOMATION_POLICY } from '../db/faq-migrations.js';

export type DisabledPortalAction = 'not_found' | 'redirect' | 'maintenance';

export interface PlatformFaqModuleSettings {
  moduleEnabled: boolean;
  hideMenuWhenDisabled: boolean;
  publicPortalEnabled: boolean;
  globalHubEnabled: boolean;
  disabledPortalAction: DisabledPortalAction;
  disabledRedirectUrl: string;
  disabledRedirectStatus: 301 | 302;
  cnameTarget: string;
  defaultThemeKey: string;
}

export interface FullFaqSettings extends PlatformFaqModuleSettings {
  autoTriggerOnResolve: boolean;
  autoPublishEnabled: boolean;
  autoPublishConfidence: number;
  requireReviewForUpdates: boolean;
  duplicateSimilarityThreshold: number;
  syncToKnowledgeBase: boolean;
}

export interface SiteFaqConfig {
  faqEnabled: boolean;
  portalEnabled: boolean;
  disabledAction: DisabledPortalAction;
  redirectUrl: string;
  redirectStatus: 301 | 302;
  preservePathOnRedirect: boolean;
  allowDefaultPathAccess: boolean;
  forcePrimaryDomain: boolean;
  includeGlobalFaqs: boolean;
  pageSize: number;
  portalTitle: string;
  portalSubtitle: string;
  logoUrl: string;
  faviconUrl: string;
  homeUrl: string;
  footerText: string;
  headerLinks: FaqHeaderLink[];
  seoDescription: string;
  seoRobotsIndex: boolean;
  embedWidget: boolean;
  themeKey: string;
  customCss: string;
}

export interface SiteFaqDomainInfo {
  id: string;
  siteId: string;
  domain: string;
  isPrimary: boolean;
  protocol: 'http' | 'https';
  verificationStatus: 'pending' | 'verified' | 'failed';
  dnsRecordType: 'CNAME' | 'A';
  resolvedTargets: string[];
  lastCheckedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

const DOMAIN_RE = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export function getDefaultCnameTarget(): string {
  const fromEnv = (process.env.FAQ_CNAME_TARGET || '').trim().toLowerCase();
  if (fromEnv) return fromEnv;
  const pub = (process.env.PUBLIC_WEB_URL || '').trim();
  if (pub) {
    try {
      const host = new URL(pub).hostname.toLowerCase();
      if (host && host !== 'localhost' && host !== '127.0.0.1' && !IPV4_RE.test(host)) {
        return host;
      }
    } catch {
      // ignore invalid URL
    }
  }
  return 'faq-edge.yourcompany.com';
}

export function getConsoleHostSet(): Set<string> {
  const set = new Set<string>(['localhost', '127.0.0.1', '::1']);
  const extra = (process.env.CONSOLE_HOSTS || '')
    .split(/[,;\s]+/)
    .map((h) => stripPortFromHost(h))
    .filter(Boolean);
  for (const h of extra) set.add(h);

  for (const urlVar of [process.env.PUBLIC_WEB_URL, process.env.PUBLIC_API_URL]) {
    if (!urlVar) continue;
    try {
      const parsed = new URL(urlVar);
      if (parsed.hostname) set.add(parsed.hostname.toLowerCase());
    } catch {
      // ignore
    }
  }
  return set;
}

export function stripPortFromHost(rawHost: string | undefined | null): string {
  const raw = String(rawHost || '').trim().toLowerCase();
  if (!raw) return '';
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']');
    return end > 0 ? raw.slice(1, end) : raw;
  }
  return raw.split(':')[0].replace(/\.+$/, '');
}

export function normalizeAndValidateCustomDomain(raw: string): string {
  let cleaned = String(raw || '').trim().toLowerCase();
  cleaned = cleaned.replace(/^https?:\/\//i, '').split('/')[0].split('?')[0].split('#')[0];
  cleaned = stripPortFromHost(cleaned);

  if (!cleaned) {
    throw new BadRequestException('请输入有效的自定义域名，例如 help.example.com');
  }
  if (cleaned.includes('*')) {
    throw new BadRequestException('不支持泛域名通配符，请填写具体的子域名或主域名（如 help.example.com）');
  }
  if (IPV4_RE.test(cleaned) || cleaned.includes(':')) {
    throw new BadRequestException('请绑定标准域名，不支持直接绑定 IP 地址');
  }
  if (!DOMAIN_RE.test(cleaned)) {
    throw new BadRequestException(`域名格式无效（需为标准小写域名，如 help.brand.com）：${cleaned}`);
  }
  if (getConsoleHostSet().has(cleaned)) {
    throw new BadRequestException(`不能将系统管理台域名（${cleaned}）绑定为站点独立 FAQ 域名`);
  }
  return cleaned;
}

export function validateRedirectUrl(raw: string | null | undefined, forbiddenHosts: string[] = []): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException(`跳转目标 URL 格式无效，必须以 http:// 或 https:// 开头：${trimmed}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestException('跳转目标仅允许 http:// 或 https:// 协议');
  }
  const targetHost = parsed.hostname.toLowerCase();
  const forbiddenSet = new Set(forbiddenHosts.map((h) => stripPortFromHost(h)).filter(Boolean));
  if (forbiddenSet.has(targetHost)) {
    throw new BadRequestException(
      `跳转目标域名 (${targetHost}) 不能指向本站已绑定的 FAQ 域名，否则会触发重定向死循环`,
    );
  }
  return parsed.toString();
}

export function isRedirectSelfLoop(
  redirectUrl: string,
  currentHost: string,
  currentPath: string,
  preservePath: boolean,
): boolean {
  if (!redirectUrl) return true;
  try {
    const target = new URL(redirectUrl);
    const reqHost = stripPortFromHost(currentHost);
    if (target.hostname.toLowerCase() !== reqHost) return false;
    if (preservePath) return true;
    const targetPath = target.pathname.replace(/\/+$/, '') || '/';
    const curPath = currentPath.replace(/\/+$/, '') || '/';
    return targetPath === curPath;
  } catch {
    return true;
  }
}

export function buildRedirectTargetUrl(
  baseRedirectUrl: string,
  requestPath: string,
  requestQueryString: string,
  preservePath: boolean,
): string {
  const parsed = new URL(baseRedirectUrl);
  if (preservePath) {
    const basePath = parsed.pathname.replace(/\/+$/, '');
    const suffix = requestPath.startsWith('/') ? requestPath : `/${requestPath}`;
    parsed.pathname = `${basePath}${suffix === '/' ? '' : suffix}` || '/';
    if (requestQueryString) {
      const merged = new URLSearchParams(parsed.search);
      const extra = new URLSearchParams(requestQueryString);
      for (const [k, v] of extra.entries()) {
        if (!merged.has(k)) merged.set(k, v);
      }
      parsed.search = merged.toString();
    }
  }
  return parsed.toString();
}

export function normalizeDisabledAction(raw: unknown): DisabledPortalAction {
  if (raw === 'redirect' || raw === 'maintenance' || raw === 'not_found') return raw;
  return 'not_found';
}

export function normalizePlatformFaqSettings(modelPolicyJson: unknown): FullFaqSettings {
  const root = (modelPolicyJson && typeof modelPolicyJson === 'object'
    ? modelPolicyJson
    : {}) as Record<string, unknown>;
  const mod = (root.faqModule && typeof root.faqModule === 'object'
    ? root.faqModule
    : {}) as Record<string, unknown>;
  const auto = (root.faqAutomation && typeof root.faqAutomation === 'object'
    ? root.faqAutomation
    : {}) as Record<string, unknown>;

  const rawTheme = String(mod.defaultThemeKey || 'default').trim().toLowerCase();
  return {
    moduleEnabled: mod.moduleEnabled !== undefined ? Boolean(mod.moduleEnabled) : true,
    hideMenuWhenDisabled: mod.hideMenuWhenDisabled !== undefined ? Boolean(mod.hideMenuWhenDisabled) : false,
    publicPortalEnabled: mod.publicPortalEnabled !== undefined ? Boolean(mod.publicPortalEnabled) : true,
    globalHubEnabled: mod.globalHubEnabled !== undefined ? Boolean(mod.globalHubEnabled) : true,
    disabledPortalAction: normalizeDisabledAction(mod.disabledPortalAction),
    disabledRedirectUrl: typeof mod.disabledRedirectUrl === 'string' ? mod.disabledRedirectUrl.trim() : '',
    disabledRedirectStatus: Number(mod.disabledRedirectStatus) === 301 ? 301 : 302,
    cnameTarget:
      typeof mod.cnameTarget === 'string' && mod.cnameTarget.trim()
        ? mod.cnameTarget.trim().toLowerCase()
        : getDefaultCnameTarget(),
    defaultThemeKey: isValidThemeKey(rawTheme) ? rawTheme : 'default',
    autoTriggerOnResolve:
      auto.autoTriggerOnResolve !== undefined
        ? Boolean(auto.autoTriggerOnResolve)
        : DEFAULT_FAQ_AUTOMATION_POLICY.autoTriggerOnResolve,
    autoPublishEnabled:
      auto.autoPublishEnabled !== undefined
        ? Boolean(auto.autoPublishEnabled)
        : DEFAULT_FAQ_AUTOMATION_POLICY.autoPublishEnabled,
    autoPublishConfidence: Number(
      auto.autoPublishConfidence ?? DEFAULT_FAQ_AUTOMATION_POLICY.autoPublishConfidence,
    ),
    requireReviewForUpdates:
      auto.requireReviewForUpdates !== undefined
        ? Boolean(auto.requireReviewForUpdates)
        : DEFAULT_FAQ_AUTOMATION_POLICY.requireReviewForUpdates,
    duplicateSimilarityThreshold: Number(
      auto.duplicateSimilarityThreshold ?? DEFAULT_FAQ_AUTOMATION_POLICY.duplicateSimilarityThreshold,
    ),
    syncToKnowledgeBase:
      auto.syncToKnowledgeBase !== undefined
        ? Boolean(auto.syncToKnowledgeBase)
        : DEFAULT_FAQ_AUTOMATION_POLICY.syncToKnowledgeBase,
  };
}

export function normalizeSiteFaqConfig(
  rawJson: unknown,
  siteName: string,
  primarySiteDomain = '',
  defaultThemeKey = 'default',
): SiteFaqConfig {
  const raw = (rawJson && typeof rawJson === 'object' ? rawJson : {}) as Record<string, unknown>;
  const rawTheme = String(raw.themeKey || defaultThemeKey || 'default').trim().toLowerCase();
  const pageSizeNum = Number(raw.pageSize ?? 12);
  const clampedPageSize = Number.isFinite(pageSizeNum)
    ? Math.min(50, Math.max(6, Math.round(pageSizeNum)))
    : 12;

  const rawLinks = Array.isArray(raw.headerLinks) ? raw.headerLinks : [];
  const headerLinks: FaqHeaderLink[] = rawLinks
    .map((item): FaqHeaderLink | null => {
      if (!item || typeof item !== 'object') return null;
      const rec = item as Record<string, unknown>;
      const label = String(rec.label || '').trim().slice(0, 40);
      const url = sanitizeHttpUrl(String(rec.url || ''));
      if (!label || !url) return null;
      return {
        label,
        url,
        external: rec.external !== undefined ? Boolean(rec.external) : /^https?:\/\//i.test(url),
      };
    })
    .filter((v): v is FaqHeaderLink => v !== null)
    .slice(0, 6);

  const fallbackHomeUrl =
    primarySiteDomain && !primarySiteDomain.startsWith('127.0.0.1') && !primarySiteDomain.startsWith('localhost')
      ? primarySiteDomain.startsWith('http')
        ? primarySiteDomain
        : `https://${primarySiteDomain}`
      : '';

  return {
    faqEnabled: raw.faqEnabled !== undefined ? Boolean(raw.faqEnabled) : true,
    portalEnabled: raw.portalEnabled !== undefined ? Boolean(raw.portalEnabled) : true,
    disabledAction: normalizeDisabledAction(raw.disabledAction),
    redirectUrl: typeof raw.redirectUrl === 'string' ? raw.redirectUrl.trim() : '',
    redirectStatus: Number(raw.redirectStatus) === 301 ? 301 : 302,
    preservePathOnRedirect:
      raw.preservePathOnRedirect !== undefined ? Boolean(raw.preservePathOnRedirect) : false,
    allowDefaultPathAccess:
      raw.allowDefaultPathAccess !== undefined ? Boolean(raw.allowDefaultPathAccess) : true,
    forcePrimaryDomain:
      raw.forcePrimaryDomain !== undefined ? Boolean(raw.forcePrimaryDomain) : false,
    includeGlobalFaqs: raw.includeGlobalFaqs !== undefined ? Boolean(raw.includeGlobalFaqs) : true,
    pageSize: clampedPageSize,
    portalTitle:
      typeof raw.portalTitle === 'string' && raw.portalTitle.trim()
        ? raw.portalTitle.trim().slice(0, 100)
        : `${siteName} · 帮助中心`,
    portalSubtitle:
      typeof raw.portalSubtitle === 'string' && raw.portalSubtitle.trim()
        ? raw.portalSubtitle.trim().slice(0, 260)
        : '所有 FAQ 文档均基于企业权威知识库、核心业务关键词与真实用户咨询自动沉淀并持续完善。',
    logoUrl: sanitizeHttpUrl(typeof raw.logoUrl === 'string' ? raw.logoUrl : ''),
    faviconUrl: sanitizeHttpUrl(typeof raw.faviconUrl === 'string' ? raw.faviconUrl : ''),
    homeUrl:
      typeof raw.homeUrl === 'string'
        ? sanitizeHttpUrl(raw.homeUrl)
        : fallbackHomeUrl,
    footerText:
      typeof raw.footerText === 'string' && raw.footerText.trim()
        ? raw.footerText.trim().slice(0, 240)
        : `© ${new Date().getFullYear()} ${siteName} · 由 猎看Agent客服系统（AIChat）自进化 FAQ 引擎驱动`,
    headerLinks,
    seoDescription:
      typeof raw.seoDescription === 'string' && raw.seoDescription.trim()
        ? raw.seoDescription.trim().slice(0, 260)
        : `${siteName}官方常见问题、操作指南与权威解答`,
    seoRobotsIndex: raw.seoRobotsIndex !== undefined ? Boolean(raw.seoRobotsIndex) : true,
    embedWidget: raw.embedWidget !== undefined ? Boolean(raw.embedWidget) : true,
    themeKey: isValidThemeKey(rawTheme) ? rawTheme : 'default',
    customCss: sanitizeCustomCss(typeof raw.customCss === 'string' ? raw.customCss : ''),
  };
}

export function formatDomainRow(row: Record<string, unknown>): SiteFaqDomainInfo {
  return {
    id: String(row.id),
    siteId: String(row.site_id),
    domain: String(row.domain),
    isPrimary: Boolean(row.is_primary),
    protocol: row.protocol === 'http' ? 'http' : 'https',
    verificationStatus:
      row.verification_status === 'verified' || row.verification_status === 'failed'
        ? row.verification_status
        : 'pending',
    dnsRecordType: row.dns_record_type === 'A' ? 'A' : 'CNAME',
    resolvedTargets: Array.isArray(row.resolved_targets)
      ? (row.resolved_targets as string[])
      : [],
    lastCheckedAt: row.last_checked_at ? new Date(String(row.last_checked_at)).toISOString() : null,
    lastError: row.last_error ? String(row.last_error) : null,
    createdAt: new Date(String(row.created_at || Date.now())).toISOString(),
    updatedAt: new Date(String(row.updated_at || Date.now())).toISOString(),
  };
}
