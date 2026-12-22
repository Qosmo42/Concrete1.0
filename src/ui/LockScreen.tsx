import { useEffect, useRef, useState } from 'preact/hooks';
import { APP_BASE } from '../config';
import {
  PIN_MAX,
  PIN_MIN,
  attemptUnlock,
  clearAllData,
  getLockCooldown,
  type VaultData
} from '../lib/lock';
import { plural } from '../lib/utils';
import { Icon } from './Icon';

interface LockScreenProps {
  profileId: string;
  accountName: string;
  onUnlock: (data: VaultData) => void;
  onSwitchAccount: () => void;
  onOpenPrivacy: () => void;
}

export function LockScreen({
  profileId,
  accountName,
  onUnlock,
  onSwitchAccount,
  onOpenPrivacy
}: LockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(() =>
    Math.ceil(getLockCooldown(Date.now(), profileId) / 1000)
  );
  const [resetArmed, setResetArmed] = useState(false);
  const [resetting, setResetting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setPin('');
    setError(null);
    setResetArmed(false);
    setCooldown(Math.ceil(getLockCooldown(Date.now(), profileId) / 1000));
    inputRef.current?.focus();
  }, [profileId]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      const remaining = Math.ceil(getLockCooldown(Date.now(), profileId) / 1000);
      setCooldown(remaining);
      if (remaining <= 0) setError(null);
    }, 500);
    return () => window.clearInterval(timer);
  }, [cooldown > 0, profileId]);

  const submit = async (event: Event) => {
    event.preventDefault();
    if (busy || cooldown > 0) return;
    const value = pin.trim();
    if (!value) {
      setError('Введите PIN-код.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await attemptUnlock(value, Date.now(), profileId);
      setPin('');
      if (result.ok && result.data) {
        onUnlock(result.data);
        return;
      }
      if (result.cooldownMs > 0) {
        const seconds = Math.ceil(result.cooldownMs / 1000);
        setCooldown(seconds);
        setError(`Слишком много попыток. Подождите ${plural(seconds, 'секунду', 'секунды', 'секунд')}.`);
      } else {
        setError(`Неверный PIN-код. Осталось попыток: ${result.attemptsLeft}.`);
      }
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : 'Не удалось проверить PIN-код. Попробуйте ещё раз.'
      );
    } finally {
      setBusy(false);
    }
  };

  const resetAll = async () => {
    if (resetting) return;
    setResetting(true);
    try {
      await clearAllData();
      window.location.replace(APP_BASE);
    } catch {
      setResetting(false);
      setError('Не удалось удалить данные. Перезапустите приложение.');
    }
  };

  return (
    <div class="lock-screen">
      <div class="lock-card" role="main" aria-labelledby="lock-title">
        <div class="lock-icon" aria-hidden="true">
          <Icon name="shield" size={34} />
        </div>
        <h1 id="lock-title">Карты защищены</h1>
        <p class="lock-sub">
          Аккаунт «{accountName}». Введите PIN-код, чтобы открыть карты. Данные зашифрованы и
          остаются на устройстве.
        </p>

        <form class="lock-form" onSubmit={(e) => void submit(e)}>
          <label class="visually-hidden" for="lock-pin">
            PIN-код
          </label>
          <input
            ref={inputRef}
            id="lock-pin"
            class="input lock-input"
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={PIN_MAX}
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            placeholder="PIN-код"
            value={pin}
            disabled={busy || cooldown > 0}
            onInput={(e) => {
              const input = e.currentTarget as HTMLInputElement;
              setPin(input.value.replace(/\D/g, '').slice(0, PIN_MAX));
              if (error) setError(null);
            }}
          />
          {error && (
            <p class="form-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            class="btn btn-primary lock-submit"
            disabled={busy || cooldown > 0 || pin.length < PIN_MIN}
          >
            {busy ? 'Проверяем…' : cooldown > 0 ? `Подождите ${cooldown} с` : 'Открыть карты'}
          </button>
        </form>

        <button type="button" class="link-btn" onClick={onSwitchAccount}>
          Войти в другой аккаунт
        </button>

        {!resetArmed ? (
          <button type="button" class="link-btn lock-reset-link" onClick={() => setResetArmed(true)}>
            Забыли PIN-код?
          </button>
        ) : (
          <div class="lock-reset">
            <p class="lock-reset-text">
              Восстановить PIN-код нельзя: без него карты расшифровать невозможно. Можно стереть все
              данные на этом устройстве — карты и настройки всех аккаунтов, ключи, токены и согласие
              на статистику — и начать заново. Это действие необратимо.
            </p>
            <div class="lock-reset-actions">
              <button type="button" class="btn btn-danger btn-small" disabled={resetting} onClick={() => void resetAll()}>
                {resetting ? 'Удаляем…' : 'Стереть всё'}
              </button>
              <button type="button" class="btn btn-secondary btn-small" onClick={() => setResetArmed(false)}>
                Отмена
              </button>
            </div>
          </div>
        )}

        <p class="lock-hint">Карты зашифрованы на устройстве и не отправляются разработчику.</p>
        <button type="button" class="link-btn lock-reset-link" onClick={onOpenPrivacy}>
          Политика конфиденциальности
        </button>
      </div>
    </div>
  );
}
