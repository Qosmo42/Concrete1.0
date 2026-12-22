import { DEFAULT_COLLAPSED_CATEGORIES } from '../data/categories';
import { DEFAULT_SETTINGS, type Card, type HomeMode, type Settings, type ThemeMode } from '../types';
import { PASS_SERVICE_URL } from '../config';
import {
  PIN_ITERATIONS,
  SALT_BYTES,
  b64ToBytes,
  bytesToB64,
  constantTimeEqual,
  decryptJson,
  deriveKek,
  deriveLegacyHash,
  encryptJson,
  generateDek,
  isIterationsValid,
  randomBytes,
  unwrapDek,
  wrapDek,
  type EncryptedBlob
} from './crypto';

export const VAULT_KEY = 'kartochki_vault';
export const LOCK_KEY = 'kartochki_lock';
export const LOCK_GUARD_KEY = 'kartochki_lock_guard';
export const PROFILES_KEY = 'kartochki_profiles';
export const ACTIVE_PROFILE_KEY = 'kartochki_active_profile';
export const DEFAULT_PROFILE_ID = 'default';
export const LEGACY_DB_NAME = 'kartochki';

const LEGACY_KEYS = {
  cards: 'kartochki_cards_fallback',
  settings: 'kartochki_settings',
  passUrl: 'kartochki_pass_url',
  passToken: 'kartochki_pass_token',
  collapsed: 'kartochki_collapsed'
} as const;

const VAULT_VERSION = 1;
const PROFILE_ID_RE = /^[a-z0-9_-]{1,40}$/;

export interface ProfileMeta {
  id: string;
  name: string;
  createdAt: number;
}

export interface ProfileKeys {
  vault: string;
  lock: string;
  guard: string;
}

export interface VaultData {
  version: 1;
  cards: Card[];
  settings: Settings;
  passUrl: string;
  passToken: string;
  collapsed: string[];
}

export interface LockConfigV2 {
  v: 2;
  enabled: true;
  salt: string;
  iterations: number;
  wrappedKey: EncryptedBlob;
  lockOnBackground: boolean;
}

interface LegacyLockConfigV1 {
  enabled: true;
  salt: string;
  hash: string;
  iterations: number;
  lockOnBackground: boolean;
}

export type LockState = 'new' | 'locked' | 'legacy' | 'corrupt';

let sessionDek: CryptoKey | null = null;
let sessionProfileId: string | null = null;
let saveChain: Promise<void> = Promise.resolve();

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  localStorage.setItem(key, value);
}

function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* хранилище недоступно */
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidProfileId(id: string): boolean {
  return PROFILE_ID_RE.test(id);
}

/** Ключи конкретного пользователя. Основной профиль использует прежние ключи (совместимость). */
export function profileKeys(profileId: string = DEFAULT_PROFILE_ID): ProfileKeys {
  if (!isValidProfileId(profileId)) throw new Error('Некорректный профиль пользователя.');
  if (profileId === DEFAULT_PROFILE_ID) {
    return { vault: VAULT_KEY, lock: LOCK_KEY, guard: LOCK_GUARD_KEY };
  }
  return {
    vault: `${VAULT_KEY}_${profileId}`,
    lock: `${LOCK_KEY}_${profileId}`,
    guard: `${LOCK_GUARD_KEY}_${profileId}`
  };
}

function sanitizeProfileName(name: string | undefined, fallback = 'Пользователь'): string {
  const clean = (name ?? '').replace(/\s+/g, ' ').trim().slice(0, 32);
  return clean || fallback;
}

function newProfileId(): string {
  const bytes = randomBytes(6);
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return `p${out}`;
}

