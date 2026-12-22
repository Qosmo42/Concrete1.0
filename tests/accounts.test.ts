import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCOUNTS_STORAGE_KEY,
  ACCOUNT_SESSION_KEY,
  ACCOUNTS_URL_KEY,
  bindAccount,
  clearActiveAccount,
  clearSession,
  deleteAccount,
  deleteAccountWithPassword,
  findBindingByAccount,
  findBindingByProfile,
  getAccountsUrl,
  getActiveBinding,
  listBindings,
  loginAccount,
  logoutAccount,
  readSession,
  registerAccount,
  removeBindingForAccount,
  removeBindingForProfile,
  resetAccountsUrl,
  saveSession,
  sessionValid,
  setAccountsUrl,
  setActiveAccountId,
  unboundProfiles,
  validateAccountsUrl,
  validatePassword,
  validateUsername,
  type Account
} from '../src/lib/accounts';
import { createUser, removeUser } from '../src/lib/lock';
import { DEFAULT_PROFILE_ID, listProfiles } from '../src/lib/vault';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

const ACCOUNT: Account = { id: 'a1b2c3d4e5f60718', username: 'Аня', createdAt: 1_700_000_000_000 };

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(payload === undefined ? null : JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

beforeEach(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
    writable: true
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else delete (globalThis as { localStorage?: Storage }).localStorage;
});

describe('адрес сервера аккаунтов', () => {
  it('по умолчанию ведёт на локальный сервер и запоминает выбранный HTTPS-адрес', () => {
    expect(getAccountsUrl()).toMatch(/:8790$/);
    expect(validateAccountsUrl('https://cards.example')).toBeNull();
    expect(validateAccountsUrl('https://cards.example/')).toBeNull();
    expect(validateAccountsUrl('http://localhost:8790')).toBeNull();
    expect(validateAccountsUrl('http://127.0.0.1:8790')).toBeNull();
    expect(validateAccountsUrl('http://[::1]:8790')).toBeNull();

    expect(validateAccountsUrl('http://cards.example')).toContain('HTTPS');
    expect(validateAccountsUrl('ftp://cards.example')).toContain('HTTPS');
    expect(validateAccountsUrl('https://user:pass@cards.example')).toContain('логин и пароль');
    expect(validateAccountsUrl('not a url')).toContain('полный адрес');
    expect(validateAccountsUrl('')).toContain('полный адрес');

    expect(setAccountsUrl('  https://cards.example/  ')).toBe('https://cards.example');
    expect(getAccountsUrl()).toBe('https://cards.example');
    expect(localStorage.getItem(ACCOUNTS_URL_KEY)).toBe('https://cards.example');

    expect(() => setAccountsUrl('http://evil.example')).toThrow('HTTPS');
    expect(getAccountsUrl()).toBe('https://cards.example');

    resetAccountsUrl();
    expect(getAccountsUrl()).toMatch(/:8790$/);
  });
});

describe('проверка имени и пароля', () => {
  it('принимает русские буквы, цифры и знаки . _ - и требует пароль от 8 символов', () => {
    expect(validateUsername('Аня')).toBeNull();
    expect(validateUsername('user.name_1-2')).toBeNull();
    expect(validateUsername('  Аня  ')).toBeNull();
    expect(validateUsername('аб')).toContain('не короче');
    expect(validateUsername('а'.repeat(33))).toContain('не длиннее');
    expect(validateUsername('Аня Мир')).toContain('можно использовать');

    expect(validatePassword('12345678')).toBeNull();
    expect(validatePassword('1234567')).toContain('не короче');
    expect(validatePassword('x'.repeat(129))).toContain('не длиннее');
    expect(validatePassword('')).toContain('Введите пароль');
  });
});

describe('привязка аккаунтов к локальным профилям', () => {
  it('один профиль — один аккаунт, активный аккаунт хранится отдельно', async () => {
    const anya = await createUser('Аня', '1111', false);
    const boris = await createUser('Боря', '2222', false);
    expect(unboundProfiles().map((p) => p.id).sort()).toEqual(
      [anya.profile.id, boris.profile.id].sort()
    );

    const binding = bindAccount(ACCOUNT, anya.profile.id);
    expect(findBindingByAccount(ACCOUNT.id)?.profileId).toBe(anya.profile.id);
    expect(findBindingByProfile(anya.profile.id)?.accountId).toBe(ACCOUNT.id);
    expect(unboundProfiles().map((p) => p.id)).not.toContain(anya.profile.id);

    setActiveAccountId(ACCOUNT.id);
    expect(getActiveBinding()).toEqual(binding);

    // Тот же профиль нельзя привязать ко второму аккаунту: привязка переходит новому.
    const second: Account = { id: 'ffffffffffffffff', username: 'Боря', createdAt: 1 };
    bindAccount(second, anya.profile.id);
    expect(listBindings()).toHaveLength(1);
    expect(findBindingByProfile(anya.profile.id)?.accountId).toBe(second.id);
    expect(findBindingByAccount(ACCOUNT.id)).toBeNull();

    // Активный аккаунт без привязки сбрасывается.
    setActiveAccountId(second.id);
    expect(getActiveBinding()?.accountId).toBe(second.id);
    removeBindingForAccount(second.id);
    expect(getActiveBinding()).toBeNull();
    expect(localStorage.getItem(ACCOUNTS_STORAGE_KEY)).toBe('[]');
  });

  it('игнорирует повреждённые записи и очищает привязку удалённого профиля', async () => {
    const anya = await createUser('Аня', '1111', false);
    localStorage.setItem(
      ACCOUNTS_STORAGE_KEY,
      JSON.stringify([{ accountId: 'bad', profileId: 'x' }, null, { accountId: ACCOUNT.id, username: 'Аня', profileId: anya.profile.id, createdAt: 1 }])
    );
    expect(listBindings()).toHaveLength(1);
    expect(findBindingByProfile(anya.profile.id)?.username).toBe('Аня');

    setActiveAccountId(ACCOUNT.id);
    removeBindingForProfile(anya.profile.id);
    expect(getActiveBinding()).toBeNull();

    bindAccount(ACCOUNT, anya.profile.id);
    await removeUser(anya.profile.id);
    expect(listProfiles().some((p) => p.id === anya.profile.id)).toBe(false);
    expect(unboundProfiles().some((p) => p.id === anya.profile.id)).toBe(false);

    localStorage.setItem(ACCOUNTS_STORAGE_KEY, '{');
    expect(listBindings()).toEqual([]);
  });

  it('понимает прежний основной профиль', () => {
    const binding = bindAccount(ACCOUNT, DEFAULT_PROFILE_ID);
    expect(binding.profileId).toBe(DEFAULT_PROFILE_ID);
    clearActiveAccount();
    expect(getActiveBinding()).toBeNull();
  });
});

