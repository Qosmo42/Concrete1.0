import { ACCOUNTS_URL } from '../config';
import { listProfiles, type ProfileMeta } from './vault';

export const ACCOUNTS_STORAGE_KEY = 'kartochki_accounts';
export const ACTIVE_ACCOUNT_KEY = 'kartochki_active_account';
export const ACCOUNT_SESSION_KEY = 'kartochki_account_session';
export const ACCOUNTS_URL_KEY = 'kartochki_accounts_url';

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 32;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const REQUEST_TIMEOUT_MS = 12_000;

const USERNAME_RE = /^[\p{L}\p{N}._-]+$/u;
const ACCOUNT_ID_RE = /^[a-f0-9]{16,64}$/;
const PROFILE_ID_RE = /^[a-z0-9_-]{1,40}$/;

export interface Account {
  id: string;
  username: string;
  createdAt: number;
}

export interface AccountSession {
  accountId: string;
  token: string;
  expiresAt: number;
}

export interface AccountBinding {
  accountId: string;
  username: string;
  profileId: string;
  createdAt: number;
}

export class AccountsError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'AccountsError';
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* хранилище недоступно */
  }
}

function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* хранилище недоступно */
  }
}

function parseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function normalizeUsername(value: string): string {
  return String(value ?? '')
    .normalize('NFKC')
    .trim();
}

export function validateUsername(value: string): string | null {
  const name = normalizeUsername(value);
  if (name.length < USERNAME_MIN) return `Имя пользователя должно быть не короче ${USERNAME_MIN} символов.`;
  if (name.length > USERNAME_MAX) return `Имя пользователя должно быть не длиннее ${USERNAME_MAX} символов.`;
  if (!USERNAME_RE.test(name)) {
    return 'В имени пользователя можно использовать буквы, цифры, точку, дефис и подчёркивание.';
  }
  return null;
}

export function validatePassword(value: string): string | null {
  if (typeof value !== 'string' || !value) return 'Введите пароль.';
  if (value.length < PASSWORD_MIN) return `Пароль должен быть не короче ${PASSWORD_MIN} символов.`;
  if (value.length > PASSWORD_MAX) return `Пароль должен быть не длиннее ${PASSWORD_MAX} символов.`;
  return null;
}

/** Адрес сервера можно изменить на экране входа; он не секрет и хранится открыто. */
export function getAccountsUrl(): string {
  const override = safeGet(ACCOUNTS_URL_KEY)?.trim();
  return (override || ACCOUNTS_URL).replace(/\/+$/, '');
}

export function validateAccountsUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'Укажите полный адрес сервера, например https://cards.example.';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return 'Сервер аккаунтов должен работать по HTTPS.';
  }
  if (url.username || url.password) return 'Адрес сервера не должен содержать логин и пароль.';
  if (url.protocol === 'http:') {
    const host = url.hostname.toLowerCase();
    const local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    if (!local) return 'По HTTP можно подключаться только к localhost. Для внешнего сервера нужен HTTPS.';
  }
  return null;
}

export function setAccountsUrl(value: string): string {
  const clean = value.trim().replace(/\/+$/, '');
  const problem = validateAccountsUrl(clean);
  if (problem) throw new AccountsError(problem);
  safeSet(ACCOUNTS_URL_KEY, clean);
  return clean;
}

export function resetAccountsUrl(): void {
  safeRemove(ACCOUNTS_URL_KEY);
}

function normalizeBinding(raw: unknown): AccountBinding | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.accountId !== 'string' || !ACCOUNT_ID_RE.test(raw.accountId)) return null;
  if (typeof raw.username !== 'string' || validateUsername(raw.username) !== null) return null;
  if (typeof raw.profileId !== 'string' || !PROFILE_ID_RE.test(raw.profileId)) return null;
  return {
    accountId: raw.accountId,
    username: normalizeUsername(raw.username),
    profileId: raw.profileId,
    createdAt:
      typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : 0
  };
}

export function listBindings(): AccountBinding[] {
  const parsed = parseJson(safeGet(ACCOUNTS_STORAGE_KEY));
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const out: AccountBinding[] = [];
  for (const item of parsed) {
    const binding = normalizeBinding(item);
    if (!binding || seen.has(binding.accountId)) continue;
    seen.add(binding.accountId);
    out.push(binding);
  }
  return out;
}