function readProfilesRaw(): ProfileMeta[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(safeGet(PROFILES_KEY) ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const out: ProfileMeta[] = [];
  for (const item of parsed) {
    if (!isRecord(item) || typeof item.id !== 'string' || !isValidProfileId(item.id)) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push({
      id: item.id,
      name: sanitizeProfileName(typeof item.name === 'string' ? item.name : undefined),
      createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : 0
    });
  }
  return out;
}

function writeProfiles(profiles: ProfileMeta[]): void {
  try {
    safeSet(PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    /* хранилище недоступно */
  }
}

function upsertProfileMeta(meta: ProfileMeta): void {
  const profiles = readProfilesRaw();
  const index = profiles.findIndex((p) => p.id === meta.id);
  if (index >= 0) profiles[index] = { ...profiles[index], ...meta };
  else profiles.push(meta);
  writeProfiles(profiles);
}

/** Все пользователи на этом устройстве. Старое одиночное хранилище считается профилем «Основной». */
export function listProfiles(): ProfileMeta[] {
  const profiles = readProfilesRaw();
  const hasDefaultData = Boolean(safeGet(VAULT_KEY) || safeGet(LOCK_KEY));
  if (hasDefaultData && !profiles.some((p) => p.id === DEFAULT_PROFILE_ID)) {
    profiles.unshift({ id: DEFAULT_PROFILE_ID, name: 'Основной', createdAt: 0 });
  }
  return profiles;
}

export function getProfile(profileId: string): ProfileMeta | undefined {
  return listProfiles().find((p) => p.id === profileId);
}

export function getActiveProfileId(): string {
  const profiles = listProfiles();
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(ACTIVE_PROFILE_KEY);
  } catch {
    stored = null;
  }
  if (stored && profiles.some((p) => p.id === stored)) return stored;
  return profiles[0]?.id ?? DEFAULT_PROFILE_ID;
}

export function setActiveProfileId(profileId: string): void {
  if (!isValidProfileId(profileId)) return;
  try {
    safeSet(ACTIVE_PROFILE_KEY, profileId);
  } catch {
    /* хранилище недоступно */
  }
}

export async function renameProfile(profileId: string, name: string): Promise<ProfileMeta> {
  const profiles = listProfiles();
  const index = profiles.findIndex((p) => p.id === profileId);
  if (index < 0) throw new Error('Пользователь не найден.');
  const clean = sanitizeProfileName(name, '');
  if (!clean) throw new Error('Укажите имя пользователя.');
  profiles[index] = { ...profiles[index], name: clean };
  writeProfiles(profiles);
  return profiles[index];
}

export function normalizeTheme(value: unknown): ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system' ? value : DEFAULT_SETTINGS.theme;
}

function normalizeHomeMode(value: unknown): HomeMode {
  return value === 'frequent' || value === 'favorites' || value === 'custom' ? value : DEFAULT_SETTINGS.homeMode;
}

function normalizeSettings(raw: unknown): Settings {
  if (!isRecord(raw)) return { ...DEFAULT_SETTINGS, homeCardIds: [] };
  const homeCardIds = Array.isArray(raw.homeCardIds)
    ? raw.homeCardIds.filter((x): x is string => typeof x === 'string').slice(0, 3)
    : [];
  return {
    theme: normalizeTheme(raw.theme),
    defaultCardId: typeof raw.defaultCardId === 'string' ? raw.defaultCardId : undefined,
    homeMode: normalizeHomeMode(raw.homeMode),
    homeCardIds,
    brightnessBoost:
      typeof raw.brightnessBoost === 'boolean' ? raw.brightnessBoost : DEFAULT_SETTINGS.brightnessBoost,
    keepAwake: typeof raw.keepAwake === 'boolean' ? raw.keepAwake : DEFAULT_SETTINGS.keepAwake,
    haptics: typeof raw.haptics === 'boolean' ? raw.haptics : DEFAULT_SETTINGS.haptics
  };
}

export { normalizeSettings };

export function emptyVaultData(): VaultData {
  return {
    version: VAULT_VERSION,
    cards: [],
    settings: { ...DEFAULT_SETTINGS, homeCardIds: [] },
    passUrl: PASS_SERVICE_URL,
    passToken: '',
    collapsed: [...DEFAULT_COLLAPSED_CATEGORIES]
  };
}

