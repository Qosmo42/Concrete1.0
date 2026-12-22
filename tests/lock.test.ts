import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  COOLDOWN_MS,
  LOCK_GUARD_KEY,
  LOCK_KEY,
  MAX_ATTEMPTS,
  attemptUnlock,
  changePin,
  clearAllData,
  getLockCooldown,
  getLockState,
  isLockEnabled,
  isLockOnBackground,
  lockApp,
  setLockOnBackground,
  setupPin,
  validatePin
} from '../src/lib/lock';
import {
  b64ToBytes,
  bytesToB64,
  deriveLegacyHash,
  randomBytes,
  PIN_ITERATIONS
} from '../src/lib/crypto';
import { VAULT_KEY, saveVault, type VaultData } from '../src/lib/vault';
import { DEFAULT_SETTINGS, type Card } from '../src/types';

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

function card(partial: Partial<Card> & Pick<Card, 'id' | 'name'>): Card {
  return {
    category: 'food',
    code: { sym: 'ean13', value: '4600000000018' },
    favorite: false,
    favoriteOrder: 0,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...partial
  };
}

function storedVault(): VaultData {
  return JSON.parse(localStorage.getItem(VAULT_KEY) ?? '{}') as VaultData;
}

beforeEach(() => {
  lockApp();
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
    writable: true
  });
});

afterAll(() => {
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else delete (globalThis as { localStorage?: Storage }).localStorage;
});

describe('PIN-код', () => {
  it('проверяет формат PIN', () => {
    expect(validatePin('123')).toContain('4');
    expect(validatePin('123456789')).toContain('8');
    expect(validatePin('12ab')).toContain('цифр');
    expect(validatePin('1234')).toBeNull();
    expect(validatePin(' 12345678 ')).toBeNull();
  });
});

