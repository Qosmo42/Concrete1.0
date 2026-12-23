/**
 * VH777 brand and site constants
 * Used across download buttons, metadata, and schemas
 */
export const BRAND_NAME = 'VH777';
export const BRAND_KEYWORD = 'vh777';
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://vh777.org.pk';
export const SITE_DOMAIN = 'vh777.org.pk';
export const SUPPORT_EMAIL = 'support@vh777.org.pk';

/** Register / play entry with referral code */
export const DOWNLOAD_APP_URL =
  process.env.NEXT_PUBLIC_DOWNLOAD_URL ||
  'https://vh777a.com?referralcode=C7HL76Q';

export const APP_VERSION = 'Latest 2026';
export const APP_SIZE = 'Lightweight APK';
export const APP_OS = 'Android 5.0+';
export const LOGO_PATH = '/vh777-logo.webp';
export const HEADER_LOGO_PATH = '/vh777-header-logo.webp';
export const HOME_LOGO_PATH = '/vh777-logo.webp';
export const FOOTER_LOGO_PATH = '/vh777-header-logo.png';

export const ROUTES = {
  download: '/download-vh777',
  register: '/vh777-register',
  login: '/vh777-login',
  deposit: '/deposit-money-in-vh777',
  withdraw: '/withdraw-money-from-vh777',
  review: '/blog/vh777-game-review-2026',
  safety: '/blog/is-vh777-real-or-fake',
  bonus: '/blog/vh777-bonus-referral-guide',
} as const;
