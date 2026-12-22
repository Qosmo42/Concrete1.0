import {
  DEFAULT_PROFILE_ID,
  LOCK_GUARD_KEY,
  LOCK_KEY,
  changeVaultPin,
  clearAllData,
  createProfileVault,
  createVault,
  deleteProfileData,
  getLockState,
  isLockOnBackground as vaultLockOnBackground,
  lockSession,
  profileKeys,
  setLockOnBackground as saveLockOnBackground,
  unlockLegacyVault,
  unlockVault,
  type LockState,
  type VaultData
} from './vault';

export { LOCK_GUARD_KEY, LOCK_KEY, clearAllData, getLockState };
export type { LockState, VaultData };

export const PIN_MIN = 4;
export const PIN_MAX = 8;
export const MAX_ATTEMPTS = 5;
export const COOLDOWN_MS = 30_000;

interface LockGuard {
  failures: number;
  lockedUntil: number;
}

export interface UnlockResult {
  ok: boolean;
  attemptsLeft: number;
  cooldownMs: number;
  data?: VaultData;
}

export function validatePin(pin: string): string | null {
  const p = pin.trim();
  if (!/^\d+$/.test(p)) return 'PIN-код может состоять только из цифр.';
  if (p.length < PIN_MIN) return `PIN-код должен быть не короче ${PIN_MIN} цифр.`;
  if (p.length > PIN_MAX) return `PIN-код должен быть не длиннее ${PIN_MAX} цифр.`;
  return null;
}

/** Ключ счётчика попыток у каждого пользователя свой, у основного — прежний. */
function guardKey(profileId: string): string {
  try {
    return profileKeys(profileId).guard;
  } catch {
    return LOCK_GUARD_KEY;
  }
}

function readGuard(profileId: string, now = Date.now()): LockGuard {
  try {
    const raw = localStorage.getItem(guardKey(profileId));
    if (!raw) return { failures: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<LockGuard>;
    const failures =
      typeof parsed.failures === 'number' && Number.isFinite(parsed.failures)
        ? Math.max(0, Math.min(MAX_ATTEMPTS, Math.floor(parsed.failures)))
        : 0;
    const lockedUntil =
      typeof parsed.lockedUntil === 'number' && Number.isFinite(parsed.lockedUntil)
        ? Math.max(0, parsed.lockedUntil)
        : 0;
    if (lockedUntil > 0 && lockedUntil <= now) return { failures: 0, lockedUntil: 0 };
    return { failures, lockedUntil };
  } catch {
    return { failures: 0, lockedUntil: 0 };
  }
}

function writeGuard(profileId: string, guard: LockGuard): void {
  const key = guardKey(profileId);
  try {
    if (!guard.failures && !guard.lockedUntil) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, JSON.stringify(guard));
  } catch {
    /* хранилище недоступно */
  }
}

export function clearLockGuard(profileId: string = DEFAULT_PROFILE_ID): void {
  try {
    localStorage.removeItem(guardKey(profileId));
  } catch {
    /* хранилище недоступно */
  }
}

/** Оставшееся время блокировки после серии неверных попыток, мс. */
export function getLockCooldown(now = Date.now(), profileId: string = DEFAULT_PROFILE_ID): number {
  const guard = readGuard(profileId, now);
  return guard.lockedUntil > now ? guard.lockedUntil - now : 0;
}

/** Первичная настройка PIN и шифрования. */
export async function setupPin(
  pin: string,
  lockOnBackground = true,
  profileId: string = DEFAULT_PROFILE_ID,
  profileName = 'Основной'
): Promise<VaultData> {
  const trimmed = pin.trim();
  const problem = validatePin(trimmed);
  if (problem) throw new Error(problem);
  const data = await createVault(trimmed, lockOnBackground, profileId, profileName);
  clearLockGuard(profileId);
  return data;
}

/** Создаёт отдельного пользователя со своим PIN и зашифрованным хранилищем. */
export async function createUser(
  name: string,
  pin: string,
  lockOnBackground = true
): Promise<{ profile: { id: string; name: string; createdAt: number }; data: VaultData }> {
  const trimmed = pin.trim();
  const problem = validatePin(trimmed);
  if (problem) throw new Error(problem);
  const result = await createProfileVault(name, trimmed, lockOnBackground);
  clearLockGuard(result.profile.id);
  return result;
}

/** Удаляет пользователя и его зашифрованные данные; остальные профили не затрагиваются. */
export async function removeUser(profileId: string): Promise<void> {
  clearLockGuard(profileId);
  await deleteProfileData(profileId);
}

/** Смена PIN-кода с проверкой текущего. */
export async function changePin(
  currentPin: string,
  newPin: string,
  profileId: string = DEFAULT_PROFILE_ID
): Promise<void> {
  const trimmed = newPin.trim();
  const problem = validatePin(trimmed);
  if (problem) throw new Error(problem);
  await changeVaultPin(currentPin.trim(), trimmed, profileId);
  clearLockGuard(profileId);
}

export function isLockEnabled(profileId: string = DEFAULT_PROFILE_ID): boolean {
  return getLockState(profileId) !== 'new';
}

export function isLockOnBackground(profileId: string = DEFAULT_PROFILE_ID): boolean {
  return vaultLockOnBackground(profileId);
}

export function setLockOnBackground(enabled: boolean, profileId: string = DEFAULT_PROFILE_ID): void {
  saveLockOnBackground(enabled, profileId);
}

/**
 * Проверяет PIN с защитой от перебора и разблокирует хранилище.
 * Счётчик попыток и пауза хранятся в localStorage и переживают перезагрузку.
 */
export async function attemptUnlock(
  pin: string,
  now = Date.now(),
  profileId: string = DEFAULT_PROFILE_ID
): Promise<UnlockResult> {
  const guard = readGuard(profileId, now);
  const cooldown = guard.lockedUntil > now ? guard.lockedUntil - now : 0;
  if (cooldown > 0) return { ok: false, attemptsLeft: 0, cooldownMs: cooldown };

  const state = getLockState(profileId);
  if (state !== 'locked' && state !== 'legacy') {
    throw new Error(
      state === 'corrupt'
        ? 'Хранилище повреждено. Сотрите данные и создайте PIN-код заново.'
        : 'Хранилище не настроено.'
    );
  }

  const data =
    state === 'locked'
      ? await unlockVault(pin.trim(), profileId)
      : await unlockLegacyVault(pin.trim(), profileId);

  if (data) {
    clearLockGuard(profileId);
    return { ok: true, attemptsLeft: MAX_ATTEMPTS, cooldownMs: 0, data };
  }

  const failures = guard.failures + 1;
  if (failures >= MAX_ATTEMPTS) {
    writeGuard(profileId, { failures: 0, lockedUntil: now + COOLDOWN_MS });
    return { ok: false, attemptsLeft: 0, cooldownMs: COOLDOWN_MS };
  }
  writeGuard(profileId, { failures, lockedUntil: 0 });
  return { ok: false, attemptsLeft: MAX_ATTEMPTS - failures, cooldownMs: 0 };
}

/** Забывает ключ шифрования в памяти (данные на диске остаются зашифрованными). */
export function lockApp(): void {
  lockSession();
}