function normalizeVaultData(raw: unknown): VaultData {
  if (!isRecord(raw)) throw new Error('Повреждённый формат хранилища.');
  const cards = Array.isArray(raw.cards) ? (raw.cards as Card[]) : [];
  const collapsed = Array.isArray(raw.collapsed)
    ? raw.collapsed.filter((x): x is string => typeof x === 'string')
    : [...DEFAULT_COLLAPSED_CATEGORIES];
  return {
    version: VAULT_VERSION,
    cards,
    settings: normalizeSettings(raw.settings),
    passUrl: typeof raw.passUrl === 'string' && raw.passUrl.trim() ? raw.passUrl.trim() : PASS_SERVICE_URL,
    passToken: typeof raw.passToken === 'string' ? raw.passToken.trim() : '',
    collapsed
  };
}

function parseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function isValidEncryptedBlob(value: unknown): value is EncryptedBlob {
  if (!isRecord(value)) return false;
  return typeof value.iv === 'string' && !!b64ToBytes(value.iv) && typeof value.data === 'string' && !!b64ToBytes(value.data);
}

function readLockConfigRaw(profileId: string = DEFAULT_PROFILE_ID): unknown {
  return parseJson(safeGet(profileKeys(profileId).lock));
}

function parseV2Config(raw: unknown): LockConfigV2 | null {
  if (!isRecord(raw)) return null;
  if (raw.v !== 2 || raw.enabled !== true) return null;
  if (typeof raw.salt !== 'string' || !b64ToBytes(raw.salt)) return null;
  if (!isIterationsValid(raw.iterations)) return null;
  if (!isValidEncryptedBlob(raw.wrappedKey)) return null;
  return {
    v: 2,
    enabled: true,
    salt: raw.salt,
    iterations: raw.iterations,
    wrappedKey: raw.wrappedKey,
    lockOnBackground: raw.lockOnBackground !== false
  };
}

function parseV1Config(raw: unknown): LegacyLockConfigV1 | null {
  if (!isRecord(raw)) return null;
  if (raw.v === 2 || raw.enabled !== true) return null;
  if (typeof raw.salt !== 'string' || !b64ToBytes(raw.salt)) return null;
  if (typeof raw.hash !== 'string' || !b64ToBytes(raw.hash)) return null;
  if (!isIterationsValid(raw.iterations)) return null;
  return {
    enabled: true,
    salt: raw.salt,
    hash: raw.hash,
    iterations: raw.iterations,
    lockOnBackground: raw.lockOnBackground !== false
  };
}

export function readLockConfig(profileId: string = DEFAULT_PROFILE_ID): LockConfigV2 | null {
  return parseV2Config(readLockConfigRaw(profileId));
}

/** Состояние хранилища пользователя до разблокировки. */
export function getLockState(profileId: string = DEFAULT_PROFILE_ID): LockState {
  const keys = profileKeys(profileId);
  const rawConfig = safeGet(keys.lock);
  if (!rawConfig && !safeGet(keys.vault)) return 'new';
  if (!rawConfig) return 'corrupt';
  const parsed = parseJson(rawConfig);
  if (parseV2Config(parsed)) return 'locked';
  if (parseV1Config(parsed)) return 'legacy';
  return 'corrupt';
}

export function isLockOnBackground(profileId: string = DEFAULT_PROFILE_ID): boolean {
  const parsed = readLockConfigRaw(profileId);
  const cfg = parseV2Config(parsed) ?? parseV1Config(parsed);
  return cfg ? cfg.lockOnBackground : true;
}

export function setLockOnBackground(enabled: boolean, profileId: string = DEFAULT_PROFILE_ID): void {
  const cfg = readLockConfig(profileId);
  if (!cfg) return;
  try {
    safeSet(profileKeys(profileId).lock, JSON.stringify({ ...cfg, lockOnBackground: enabled }));
  } catch {
    /* хранилище недоступно */
  }
}

export function hasSession(): boolean {
  return sessionDek !== null;
}

export function lockSession(): void {
  sessionDek = null;
  sessionProfileId = null;
}

function setSession(dek: CryptoKey, profileId: string): void {
  sessionDek = dek;
  sessionProfileId = profileId;
}

function isSessionFor(profileId: string): boolean {
  return sessionDek !== null && sessionProfileId === profileId;
}

function writeConfigV2(cfg: LockConfigV2, profileId: string = DEFAULT_PROFILE_ID): void {
  safeSet(profileKeys(profileId).lock, JSON.stringify(cfg));
}