describe('сессия аккаунта', () => {
  it('сохраняет, читает и проверяет срок сессии', () => {
    expect(readSession()).toBeNull();
    const session = { accountId: ACCOUNT.id, token: 't0ken', expiresAt: 2_000 };
    saveSession(session);
    expect(readSession()).toEqual(session);
    expect(sessionValid(readSession(), 1_000)).toBe(true);
    expect(sessionValid(readSession(), 2_000)).toBe(false);
    expect(sessionValid(null, 1_000)).toBe(false);

    clearSession();
    expect(readSession()).toBeNull();
    expect(localStorage.getItem(ACCOUNT_SESSION_KEY)).toBeNull();

    localStorage.setItem(ACCOUNT_SESSION_KEY, JSON.stringify({ accountId: 'x', token: 't', expiresAt: 1 }));
    expect(readSession()).toBeNull();
  });
});

describe('запросы к серверу аккаунтов', () => {
  it('регистрирует и входит, отправляя только имя и пароль', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return jsonResponse(201, {
        account: ACCOUNT,
        token: 'token-1',
        expiresAt: 5_000
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await registerAccount('  Аня  ', 'password1');
    expect(result.account).toEqual(ACCOUNT);
    expect(result.session).toEqual({ accountId: ACCOUNT.id, token: 'token-1', expiresAt: 5_000 });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toMatch(/\/api\/accounts\/register$/);
    expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ username: 'Аня', password: 'password1' });
    expect(calls[0].init.credentials).toBe('omit');

    fetchMock.mockImplementationOnce(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return jsonResponse(200, { account: ACCOUNT, token: 'token-2', expiresAt: 6_000 });
    });
    const login = await loginAccount('Аня', 'password1');
    expect(login.session.token).toBe('token-2');
    expect(calls[1].url).toMatch(/\/api\/accounts\/login$/);

    await expect(registerAccount('аб', 'password1')).rejects.toThrow('не короче');
    await expect(loginAccount('Аня', 'short')).rejects.toThrow('Не удалось войти');
    expect(calls).toHaveLength(3);
  });

  it('показывает понятные ошибки сервера и сети', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(409, { error: 'Такое имя уже занято.' })));
    await expect(registerAccount('Аня', 'password1')).rejects.toThrow('уже занято');

    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(401, {})));
    await expect(loginAccount('Аня', 'password1')).rejects.toThrow('Неверное имя пользователя или пароль.');

    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(429, {})));
    await expect(loginAccount('Аня', 'password1')).rejects.toThrow('Слишком много попыток');

    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(500, {})));
    await expect(loginAccount('Аня', 'password1')).rejects.toThrow('временно недоступен');

    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, { account: ACCOUNT })));
    await expect(loginAccount('Аня', 'password1')).rejects.toThrow('ключ сессии');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('network down');
      })
    );
    await expect(loginAccount('Аня', 'password1')).rejects.toThrow('Не удалось связаться');
  });

  it('выходит, удаляет аккаунт и проверяет пароль повторным входом', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const session = { accountId: ACCOUNT.id, token: 'tok', expiresAt: Date.now() + 1000 };
    await logoutAccount(session);
    const logoutInit = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(logoutInit.method).toBe('POST');
    expect((logoutInit.headers as Record<string, string>).Authorization).toBe('Bearer tok');

    fetchMock.mockClear();
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/login')) {
        return jsonResponse(200, { account: ACCOUNT, token: 'fresh', expiresAt: 9_000 });
      }
      return new Response(null, { status: 204 });
    });
    await deleteAccountWithPassword('Аня', 'password1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const deleteCall = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(String(deleteCall[0])).toMatch(/\/delete$/);
    expect((deleteCall[1].headers as Record<string, string>).Authorization).toBe('Bearer fresh');
    expect(JSON.parse(String(deleteCall[1].body))).toEqual({ password: 'password1' });

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { error: 'Неверный пароль.' }));
    await expect(deleteAccount(session, 'wrongpass')).rejects.toThrow('Неверный пароль');
  });
});