describe('зашифрованное хранилище', () => {
  it('создаёт случайный ключ, защищает его PIN и переносит старые открытые данные', async () => {
    const legacyCard = card({ id: 'c1', name: 'Пятёрочка', number: '4821482148214821', favorite: true });
    localStorage.setItem('kartochki_cards_fallback', JSON.stringify([legacyCard]));
    localStorage.setItem(
      'kartochki_settings',
      JSON.stringify({ ...DEFAULT_SETTINGS, theme: 'dark', defaultCardId: 'c1' })
    );
    localStorage.setItem('kartochki_pass_url', 'https://pass.example/api');
    localStorage.setItem('kartochki_pass_token', 'secret-pass-token');
    localStorage.setItem('kartochki_collapsed', JSON.stringify(['c1']));

    expect(getLockState()).toBe('new');
    const data = await setupPin('4826');
    expect(data.cards).toEqual([legacyCard]);
    expect(data.settings.theme).toBe('dark');
    expect(data.settings.defaultCardId).toBe('c1');
    expect(data.passUrl).toBe('https://pass.example/api');
    expect(data.passToken).toBe('secret-pass-token');
    expect(data.collapsed).toEqual(['c1']);

    const rawVault = localStorage.getItem(VAULT_KEY) ?? '';
    expect(rawVault).not.toContain('4821482148214821');
    expect(rawVault).not.toContain('Пятёрочка');
    expect(rawVault).not.toContain('secret-pass-token');
    expect(rawVault).not.toContain('4826');

    const rawLock = localStorage.getItem(LOCK_KEY) ?? '';
    expect(rawLock).not.toContain('4826');
    const cfg = JSON.parse(rawLock) as {
      v: number;
      enabled: boolean;
      salt: string;
      iterations: number;
      wrappedKey: { iv: string; data: string };
      lockOnBackground: boolean;
    };
    expect(cfg.v).toBe(2);
    expect(cfg.enabled).toBe(true);
    expect(cfg.salt).not.toBe(cfg.wrappedKey.data);
    expect(atob(cfg.salt)).toHaveLength(16);
    expect(atob(cfg.wrappedKey.iv)).toHaveLength(12);
    expect(atob(cfg.wrappedKey.data)).toHaveLength(48);
    expect(cfg.iterations).toBe(PIN_ITERATIONS);
    expect(cfg.iterations).toBeGreaterThanOrEqual(600_000);
    expect(cfg.lockOnBackground).toBe(true);

    for (const key of [
      'kartochki_cards_fallback',
      'kartochki_settings',
      'kartochki_pass_url',
      'kartochki_pass_token',
      'kartochki_collapsed'
    ]) {
      expect(localStorage.getItem(key)).toBeNull();
    }
    expect(getLockState()).toBe('locked');
    expect(isLockEnabled()).toBe(true);
    expect(isLockOnBackground()).toBe(true);

    // Повторная настройка поверх существующего хранилища запрещена.
    await expect(setupPin('1111')).rejects.toThrow('уже создано');
    await expect(setupPin('12')).rejects.toThrow('не короче');
  });

  it('шифрует новые сохранения: файл меняется и не содержит открытых данных', async () => {
    await setupPin('4826');
    const before = localStorage.getItem(VAULT_KEY) ?? '';
    const updated: VaultData = {
      version: 1,
      cards: [card({ id: 'new', name: 'Магнит', number: '9999888877776666' })],
      settings: { ...DEFAULT_SETTINGS, theme: 'light' },
      passUrl: 'https://pass.example/api',
      passToken: 'token-2',
      collapsed: ['new']
    };
    await saveVault(updated);
    const after = localStorage.getItem(VAULT_KEY) ?? '';
    expect(after).not.toBe(before);
    expect(after).not.toContain('9999888877776666');
    expect(after).not.toContain('Магнит');
    expect(after).not.toContain('token-2');

    lockApp();
    const result = await attemptUnlock('4826');
    expect(result.ok).toBe(true);
    expect(result.data).toEqual(updated);
  });

  it('открывается только верным PIN и меняет PIN без перешифровки данных', async () => {
    await setupPin('5931');
    await saveVault({
      version: 1,
      cards: [card({ id: 'a', name: 'Лента', number: '1111222233334444' })],
      settings: { ...DEFAULT_SETTINGS },
      passUrl: 'http://localhost:8787',
      passToken: 'tok',
      collapsed: []
    });
    const vaultBeforePinChange = localStorage.getItem(VAULT_KEY);

    lockApp();
    expect(getLockState()).toBe('locked');
    await expect(
      saveVault({
        version: 1,
        cards: [],
        settings: { ...DEFAULT_SETTINGS },
        passUrl: '',
        passToken: '',
        collapsed: []
      })
    ).rejects.toThrow('заблокировано');

    const wrong = await attemptUnlock('5932');
    expect(wrong.ok).toBe(false);
    expect(wrong.attemptsLeft).toBe(MAX_ATTEMPTS - 1);
    expect(wrong.data).toBeUndefined();
    expect(getLockState()).toBe('locked');

    const ok = await attemptUnlock('5931');
    expect(ok.ok).toBe(true);
    expect(ok.data?.cards[0].number).toBe('1111222233334444');

    await expect(changePin('0000', '2468')).rejects.toThrow('Неверный текущий');
    await expect(changePin('5931', '12')).rejects.toThrow('не короче');
    await changePin('5931', '2468');
    // Данные перешифровывать не пришлось: шифротекст тот же, изменилась только обёртка DEK.
    expect(localStorage.getItem(VAULT_KEY)).toBe(vaultBeforePinChange);

    lockApp();
    const oldPin = await attemptUnlock('5931');
    expect(oldPin.ok).toBe(false);
    const newPin = await attemptUnlock('2468');
    expect(newPin.ok).toBe(true);
    expect(newPin.data?.cards[0].name).toBe('Лента');
    expect(newPin.data?.passToken).toBe('tok');
  });

  it('переключает автоблокировку при сворачивании и сохраняет настройку в конфиге', async () => {
    expect(isLockEnabled()).toBe(false);
    setLockOnBackground(false);
    expect(isLockOnBackground()).toBe(true);

    await setupPin('2468', true);
    expect(isLockOnBackground()).toBe(true);
    setLockOnBackground(false);
    expect(isLockOnBackground()).toBe(false);

    lockApp();
    await attemptUnlock('2468');
    expect(isLockOnBackground()).toBe(false);

    setLockOnBackground(true);
    expect(isLockOnBackground()).toBe(true);
  });

  it('ограничивает перебор попыток и сохраняет паузу после перезагрузки', async () => {
    await setupPin('1234');
    lockApp();
    const t0 = 5_000_000;

    for (let i = 0; i < MAX_ATTEMPTS - 1; i++) {
      const result = await attemptUnlock('0000', t0);
      expect(result.ok).toBe(false);
      expect(result.attemptsLeft).toBe(MAX_ATTEMPTS - 1 - i);
      expect(result.cooldownMs).toBe(0);
      expect(getLockCooldown(t0)).toBe(0);
    }

    const fifth = await attemptUnlock('0000', t0);
    expect(fifth.ok).toBe(false);
    expect(fifth.attemptsLeft).toBe(0);
    expect(fifth.cooldownMs).toBe(COOLDOWN_MS);
    expect(getLockCooldown(t0)).toBe(COOLDOWN_MS);
    expect(localStorage.getItem(LOCK_GUARD_KEY)).not.toBeNull();

    // Кулдаун переживает перезагрузку и блокирует даже верный PIN.
    const during = await attemptUnlock('1234', t0 + 10_000);
    expect(during.ok).toBe(false);
    expect(during.cooldownMs).toBe(COOLDOWN_MS - 10_000);
    expect(getLockCooldown(t0 + 29_999)).toBe(1);

    const after = await attemptUnlock('1234', t0 + COOLDOWN_MS);
    expect(after.ok).toBe(true);
    expect(getLockCooldown(t0 + COOLDOWN_MS)).toBe(0);
    expect(localStorage.getItem(LOCK_GUARD_KEY)).toBeNull();
  });

  it('сбрасывает счётчик неудач после успешного входа', async () => {
    await setupPin('1234');
    lockApp();
    expect((await attemptUnlock('0000')).attemptsLeft).toBe(4);
    expect((await attemptUnlock('0000')).attemptsLeft).toBe(3);
    expect((await attemptUnlock('1234')).ok).toBe(true);
    expect(localStorage.getItem(LOCK_GUARD_KEY)).toBeNull();
    lockApp();
    expect((await attemptUnlock('0000')).attemptsLeft).toBe(4);
  });
});

