import { useEffect, useRef, useState } from 'preact/hooks';
import { PIN_MAX, PIN_MIN, validatePin } from '../lib/lock';
import { Icon } from './Icon';

interface SetupPinScreenProps {
  accountName: string;
  onSetup: (pin: string) => Promise<void>;
  onLogout: () => void;
  onOpenPrivacy: () => void;
}

/** Создание PIN для нового локального хранилища, привязанного к аккаунту. */
export function SetupPinScreen({ accountName, onSetup, onLogout, onOpenPrivacy }: SetupPinScreenProps) {
  const [pin, setPin] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submit = async (event: Event) => {
    event.preventDefault();
    if (busy) return;
    const value = pin.trim();
    const problem = validatePin(value);
    if (problem) {
      setError(problem);
      return;
    }
    if (value !== repeat.trim()) {
      setError('PIN-коды не совпадают.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSetup(value);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось создать PIN-код. Попробуйте ещё раз.');
      setBusy(false);
    }
  };

  return (
    <div class="lock-screen">
      <div class="lock-card" role="main" aria-labelledby="setup-title">
        <div class="lock-icon" aria-hidden="true">
          <Icon name="shield" size={34} />
        </div>
        <h1 id="setup-title">Создайте PIN-код</h1>
        <p class="lock-sub">
          Аккаунт «{accountName}». PIN-код защищает карты на этом устройстве: данные шифруются
          (AES-256-GCM), сам PIN нигде не сохраняется и не отправляется на сервер.
        </p>

        <form class="lock-form" onSubmit={(e) => void submit(e)}>
          <label class="visually-hidden" for="setup-pin">
            Новый PIN-код
          </label>
          <input
            ref={inputRef}
            id="setup-pin"
            class="input lock-input"
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={PIN_MAX}
            autocomplete="new-password"
            autocapitalize="off"
            spellcheck={false}
            placeholder={`${PIN_MIN}–${PIN_MAX} цифр`}
            value={pin}
            disabled={busy}
            onInput={(e) => {
              const input = e.currentTarget as HTMLInputElement;
              setPin(input.value.replace(/\D/g, '').slice(0, PIN_MAX));
              if (error) setError(null);
            }}
          />
          <label class="visually-hidden" for="setup-pin-repeat">
            Повторите PIN-код
          </label>
          <input
            id="setup-pin-repeat"
            class="input lock-input"
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={PIN_MAX}
            autocomplete="new-password"
            autocapitalize="off"
            spellcheck={false}
            placeholder="Повторите PIN-код"
            value={repeat}
            disabled={busy}
            onInput={(e) => {
              const input = e.currentTarget as HTMLInputElement;
              setRepeat(input.value.replace(/\D/g, '').slice(0, PIN_MAX));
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
            disabled={busy || pin.length < PIN_MIN || repeat.length < PIN_MIN}
          >
            {busy ? 'Создаём…' : 'Создать PIN-код'}
          </button>
        </form>

        <p class="lock-hint">
          Забытый PIN-код восстановить нельзя — только стереть данные. Используйте 6–8 цифр, если
          хотите повысить стойкость к подбору.
        </p>
        <button type="button" class="link-btn" onClick={onLogout}>
          Выйти из аккаунта
        </button>
        <button type="button" class="link-btn lock-reset-link" onClick={onOpenPrivacy}>
          Политика конфиденциальности
        </button>
      </div>
    </div>
  );
}