function writeBindings(bindings: AccountBinding[]): void {
  safeSet(ACCOUNTS_STORAGE_KEY, JSON.stringify(bindings));
}

export function findBindingByAccount(accountId: string): AccountBinding | null {
  return listBindings().find((item) => item.accountId === accountId) ?? null;
}

export function findBindingByProfile(profileId: string): AccountBinding | null {
  return listBindings().find((item) => item.profileId === profileId) ?? null;
}

export function getActiveAccountId(): string | null {
  const id = safeGet(ACTIVE_ACCOUNT_KEY);
  if (!id) return null;
  return findBindingByAccount(id) ? id : null;
}

export function getActiveBinding(): AccountBinding | null {
  const id = getActiveAccountId();
  return id ? findBindingByAccount(id) : null;
}

export function setActiveAccountId(accountId: string): void {
  if (!findBindingByAccount(accountId)) return;
  safeSet(ACTIVE_ACCOUNT_KEY, accountId);
}

export function clearActiveAccount(): void {
  safeRemove(ACTIVE_ACCOUNT_KEY);
}

/** Привязывает локальный профиль к аккаунту. Один профиль — не больше одного аккаунта. */
export function bindAccount(account: Account, profileId: string): AccountBinding {
  if (!ACCOUNT_ID_RE.test(account.id)) throw new AccountsError('Некорректный аккаунт.');
  if (!PROFILE_ID_RE.test(profileId)) throw new AccountsError('Некорректный профиль пользователя.');
  const clean = normalizeUsername(account.username);
  const binding: AccountBinding = {
    accountId: account.id,
    username: clean,
    profileId,
    createdAt: Date.now()
  };
  const rest = listBindings().filter(
    (item) => item.accountId !== account.id && item.profileId !== profileId
  );
  writeBindings([...rest, binding]);
  return binding;
}

export function removeBindingForAccount(accountId: string): void {
  writeBindings(listBindings().filter((item) => item.accountId !== accountId));
  if (safeGet(ACTIVE_ACCOUNT_KEY) === accountId) clearActiveAccount();
}

export function removeBindingForProfile(profileId: string): void {
  writeBindings(listBindings().filter((item) => item.profileId !== profileId));
  const activeId = safeGet(ACTIVE_ACCOUNT_KEY);
  if (activeId && !findBindingByAccount(activeId)) clearActiveAccount();
}

export function unboundProfiles(): ProfileMeta[] {
  const bindings = listBindings();
  const bound = new Set(bindings.map((item) => item.profileId));
  return listProfiles().filter((profile) => !bound.has(profile.id));
}

export function readSession(): AccountSession | null {
  const raw = parseJson(safeGet(ACCOUNT_SESSION_KEY));
  if (!isRecord(raw)) return null;
  if (typeof raw.accountId !== 'string' || !ACCOUNT_ID_RE.test(raw.accountId)) return null;
  if (typeof raw.token !== 'string' || !raw.token || raw.token.length > 2048) return null;
  if (typeof raw.expiresAt !== 'number' || !Number.isFinite(raw.expiresAt)) return null;
  return { accountId: raw.accountId, token: raw.token, expiresAt: raw.expiresAt };
}

export function saveSession(session: AccountSession): void {
  safeSet(ACCOUNT_SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  safeRemove(ACCOUNT_SESSION_KEY);
}

export function sessionValid(session: AccountSession | null, now = Date.now()): boolean {
  return Boolean(session && session.expiresAt > now);
}

function parseAccount(value: unknown): Account | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || !ACCOUNT_ID_RE.test(value.id)) return null;
  if (typeof value.username !== 'string' || validateUsername(value.username) !== null) return null;
  return {
    id: value.id,
    username: normalizeUsername(value.username),
    createdAt:
      typeof value.createdAt === 'number' && Number.isFinite(value.createdAt) ? value.createdAt : 0
  };
}

function parseAuthPayload(value: unknown): { account: Account; session: AccountSession } {
  if (!isRecord(value) || !isRecord(value.account)) {
    throw new AccountsError('Сервер аккаунтов вернул неожиданный ответ.');
  }
  const account = parseAccount(value.account);
  if (!account) throw new AccountsError('Сервер аккаунтов вернул неожиданный ответ.');
  if (typeof value.token !== 'string' || !value.token) {
    throw new AccountsError('Сервер аккаунтов не выдал ключ сессии.');
  }
  if (typeof value.expiresAt !== 'number' || !Number.isFinite(value.expiresAt)) {
    throw new AccountsError('Сервер аккаунтов не указал срок действия сессии.');
  }
  return {
    account,
    session: { accountId: account.id, token: value.token, expiresAt: value.expiresAt }
  };
}

