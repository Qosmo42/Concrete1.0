import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  attemptUnlock,
  changePin,
  createUser,
  getLockCooldown,
  isLockOnBackground,
  lockApp,
  removeUser,
  setLockOnBackground,
  setupPin,
  validatePin
} from '../src/lib/lock';
import { DEFAULT_COLLAPSED_CATEGORIES } from '../src/data/categories';
import { DEFAULT_SETTINGS, type Card } from '../src/types';
import {
  DEFAULT_PROFILE_ID,
  LOCK_GUARD_KEY,
  getActiveProfileId,
  getLockState,
  listProfiles,
  profileKeys,
  renameProfile,
  saveVault,
  setActiveProfileId,
  type VaultData
} from '../src/lib/vault';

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

function card(id: string, name: string): Card {
  return {
    id,
    name,
    category: 'food',
    code: { sym: 'ean13', value: '4600000000018' },
    favorite: false,
    favoriteOrder: 0,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000
  };
}

function vault(cards: Card[]): VaultData {
  return {
    version: 1,
    cards,
    settings: { ...DEFAULT_SETTINGS },
    passUrl: 'https://pass.example/api',
    passToken: 'token',
    collapsed: [...DEFAULT_COLLAPSED_CATEGORIES]
  };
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

describe('несколько пользователей на одном устройстве', () => {
  it('создаёт отдельные PIN, ключи и зашифрованные хранилища', async () => {
    await expect(createUser('  ', '1111')).rejects.toThrow('имя');
    await expect(createUser('Аня', '12')).rejects.toThrow('не короче');
    expect(validatePin('1111')).toBeNull();

    const anya = await createUser('Аня', '1111');
    expect(anya.profile.name).toBe('Аня');
    expect(anya.data.cards).toEqual([]);
    expect(anya.data.collapsed).toEqual(DEFAULT_COLLAPSED_CATEGORIES);
    expect(anya.data.settings.homeMode).toBe('frequent');
    expect(anya.data.settings.homeCardIds).toEqual([]);
    expect(profileKeys(anya.profile.id).guard).toBe(`${LOCK_GUARD_KEY}_${anya.profile.id}`);
    expect(localStorage.getItem(profileKeys(anya.profile.id).vault)).toBeTruthy();

    await saveVault(vault([card('a1', 'Пятёрочка')]), anya.profile.id);

    const boris = await createUser('Боря', '2222', false);
    expect(boris.profile.id).not.toBe(anya.profile.id);
    expect(listProfiles().map((p) => p.name).sort()).toEqual(['Аня', 'Боря']);
    expect(isLockOnBackground(anya.profile.id)).toBe(true);
    expect(isLockOnBackground(boris.profile.id)).toBe(false);
    expect(localStorage.getItem(profileKeys(boris.profile.id).vault)).toBeTruthy();
    expect(localStorage.getItem(profileKeys(boris.profile.id).lock)).toBeTruthy();

    await saveVault(vault([card('b1', 'Лента')]), boris.profile.id);

    setLockOnBackground(false, anya.profile.id);
    expect(isLockOnBackground(anya.profile.id)).toBe(false);
    expect(isLockOnBackground(boris.profile.id)).toBe(false);

    lockApp();
    expect((await attemptUnlock('2222', 1_000, anya.profile.id)).ok).toBe(false);
    expect((await attemptUnlock('1111', 1_000, boris.profile.id)).ok).toBe(false);

    const anyaUnlocked = await attemptUnlock('1111', 1_000, anya.profile.id);
    expect(anyaUnlocked.ok).toBe(true);
    expect(anyaUnlocked.data?.cards.map((c) => c.name)).toEqual(['Пятёрочка']);

    // Сессия открытого пользователя не даёт менять PIN или сохранять данные чужого.
    await expect(changePin('2222', '3333', boris.profile.id)).rejects.toThrow('разблокируйте');
    await expect(saveVault(vault([]), boris.profile.id)).rejects.toThrow('заблокировано');

    await changePin('1111', '9999', anya.profile.id);
    lockApp();
    expect((await attemptUnlock('1111', 2_000, anya.profile.id)).ok).toBe(false);
    const anyaNew = await attemptUnlock('9999', 2_000, anya.profile.id);
    expect(anyaNew.ok).toBe(true);
    expect(anyaNew.data?.cards[0].name).toBe('Пятёрочка');

    lockApp();
    const borisUnlocked = await attemptUnlock('2222', 2_000, boris.profile.id);
    expect(borisUnlocked.ok).toBe(true);
    expect(borisUnlocked.data?.cards.map((c) => c.name)).toEqual(['Лента']);

    await expect(
      attemptUnlock('2222', 2_000, anya.profile.id)
    ).resolves.toMatchObject({ ok: false, attemptsLeft: 4 });
    await expect(
      attemptUnlock('2222', 2_000, boris.profile.id)
    ).resolves.toMatchObject({ ok: true, attemptsLeft: 5 });
  });

  it('хранит паузу после ошибок отдельно для каждого пользователя', async () => {
    const anya = await createUser('Аня', '1111');
    const boris = await createUser('Боря', '2222');
    const t0 = 5_000_000;

    for (let i = 0; i < 4; i++) {
      const bad = await attemptUnlock('0000', t0, anya.profile.id);
      expect(bad.attemptsLeft).toBe(4 - i);
    }
    const blocked = await attemptUnlock('0000', t0, anya.profile.id);
    expect(blocked.cooldownMs).toBe(30_000);
    expect(getLockCooldown(t0, anya.profile.id)).toBe(30_000);
    expect(getLockCooldown(t0, boris.profile.id)).toBe(0);
    expect((await attemptUnlock('1111', t0, anya.profile.id)).ok).toBe(false);
    expect((await attemptUnlock('2222', t0, boris.profile.id)).ok).toBe(true);
    expect(localStorage.getItem(profileKeys(anya.profile.id).guard)).not.toBeNull();
    expect(localStorage.getItem(profileKeys(anya.profile.id).guard)).not.toBe(
      localStorage.getItem(LOCK_GUARD_KEY)
    );
  });

  it('переименовывает и удаляет только выбранного пользователя', async () => {
    const anya = await createUser('Аня', '1111');
    await saveVault(vault([card('a1', 'Ашан')]), anya.profile.id);
    const boris = await createUser('Боря', '2222');
    await saveVault(vault([card('b1', 'Магнит')]), boris.profile.id);
    lockApp();

    await attemptUnlock('0000', 3_000, boris.profile.id);
    await renameProfile(boris.profile.id, '  Борис  ');
    expect(listProfiles().find((p) => p.id === boris.profile.id)?.name).toBe('Борис');
    await expect(renameProfile(boris.profile.id, '   ')).rejects.toThrow('имя');

    const borisKeys = profileKeys(boris.profile.id);
    await removeUser(boris.profile.id);
    expect(listProfiles().map((p) => p.id)).toEqual([anya.profile.id]);
    expect(getLockState(boris.profile.id)).toBe('new');
    expect(localStorage.getItem(borisKeys.vault)).toBeNull();
    expect(localStorage.getItem(borisKeys.lock)).toBeNull();
    expect(localStorage.getItem(borisKeys.guard)).toBeNull();
    await expect(attemptUnlock('2222', 3_000, boris.profile.id)).rejects.toThrow('не настроено');

    const anyaUnlocked = await attemptUnlock('1111', 3_000, anya.profile.id);
    expect(anyaUnlocked.ok).toBe(true);
    expect(anyaUnlocked.data?.cards[0].name).toBe('Ашан');
  });

  it('поддерживает прежний основной профиль рядом с новыми и запоминает активного', async () => {
    const main = await setupPin('4321');
    expect(main.collapsed).toEqual(DEFAULT_COLLAPSED_CATEGORIES);
    await saveVault(vault([card('m1', 'Перекрёсток')]), DEFAULT_PROFILE_ID);
    const guest = await createUser('Гость', '1111');

    const profiles = listProfiles();
    expect(profiles).toHaveLength(2);
    expect(profiles.find((p) => p.id === DEFAULT_PROFILE_ID)?.name).toBe('Основной');
    expect(profiles.find((p) => p.id === guest.profile.id)?.name).toBe('Гость');
    expect(profileKeys(DEFAULT_PROFILE_ID).guard).toBe(LOCK_GUARD_KEY);

    // Основной профиль, синтезированный из старых данных, тоже можно переименовать.
    await renameProfile(DEFAULT_PROFILE_ID, 'Хозяин');
    expect(listProfiles().find((p) => p.id === DEFAULT_PROFILE_ID)?.name).toBe('Хозяин');

    setActiveProfileId(guest.profile.id);
    expect(getActiveProfileId()).toBe(guest.profile.id);
    setActiveProfileId('p000000000000');
    expect(getActiveProfileId()).toBe(DEFAULT_PROFILE_ID);

    lockApp();
    const unlockedMain = await attemptUnlock('4321', 4_000, DEFAULT_PROFILE_ID);
    expect(unlockedMain.ok).toBe(true);
    expect(unlockedMain.data?.cards[0].name).toBe('Перекрёсток');
  });
});