async function buildConfig(pin: string, dek: CryptoKey, lockOnBackground: boolean): Promise<LockConfigV2> {
  const salt = randomBytes(SALT_BYTES);
  const kek = await deriveKek(pin, salt, PIN_ITERATIONS);
  const wrappedKey = await wrapDek(dek, kek);
  return {
    v: 2,
    enabled: true,
    salt: bytesToB64(salt),
    iterations: PIN_ITERATIONS,
    wrappedKey,
    lockOnBackground
  };
}

async function encryptAndStoreVault(
  dek: CryptoKey,
  data: VaultData,
  profileId: string = DEFAULT_PROFILE_ID
): Promise<void> {
  const blob = await encryptJson(dek, data);
  safeSet(profileKeys(profileId).vault, JSON.stringify({ v: VAULT_VERSION, ...blob }));
}

async function readAndDecryptVault(dek: CryptoKey, profileId: string = DEFAULT_PROFILE_ID): Promise<VaultData> {
  const raw = safeGet(profileKeys(profileId).vault);
  if (!raw) throw new Error('Зашифрованные данные не найдены.');
  const parsed = parseJson(raw);
  if (!isRecord(parsed) || parsed.v !== VAULT_VERSION || !isValidEncryptedBlob(parsed)) {
    throw new Error('Повреждённый формат зашифрованных данных.');
  }
  try {
    const data = await decryptJson<unknown>(dek, { iv: parsed.iv, data: parsed.data });
    return normalizeVaultData(data);
  } catch {
    throw new Error('Не удалось расшифровать данные. Возможно, хранилище повреждено.');
  }
}

function readLegacyLocalStorage(): VaultData {
  const fallbackCards = parseJson(safeGet(LEGACY_KEYS.cards));
  const cards = Array.isArray(fallbackCards) ? (fallbackCards as Card[]) : [];
  const settings = normalizeSettings(parseJson(safeGet(LEGACY_KEYS.settings)));
  const passUrl = safeGet(LEGACY_KEYS.passUrl)?.trim() || PASS_SERVICE_URL;
  const passToken = safeGet(LEGACY_KEYS.passToken)?.trim() || '';
  const collapsedRaw = parseJson(safeGet(LEGACY_KEYS.collapsed));
  const legacyCollapsed = Array.isArray(collapsedRaw)
    ? collapsedRaw.filter((x): x is string => typeof x === 'string')
    : [];
  const collapsed = legacyCollapsed.length ? legacyCollapsed : [...DEFAULT_COLLAPSED_CATEGORIES];
  return { version: VAULT_VERSION, cards, settings, passUrl, passToken, collapsed };
}

function readLegacyIndexedDb(): Promise<Card[]> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve([]);
      return;
    }
    let settled = false;
    const finish = (cards: Card[]) => {
      if (settled) return;
      settled = true;
      resolve(cards);
    };
    try {
      const req = indexedDB.open(LEGACY_DB_NAME);
      req.onupgradeneeded = () => {
        // Базы ещё нет — старых данных нет; пустую базу удалим при очистке.
      };
      req.onerror = () => finish([]);
      req.onblocked = () => finish([]);
      req.onsuccess = () => {
        const db = req.result;
        try {
          if (!db.objectStoreNames.contains('cards')) {
            db.close();
            finish([]);
            return;
          }
          const tx = db.transaction('cards', 'readonly');
          const getAll = tx.objectStore('cards').getAll();
          getAll.onsuccess = () => {
            const rows = Array.isArray(getAll.result) ? (getAll.result as Card[]) : [];
            db.close();
            finish(rows);
          };
          getAll.onerror = () => {
            db.close();
            finish([]);
          };
        } catch {
          try {
            db.close();
          } catch {
            /* уже закрыта */
          }
          finish([]);
        }
      };
    } catch {
      finish([]);
    }
  });
}