async function readResponse(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function errorMessage(status: number, payload: unknown, fallback: string): string {
  if (isRecord(payload) && typeof payload.error === 'string' && payload.error.trim()) {
    return payload.error.trim();
  }
  if (status === 401) return 'Неверное имя пользователя или пароль.';
  if (status === 409) return 'Такое имя уже занято.';
  if (status === 429) return 'Слишком много попыток. Попробуйте позже.';
  if (status >= 500) return 'Сервер аккаунтов временно недоступен. Попробуйте позже.';
  return fallback;
}

async function apiRequest(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; token?: string } = {}
): Promise<{ status: number; payload: unknown }> {
  const base = getAccountsUrl();
  const urlProblem = validateAccountsUrl(base);
  if (urlProblem) throw new AccountsError(urlProblem);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const res = await fetch(`${base}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      mode: 'cors'
    });
    return { status: res.status, payload: await readResponse(res) };
  } catch (error) {
    if (error instanceof AccountsError) throw error;
    const reason =
      error instanceof DOMException && error.name === 'AbortError'
        ? 'Сервер аккаунтов не ответил вовремя.'
        : `Не удалось связаться с сервером аккаунтов (${base}). ` +
          (/(^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$))/i.test(base)
            ? 'Запустите сервер аккаунтов на этом компьютере (npm run accounts:server) или укажите HTTPS-адрес своего сервера. С телефона localhost недоступен.'
            : 'Проверьте адрес и подключение.');
    throw new AccountsError(reason);
  } finally {
    clearTimeout(timer);
  }
}

export async function registerAccount(
  username: string,
  password: string
): Promise<{ account: Account; session: AccountSession }> {
  const nameProblem = validateUsername(username);
  if (nameProblem) throw new AccountsError(nameProblem);
  const passwordProblem = validatePassword(password);
  if (passwordProblem) throw new AccountsError(passwordProblem);
  const res = await apiRequest('/api/accounts/register', {
    method: 'POST',
    body: { username: normalizeUsername(username), password }
  });
  if (res.status !== 201) {
    throw new AccountsError(
      errorMessage(res.status, res.payload, 'Не удалось создать аккаунт.'),
      res.status
    );
  }
  return parseAuthPayload(res.payload);
}

export async function loginAccount(
  username: string,
  password: string
): Promise<{ account: Account; session: AccountSession }> {
  const name = normalizeUsername(username);
  if (!name || typeof password !== 'string' || !password) {
    throw new AccountsError('Введите имя пользователя и пароль.');
  }
  const res = await apiRequest('/api/accounts/login', {
    method: 'POST',
    body: { username: name, password }
  });
  if (res.status !== 200) {
    throw new AccountsError(
      errorMessage(res.status, res.payload, 'Не удалось войти в аккаунт.'),
      res.status
    );
  }
  return parseAuthPayload(res.payload);
}

export async function fetchAccount(session: AccountSession): Promise<Account> {
  const res = await apiRequest('/api/accounts/me', { token: session.token });
  if (res.status !== 200 || !isRecord(res.payload)) {
    throw new AccountsError(
      errorMessage(res.status, res.payload, 'Не удалось проверить аккаунт.'),
      res.status
    );
  }
  const account = parseAccount(res.payload.account);
  if (!account) throw new AccountsError('Сервер аккаунтов вернул неожиданный ответ.');
  return account;
}

export async function logoutAccount(session: AccountSession): Promise<void> {
  await apiRequest('/api/accounts/logout', { method: 'POST', token: session.token });
}

export async function deleteAccount(session: AccountSession, password: string): Promise<void> {
  const res = await apiRequest('/api/accounts/delete', {
    method: 'POST',
    token: session.token,
    body: { password }
  });
  if (res.status !== 204) {
    throw new AccountsError(
      errorMessage(res.status, res.payload, 'Не удалось удалить аккаунт.'),
      res.status
    );
  }
}

/** Проверяет пароль через вход и удаляет аккаунт на сервере (для настроек). */
export async function deleteAccountWithPassword(username: string, password: string): Promise<void> {
  const { session } = await loginAccount(username, password);
  await deleteAccount(session, password);
}