describe('миграция и повреждения', () => {
  it('переносит старое PIN-хранилище v1 в зашифрованное v2', async () => {
    const salt = randomBytes(16);
    const hash = await deriveLegacyHash('1111', salt, 210_000);
    localStorage.setItem(
      LOCK_KEY,
      JSON.stringify({
        enabled: true,
        salt: bytesToB64(salt),
        hash: bytesToB64(hash),
        iterations: 210_000,
        lockOnBackground: false
      })
    );
    const legacyCard = card({ id: 'old', name: 'Ашан', number: '5555666677778888' });
    localStorage.setItem('kartochki_cards_fallback', JSON.stringify([legacyCard]));
    localStorage.setItem('kartochki_pass_token', 'legacy-token');

    expect(getLockState()).toBe('legacy');
    const wrong = await attemptUnlock('0000');
    expect(wrong.ok).toBe(false);
    expect(wrong.attemptsLeft).toBe(MAX_ATTEMPTS - 1);
    expect(getLockState()).toBe('legacy');

    const ok = await attemptUnlock('1111');
    expect(ok.ok).toBe(true);
    expect(ok.data?.cards).toEqual([legacyCard]);
    expect(ok.data?.passToken).toBe('legacy-token');

    const cfg = JSON.parse(localStorage.getItem(LOCK_KEY) ?? '{}') as {
      v: number;
      iterations: number;
      lockOnBackground: boolean;
      wrappedKey: { data: string };
    };
    expect(cfg.v).toBe(2);
    expect(cfg.iterations).toBe(PIN_ITERATIONS);
    expect(cfg.lockOnBackground).toBe(false);
    expect(atob(cfg.wrappedKey.data)).toHaveLength(48);
    expect(localStorage.getItem('kartochki_cards_fallback')).toBeNull();
    expect(localStorage.getItem('kartochki_pass_token')).toBeNull();
    const rawVault = localStorage.getItem(VAULT_KEY) ?? '';
    expect(rawVault).not.toContain('5555666677778888');
    expect(getLockState()).toBe('locked');

    lockApp();
    const again = await attemptUnlock('1111');
    expect(again.ok).toBe(true);
    expect(again.data?.cards[0].name).toBe('Ашан');
  });

  it('сообщает о повреждённом хранилище и не пускает без конфига', async () => {
    localStorage.setItem(VAULT_KEY, JSON.stringify({ v: 1, iv: 'AA==', data: 'AA==' }));
    expect(getLockState()).toBe('corrupt');
    await expect(attemptUnlock('1234')).rejects.toThrow('повреждено');

    localStorage.clear();
    localStorage.setItem(LOCK_KEY, '{"v":2,"enabled":true,"salt":"x"}');
    expect(getLockState()).toBe('corrupt');

    localStorage.clear();
    localStorage.setItem(LOCK_KEY, 'не json');
    expect(getLockState()).toBe('corrupt');
  });

  it('не принимает верный PIN, если шифротекст подменён', async () => {
    await setupPin('5931');
    const raw = JSON.parse(localStorage.getItem(VAULT_KEY) ?? '{}') as {
      v: number;
      iv: string;
      data: string;
    };
    const bytes = b64ToBytes(raw.data) as Uint8Array;
    bytes[0] ^= 0xff;
    localStorage.setItem(VAULT_KEY, JSON.stringify({ ...raw, data: bytesToB64(bytes) }));
    lockApp();
    await expect(attemptUnlock('5931')).rejects.toThrow('расшифровать');
    expect(storedVault()).toBeTruthy();
  });

  it('полностью стирает все данные приложения и ключи', async () => {
    await setupPin('4826');
    await saveVault({
      version: 1,
      cards: [card({ id: 'a', name: 'Лента' })],
      settings: { ...DEFAULT_SETTINGS, defaultCardId: 'a' },
      passUrl: 'https://pass.example/api',
      passToken: 'tok',
      collapsed: []
    });
    localStorage.setItem('kartochki_stats_consent', 'granted');
    localStorage.setItem('other_app_key', 'keep');

    await clearAllData();
    expect(getLockState()).toBe('new');
    expect(storedVault()).toEqual({});
    const left: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) left.push(key);
    }
    expect(left).toEqual(['other_app_key']);
    await expect(
      saveVault({
        version: 1,
        cards: [],
        settings: { ...DEFAULT_SETTINGS },
        passUrl: '',
        passToken: '',
        collapsed: []
      })
    ).rejects.toThrow('заблокировано');
  });
});