async function readLegacyData(): Promise<VaultData> {
  const local = readLegacyLocalStorage();
  const dbCards = await readLegacyIndexedDb();
  const cards = dbCards.length ? dbCards : local.cards;
  return {
    ...local,
    cards: [...cards].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
  };
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    try {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = () => finish();
      req.onerror = () => finish();
      req.onblocked = () => finish();
      setTimeout(finish, 600);
    } catch {
      finish();
    }
  });
}

/** Удаляет старые незашифрованные данные после успешной миграции или по запросу. */
async function wipeLegacyPlaintext(): Promise<void> {
  for (const key of Object.values(LEGACY_KEYS)) safeRemove(key);
  await deleteDatabase(LEGACY_DB_NAME);
}

function registerProfile(profileId: string, name: string): ProfileMeta {
  const existing = readProfilesRaw().find((p) => p.id === profileId);
  const clean = sanitizeProfileName(name, profileId === DEFAULT_PROFILE_ID ? 'Основной' : 'Пользователь');
  const meta: ProfileMeta = existing
    ? { ...existing, name: existing.name || clean }
    : { id: profileId, name: clean, createdAt: Date.now() };
  upsertProfileMeta(meta);
  return meta;
}

/** Первичная настройка профиля: создаёт случайный DEK, шифрует им данные и защищает DEK PIN-кодом. */
export async function createVault(
  pin: string,
  lockOnBackground = true,
  profileId: string = DEFAULT_PROFILE_ID,
  profileName = 'Основной'
): Promise<VaultData> {
  profileKeys(profileId);
  if (getLockState(profileId) !== 'new') {
    throw new Error('Хранилище уже создано. Разблокируйте его PIN-кодом.');
  }
  const data = profileId === DEFAULT_PROFILE_ID ? await readLegacyData() : emptyVaultData();
  const dek = await generateDek(true);
  const cfg = await buildConfig(pin, dek, lockOnBackground);
  // Сначала шифруем данные, затем фиксируем конфигурацию ключа.
  await encryptAndStoreVault(dek, data, profileId);
  writeConfigV2(cfg, profileId);
  setSession(dek, profileId);
  registerProfile(profileId, profileName);
  if (profileId === DEFAULT_PROFILE_ID) await wipeLegacyPlaintext();
  return data;
}

/** Создаёт отдельное зашифрованное хранилище для нового пользователя на этом устройстве. */
export async function createProfileVault(
  name: string,
  pin: string,
  lockOnBackground = true
): Promise<{ profile: ProfileMeta; data: VaultData }> {
  const clean = sanitizeProfileName(name, '');
  if (!clean) throw new Error('Укажите имя пользователя.');
  const id = newProfileId();
  const data = emptyVaultData();
  const dek = await generateDek(true);
  const cfg = await buildConfig(pin, dek, lockOnBackground);
  await encryptAndStoreVault(dek, data, id);
  writeConfigV2(cfg, id);
  setSession(dek, id);
  const profile: ProfileMeta = { id, name: clean, createdAt: Date.now() };
  upsertProfileMeta(profile);
  return { profile, data };
}

/** Удаляет данные одного пользователя (остальные профили не затрагиваются). */
export async function deleteProfileData(profileId: string): Promise<void> {
  if (sessionProfileId === profileId) lockSession();
  const keys = profileKeys(profileId);
  safeRemove(keys.vault);
  safeRemove(keys.lock);
  safeRemove(keys.guard);
  const rest = readProfilesRaw().filter((p) => p.id !== profileId);
  writeProfiles(rest);
  try {
    if (localStorage.getItem(ACTIVE_PROFILE_KEY) === profileId) localStorage.removeItem(ACTIVE_PROFILE_KEY);
  } catch {
    /* хранилище недоступно */
  }
  if (profileId === DEFAULT_PROFILE_ID) await wipeLegacyPlaintext();
}

/** Разблокировка v2-хранилища пользователя. Возвращает null только при неверном PIN. */
export async function unlockVault(pin: string, profileId: string = DEFAULT_PROFILE_ID): Promise<VaultData | null> {
  const cfg = readLockConfig(profileId);
  if (!cfg) throw new Error('Хранилище не настроено.');
  lockSession();
  const salt = b64ToBytes(cfg.salt);
  if (!salt) throw new Error('Повреждённые параметры хранилища.');
  const kek = await deriveKek(pin, salt, cfg.iterations);
  const dek = await unwrapDek(cfg.wrappedKey, kek);
  if (!dek) return null;
  const data = await readAndDecryptVault(dek, profileId);
  setSession(dek, profileId);
  registerProfile(profileId, profileId === DEFAULT_PROFILE_ID ? 'Основной' : 'Пользователь');
  return data;
}

