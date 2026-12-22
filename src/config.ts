export const APP_NAME = 'Карточки';
export const APP_VERSION = '0.1.0';
export const APP_ID = 'ru.kartochki.app';
export const URL_SCHEME = 'kartochki';
/** Публичный адрес для Universal Links / App Links. Меняется через VITE_PUBLIC_URL. */
export const PUBLIC_URL = (
  (import.meta.env.VITE_PUBLIC_URL as string | undefined)?.trim() || 'https://kartochki.app'
).replace(/\/+$/, '');
/** Базовый путь сборки (на GitHub Pages — /имя-репозитория/, на своём домене — /). */
export const APP_BASE = import.meta.env.BASE_URL || '/';
export const STORAGE_PREFIX = 'kartochki_';
export const PASS_SERVICE_URL =
  (import.meta.env.VITE_PASS_SIGN_URL as string | undefined)?.trim() || 'http://localhost:8787';
/** Сервер аккаунтов. Без него новый вход невозможен; локальный адрес — только для проверки. */
export const ACCOUNTS_URL = (
  (import.meta.env.VITE_ACCOUNTS_URL as string | undefined)?.trim() || 'http://localhost:8790'
).replace(/\/+$/, '');
/** Реквизиты оператора для страницы политики конфиденциальности. */
export const PRIVACY_OPERATOR =
  (import.meta.env.VITE_PRIVACY_OPERATOR as string | undefined)?.trim() || 'Владелец приложения «Карточки»';
export const PRIVACY_EMAIL = (import.meta.env.VITE_PRIVACY_EMAIL as string | undefined)?.trim() || '';
