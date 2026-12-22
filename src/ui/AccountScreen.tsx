import { useEffect, useRef, useState } from 'preact/hooks';
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_MAX,
  getAccountsUrl,
  resetAccountsUrl,
  setAccountsUrl,
  validatePassword,
  validateUsername
} from '../lib/accounts';
import { Icon } from './Icon';

type Mode = 'login' | 'register';

interface AccountScreenProps {
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (username: string, password: string) => Promise<void>;
  onOpenPrivacy: () => void;
}

/** Вход по аккаунту: сервер проверяет логин и пароль, карты остаются на устройстве. */
export function AccountScreen({ onLogin, onRegister, onOpenPrivacy }: AccountScreenProps) {
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [serverOpen, setServerOpen] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => getAccountsUrl());
  const [serverDraft, setServerDraft] = useState(() => getAccountsUrl());
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverSaved, setServerSaved] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [mode]);

  const switchMode = (next: Mode) => {
    if (busy || next === mode) return;
    setMode(next);
    setPassword('');
    setRepeat('');
    setError(null);
  };

  const submit = async (event: Event) => {
    event.preventDefault();
    if (busy) return;
    // Берём значения из полей: так вход работает и при автозаполнении браузера.
    const form = event.currentTarget as HTMLFormElement;
    const read = (id: string, fallback: string) => {
      const input = form.querySelector<HTMLInputElement>(`#${id}`);
      return input ? input.value : fallback;
    };
    const usernameValue = read('account-username', username);
    const passwordValue = read('account-password', password);
    const repeatValue = read('account-password-repeat', repeat);
    if (usernameValue !== username) setUsername(usernameValue);
    if (passwordValue !== password) setPassword(passwordValue);
    if (repeatValue !== repeat) setRepeat(repeatValue);
    const nameProblem = validateUsername(usernameValue);
    if (nameProblem) {
      setError(nameProblem);
      return;
    }
    const passwordProblem = validatePassword(passwordValue);
    if (passwordProblem) {
      setError(passwordProblem);
      return;
    }
    if (mode === 'register' && passwordValue !== repeatValue) {
      setError('Пароли не совпадают.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await onLogin(usernameValue, passwordValue);
      else await onRegister(usernameValue, passwordValue);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Не удалось выполнить вход.');
      setBusy(false);
    }
  };

  const saveServer = () => {
    setServerError(null);
    setServerSaved(false);
    try {
      const saved = setAccountsUrl(serverDraft);
      setServerUrl(saved);
      setServerDraft(saved);
      setServerSaved(true);
    } catch (e) {
      setServerError(e instanceof Error && e.message ? e.message : 'Некорректный адрес сервера.');
    }
  };

  const resetServer = () => {
    resetAccountsUrl();
    const fallback = getAccountsUrl();
    setServerUrl(fallback);
    setServerDraft(fallback);
    setServerError(null);
    setServerSaved(true);
  };

  return (
    <div class="lock-screen">
      <div class="lock-card" role="main" aria-labelledby="account-title">
        <div class="lock-icon" aria-hidden="true">
          <Icon name="shield" size={34} />
        </div>
        <h1 id="account-title">Вход в аккаунт</h1>
        <p class="lock-sub">
          Аккаунт отделяет ваш профиль от других. Пароль проверяет сервер, а карты остаются
          зашифрованными на этом устройстве.
        </p>

        <div class="segmented account-tabs" role="tablist" aria-label="Вход или регистрация">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            class={`segmented-btn ${mode === 'login' ? 'is-active' : ''}`}
            disabled={busy}
            onClick={() => switchMode('login')}
          >
            Войти
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            class={`segmented-btn ${mode === 'register' ? 'is-active' : ''}`}
            disabled={busy}
            onClick={() => switchMode('register')}
          >
            Создать аккаунт
          </button>
        </div>

        <form class="lock-form" onSubmit={(e) => void submit(e)}>
          <label class="visually-hidden" for="account-username">
            Имя пользователя
          </label>
          <input
            ref={inputRef}
            id="account-username"
            class="input"
            value={username}
            maxLength={USERNAME_MAX}
            autocomplete="username"
            autocapitalize="none"
            spellcheck={false}
            placeholder="Имя пользователя"
            disabled={busy}
            onInput={(e) => {
              setUsername((e.currentTarget as HTMLInputElement).value);
              if (error) setError(null);
            }}
          />

          <label class="visually-hidden" for="account-password">
            Пароль
          </label>
          <input
            id="account-password"
            class="input"
            type="password"
            value={password}
            maxLength={PASSWORD_MAX}
            autocomplete={mode === 'login' ? 'current-password' : 'new-password'}
            autocapitalize="none"
            spellcheck={false}
            placeholder={`Пароль, от ${PASSWORD_MIN} символов`}
            disabled={busy}
            onInput={(e) => {
              setPassword((e.currentTarget as HTMLInputElement).value);
              if (error) setError(null);
            }}
          />

          {mode === 'register' && (
            <>
              <label class="visually-hidden" for="account-password-repeat">
                Повторите пароль
              </label>
              <input
                id="account-password-repeat"
                class="input"
                type="password"
                value={repeat}
                maxLength={PASSWORD_MAX}
                autocomplete="new-password"
                autocapitalize="none"
                spellcheck={false}
                placeholder="Повторите пароль"
                disabled={busy}
                onInput={(e) => {
                  setRepeat((e.currentTarget as HTMLInputElement).value);
                  if (error) setError(null);
                }}
              />
            </>
          )}

          {error && (
            <p class="form-error" role="alert">
              {error}
            </p>
          )}

          <p class="field-hint">
            {mode === 'register'
              ? 'Имя пользователя — от 3 до 32 символов (буквы, цифры, точка, дефис, подчёркивание), пароль — от 8 до 128 символов и его нужно повторить.'
              : 'Имя пользователя и пароль, указанные при регистрации.'}
          </p>

          <button
            type="submit"
            class="btn btn-primary lock-submit"
            disabled={busy}
          >
            {busy
              ? mode === 'login'
                ? 'Проверяем…'
                : 'Создаём…'
              : mode === 'login'
                ? 'Войти'
                : 'Создать аккаунт'}
          </button>
        </form>

        <p class="lock-hint">
          После первого входа приложение открывается офлайн по PIN-коду. Без пароля аккаунта
          сменить пользователя на этом устройстве нельзя.
        </p>

        <div class="account-server">
          <button
            type="button"
            class="link-btn"
            aria-expanded={serverOpen}
            onClick={() => {
              setServerOpen((value) => !value);
              setServerError(null);
              setServerSaved(false);
            }}
          >
            {serverOpen ? 'Скрыть адрес сервера' : `Сервер: ${serverUrl}`}
          </button>
          {serverOpen && (
            <div class="account-server-box">
              <label class="settings-label" for="account-server-url">
                Адрес сервера аккаунтов
              </label>
              <input
                id="account-server-url"
                class="input mono"
                value={serverDraft}
                autocomplete="off"
                spellcheck={false}
                disabled={busy}
                placeholder="https://cards.example"
                onInput={(e) => {
                  setServerDraft((e.currentTarget as HTMLInputElement).value);
                  setServerError(null);
                  setServerSaved(false);
                }}
              />
              <p class="settings-hint">
                Указывайте только свой сервер: пароль отправляется на этот адрес. Внешний сервер
                должен работать по HTTPS; HTTP разрешён только для localhost. На GitHub Pages
                localhost — это ваше устройство: запустите на нём сервер аккаунтов или укажите
                HTTPS-адрес. С телефона localhost недоступен — нужен внешний сервер.
              </p>
              {serverError && (
                <p class="form-error" role="alert">
                  {serverError}
                </p>
              )}
              {serverSaved && <p class="settings-hint">Адрес сохранён.</p>}
              <div class="settings-buttons">
                <button type="button" class="btn btn-secondary btn-small" onClick={saveServer}>
                  Сохранить адрес
                </button>
                <button type="button" class="btn btn-secondary btn-small" onClick={resetServer}>
                  По умолчанию
                </button>
              </div>
            </div>
          )}
        </div>

        <button type="button" class="link-btn lock-reset-link" onClick={onOpenPrivacy}>
          Политика конфиденциальности
        </button>
      </div>
    </div>
  );
}