/** Разблокировка и миграция старого PIN-хранилища v1 (PBKDF2-хеш + открытые данные). */
export async function unlockLegacyVault(
  pin: string,
  profileId: string = DEFAULT_PROFILE_ID
): Promise<VaultData | null> {
  const cfg = parseV1Config(readLockConfigRaw(profileId));
  if (!cfg) throw new Error('Старое хранилище не найдено.');
  lockSession();
  const salt = b64ToBytes(cfg.salt);
  const expected = b64ToBytes(cfg.hash);
  if (!salt || !expected) return null;
  const actual = await deriveLegacyHash(pin, salt, cfg.iterations);
  if (!constantTimeEqual(actual, expected)) return null;

  const data = await readLegacyData();
  const dek = await generateDek(true);
  const nextCfg = await buildConfig(pin, dek, cfg.lockOnBackground);
  await encryptAndStoreVault(dek, data, profileId);
  writeConfigV2(nextCfg, profileId);
  setSession(dek, profileId);
  registerProfile(profileId, 'Основной');
  await wipeLegacyPlaintext();
  return data;
}

/** Сохраняет снимок хранилища пользователя. Записи идут последовательно, чтобы не перезаписать новое состояние старым. */
export function saveVault(data: VaultData, profileId: string = DEFAULT_PROFILE_ID): Promise<void> {
  const dek = sessionDek;
  if (!dek || sessionProfileId !== profileId) {
    return Promise.reject(new Error('Хранилище заблокировано.'));
  }
  const snapshot = JSON.parse(JSON.stringify(data)) as VaultData;
  const run = saveChain
    .catch(() => undefined)
    .then(() => encryptAndStoreVault(dek, snapshot, profileId));
  saveChain = run.catch(() => undefined);
  return run;
}

/** Меняет PIN-код пользователя, пере-оборачивая существующий DEK новым ключом от нового PIN. */
export async function changeVaultPin(
  currentPin: string,
  newPin: string,
  profileId: string = DEFAULT_PROFILE_ID
): Promise<void> {
  if (!isSessionFor(profileId)) throw new Error('Сначала разблокируйте приложение.');
  const cfg = readLockConfig(profileId);
  if (!cfg) throw new Error('Хранилище не настроено.');
  const salt = b64ToBytes(cfg.salt);
  if (!salt) throw new Error('Повреждённые параметры хранилища.');
  const oldKek = await deriveKek(currentPin, salt, cfg.iterations);
  const currentDek = await unwrapDek(cfg.wrappedKey, oldKek);
  if (!currentDek) throw new Error('Неверный текущий PIN-код.');
  const nextCfg = await buildConfig(newPin, currentDek, cfg.lockOnBackground);
  writeConfigV2(nextCfg, profileId);
}

/** Проверяет PIN без изменения сессии (для смены PIN и тестов). */
export async function verifyCurrentPin(pin: string, profileId: string = DEFAULT_PROFILE_ID): Promise<boolean> {
  const cfg = readLockConfig(profileId);
  if (!cfg) return false;
  const salt = b64ToBytes(cfg.salt);
  if (!salt) return false;
  try {
    const kek = await deriveKek(pin, salt, cfg.iterations);
    const dek = await unwrapDek(cfg.wrappedKey, kek);
    return dek !== null;
  } catch {
    return false;
  }
}

/** Полностью стирает все локальные данные приложения (все профили, карты, настройки, ключи, согласия). */
export async function clearAllData(): Promise<void> {
  lockSession();
  await saveChain.catch(() => undefined);
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith('kartochki_')) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    /* приватный режим — игнорируем */
  }
  await deleteDatabase(LEGACY_DB_NAME);
}

export { LEGACY_KEYS };
