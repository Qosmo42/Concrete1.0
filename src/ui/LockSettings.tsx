import { useState } from 'preact/hooks';
import type { ToastKind } from '../types';
import { PIN_MAX, PIN_MIN, validatePin } from '../lib/lock';
import { Icon } from './Icon';

interface LockSettingsProps {
  lockOnBackground: boolean;
  onChangePin: (currentPin: string, newPin: string) => Promise<void>;
  onLockOnBackgroundChange: (enabled: boolean) => void;
  onLockNow: () => void;
  onToast: (text: string, kind?: ToastKind) => void;
}

export function LockSettings({
  lockOnBackground,
  onChangePin,
  onLockOnBackgroundChange,
  onLockNow,
  onToast
}: LockSettingsProps) {
  const [open, setOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [pin, setPin] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setOpen(false);
    setCurrentPin('');
    setPin('');
    setRepeat('');
    setError(null);
  };

  const save = async (event: Event) => {
    event.preventDefault();
    if (busy) return;
    if (!currentPin.trim()) {
      setError('Введите текущий PIN-код.');
      return;
    }
    const problem = validatePin(pin);
    if (problem) {
      setError(problem);
      return;
    }
    if (pin !== repeat) {
      setError('PIN-коды не совпадают.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onChangePin(currentPin.trim(), pin.trim());
      onToast('PIN-код изменён', 'success');
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить PIN-код.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="settings-group">
      <h2 class="settings-group-title">PIN-код и шифрование</h2>
      <div class="settings-card">
        <div class="settings-row settings-row-stack">
          <p class="settings-text">
            Карты, настройки и токен сервиса подписи зашифрованы на этом устройстве (AES-256-GCM).
            Ключ шифрования защищён PIN-кодом: используется PBKDF2-SHA-256, 600 000 итераций, сам
            PIN-код и ключ в открытом виде не хранятся и никуда не отправляются.
          </p>

          {!open && (
            <div class="settings-buttons">
              <button
                type="button"
                class="btn btn-secondary btn-small"
                onClick={() => {
                  reset();
                  setOpen(true);
                }}
              >
                <Icon name="shield" size={17} />
                Сменить PIN-код
              </button>
              <button type="button" class="btn btn-secondary btn-small" onClick={onLockNow}>
                Закрыть карты
              </button>
            </div>
          )}

          {open && (
            <form class="pin-form" onSubmit={(e) => void save(e)}>
              <label class="settings-label" for="pin-current">
                Текущий PIN-код
              </label>
              <input
                id="pin-current"
                class="input pin-input"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={PIN_MAX}
                autocomplete="off"
                spellcheck={false}
                value={currentPin}
                onInput={(e) => {
                  const input = e.currentTarget as HTMLInputElement;
                  setCurrentPin(input.value.replace(/\D/g, '').slice(0, PIN_MAX));
                  if (error) setError(null);
                }}
              />
              <label class="settings-label" for="pin-new">
                Новый PIN-код ({PIN_MIN}–{PIN_MAX} цифр)
              </label>
              <input
                id="pin-new"
                class="input pin-input"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={PIN_MAX}
                autocomplete="new-password"
                spellcheck={false}
                value={pin}
                onInput={(e) => {
                  const input = e.currentTarget as HTMLInputElement;
                  setPin(input.value.replace(/\D/g, '').slice(0, PIN_MAX));
                  if (error) setError(null);
                }}
              />
              <label class="settings-label" for="pin-repeat">
                Повторите новый PIN-код
              </label>
              <input
                id="pin-repeat"
                class="input pin-input"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={PIN_MAX}
                autocomplete="new-password"
                spellcheck={false}
                value={repeat}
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
              <div class="settings-buttons">
                <button type="submit" class="btn btn-primary btn-small" disabled={busy}>
                  {busy ? 'Сохраняем…' : 'Сохранить PIN-код'}
                </button>
                <button type="button" class="btn btn-secondary btn-small" onClick={reset}>
                  Отмена
                </button>
              </div>
              <p class="settings-hint">
                Новый PIN-код сразу защищает те же зашифрованные данные — перешифровывать карты не
                нужно. После 5 неверных попыток вход приостанавливается на 30 секунд, в том числе
                после перезапуска.
              </p>
            </form>
          )}

          {!open && (
            <p class="settings-hint">
              Забытый PIN-код восстановить нельзя — только стереть все данные на экране блокировки.
              Для стойкости к подбору используйте 6–8 цифр. PIN защищает данные на устройстве; при
              доступе к открытому устройству он не заменяет его блокировку.
            </p>
          )}
        </div>
      </div>

      <div class="settings-card">
        <SwitchRow
          title="Защищать при сворачивании"
          sub="Если приложение скрыто больше минуты, карты снова попросят PIN-код"
          checked={lockOnBackground}
          onChange={onLockOnBackgroundChange}
        />
      </div>
    </section>
  );
}

function SwitchRow({
  title,
  sub,
  checked,
  onChange
}: {
  title: string;
  sub?: string;
  checked: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <label class="switch-row">
      <span class="switch-copy">
        <span class="switch-title">{title}</span>
        {sub && <span class="switch-sub">{sub}</span>}
      </span>
      <input
        type="checkbox"
        class="switch-input"
        checked={checked}
        onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)}
      />
      <span class="switch-ui" aria-hidden="true" />
    </label>
  );
}
