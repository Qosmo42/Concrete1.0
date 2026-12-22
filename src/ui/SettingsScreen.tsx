import { useRef, useState } from 'preact/hooks';
import { APP_NAME, APP_VERSION } from '../config';
import type { Card, HomeMode, Settings, ToastKind } from '../types';
import { checkPassService } from '../lib/pkpass';
import { platformName } from '../lib/platform';
import { plural } from '../lib/utils';
import { Icon } from './Icon';
import { LockSettings } from './LockSettings';

interface SettingsScreenProps {
  settings: Settings;
  cards: Card[];
  passUrl: string;
  passToken: string;
  onPassUrlChange: (url: string) => void;
  onPassTokenChange: (token: string) => void;
  onChange: (patch: Partial<Settings>) => void;
  onBack: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onPinWidget?: () => void;
  onAddDemo?: () => void;
  lockOnBackground: boolean;
  onChangePin: (currentPin: string, newPin: string) => Promise<void>;
  onLockOnBackgroundChange: (enabled: boolean) => void;
  onLockNow: () => void;
  onWipeAll: () => Promise<void>;
  statsAvailable: boolean;
  statsConsent: boolean;
  onStatsConsentChange: (enabled: boolean) => void;
  onOpenPrivacy: () => void;
  onToast?: (text: string, kind?: ToastKind) => void;
  accountUsername: string;
  accountsUrl: string;
  onLogout: () => Promise<void>;
  onDeleteAccount: (password: string) => Promise<void>;
}

const HOME_MODES: Array<{ id: HomeMode; label: string }> = [
  { id: 'frequent', label: 'Частые' },
  { id: 'favorites', label: 'Избранное' },
  { id: 'custom', label: 'Свои' }
];

export function SettingsScreen({
  settings,
  cards,
  passUrl,
  passToken,
  onPassUrlChange,
  onPassTokenChange,
  onChange,
  onBack,
  onExport,
  onImport,
  onPinWidget,
  onAddDemo,
  lockOnBackground,
  onChangePin,
  onLockOnBackgroundChange,
  onLockNow,
  onWipeAll,
  statsAvailable,
  statsConsent,
  onStatsConsentChange,
  onOpenPrivacy,
  onToast,
  accountUsername,
  accountsUrl,
  onLogout,
  onDeleteAccount
}: SettingsScreenProps) {
  const importRef = useRef<HTMLInputElement>(null);
  const [checking, setChecking] = useState(false);
  const [wipeArmed, setWipeArmed] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [deleteAccountArmed, setDeleteAccountArmed] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const platform = platformName();
  const isWeb = platform === 'web';
  const chosenHomeIds = settings.homeCardIds.slice(0, 3);

  const handleLogout = async () => {
    if (logoutBusy) return;
    setLogoutBusy(true);
    try {
      await onLogout();
    } catch (e) {
      onToast?.(e instanceof Error && e.message ? e.message : 'Не удалось выйти из аккаунта', 'error');
      setLogoutBusy(false);
    }
  };

  const submitDeleteAccount = async (event: Event) => {
    event.preventDefault();
    if (deleteBusy) return;
    if (!deletePassword) {
      setDeleteError('Введите пароль аккаунта.');
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await onDeleteAccount(deletePassword);
    } catch (e) {
      setDeleteError(e instanceof Error && e.message ? e.message : 'Не удалось удалить аккаунт.');
      setDeleteBusy(false);
    }
  };

  const toggleHomeCard = (cardId: string) => {
    const exists = chosenHomeIds.includes(cardId);
    if (exists) {
      onChange({ homeCardIds: chosenHomeIds.filter((id) => id !== cardId) });
      return;
    }
    if (chosenHomeIds.length >= 3) {
      onToast?.('Можно выбрать не больше трёх карт', 'info');
      return;
    }
    onChange({ homeCardIds: [...chosenHomeIds, cardId] });
  };

  const handleCheckPass = async () => {
    setChecking(true);
    try {
      const res = await checkPassService(passUrl, passToken);
      if (!res.ok) onToast?.(`Сервис подписи недоступен: ${res.error ?? 'ошибка'}`, 'error');
      else if (res.configured === true) onToast?.('Сервис подписи готов', 'success');
      else onToast?.('Сервис запущен, но сертификаты ещё не настроены', 'error');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div class="screen settings-screen">
      <header class="settings-head">
        <button type="button" class="icon-btn" onClick={onBack} aria-label="Назад">
          <Icon name="chevron-left" size={26} />
        </button>
        <h1>Настройки</h1>
        <span class="head-spacer" />
      </header>

      <section class="settings-group">
        <h2 class="settings-group-title">Вид</h2>
        <div class="settings-card">
          <div class="segmented" role="radiogroup" aria-label="Тема оформления">
            {(
              [
                { id: 'system', label: 'Система' },
                { id: 'light', label: 'Светлая' },
                { id: 'dark', label: 'Тёмная' }
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={settings.theme === t.id}
                class={`segmented-btn ${settings.theme === t.id ? 'is-active' : ''}`}
                onClick={() => onChange({ theme: t.id })}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section class="settings-group">
        <h2 class="settings-group-title">Быстрый доступ</h2>
        <div class="settings-card">
          <div class="settings-row settings-row-stack">
            <label class="settings-label" for="default-card">
              Карта по умолчанию
            </label>
            <select
              id="default-card"
              class="select"
              value={settings.defaultCardId ?? ''}
              disabled={cards.length === 0}
              onChange={(e) => {
                const value = (e.currentTarget as HTMLSelectElement).value;
                onChange({ defaultCardId: value || undefined });
              }}
            >
              <option value="">Автоматически (первая из избранных)</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <p class="settings-hint">
              Открывается по ссылке /fav, с Action Button, плитки Quick Settings и виджета.
            </p>
          </div>
        </div>

        <div class="settings-card guide-card">
          <div class="guide-head">
            <span class="guide-icon" aria-hidden="true">
              <Icon name={platform === 'ios' ? 'wallet' : platform === 'android' ? 'tile' : 'widget'} size={20} />
            </span>
            <div>
              <div class="guide-title">
                {platform === 'ios'
                  ? 'Action Button и iPhone'
                  : platform === 'android'
                    ? 'Плитка, виджет и ярлыки'
                    : 'Быстрый запуск в веб-версии'}
              </div>
              <div class="guide-sub">
                {platform === 'ios'
                  ? 'iOS 18+ и более старые версии'
                  : platform === 'android'
                    ? 'Quick Settings, домашний экран, иконка'
                    : 'Установите приложение на домашний экран'}
              </div>
            </div>
          </div>

          {platform === 'ios' && (
            <ol class="guide-steps">
              <li>
                <strong>iOS 18+:</strong> Параметры → Кнопка действия → выберите элемент «Карточки» →
                «Карта».
              </li>
              <li>
                <strong>iOS 17 и ниже:</strong> создайте в приложении «Команды» действие «Открыть
                карту» из «Карточек» и назначьте его на Action Button.
              </li>
              <li>
                Виджет «Карточки» можно добавить на экран «Домой» или экран блокировки — он тоже
                открывает карту.
              </li>
            </ol>
          )}
          {platform === 'android' && (
            <>
              <ol class="guide-steps">
                <li>
                  <strong>Плитка:</strong> опустите шторку → «Изменить плитки» → перетащите «Карта»
                  в активные.
                </li>
                <li>
                  <strong>Виджет:</strong> удерживайте рабочий стол → «Виджеты» → «Карточки».
                </li>
                <li>
                  <strong>Ярлыки:</strong> удерживайте иконку приложения и выберите карту (доступно
                  после синхронизации избранного).
                </li>
              </ol>
              {onPinWidget && (
                <button type="button" class="btn btn-secondary btn-small" onClick={onPinWidget}>
                  <Icon name="widget" size={17} />
                  Закрепить виджет на рабочем столе
                </button>
              )}
            </>
          )}
          {isWeb && (
            <>
              <ol class="guide-steps">
                <li>
                  Откройте меню браузера и выберите «Установить приложение» (Android/Chrome) или
                  «На экран „Домой“» (iPhone/Safari).
                </li>
                <li>
                  В Android-версии приложения появятся плитка Quick Settings, виджеты и ярлыки карт.
                </li>
                <li>
                  В iPhone-версии — Action Button, Пункт управления и виджеты. В браузере яркость
                  экрана менять нельзя, поэтому просто увеличьте её вручную.
                </li>
              </ol>
              <p class="settings-hint">
                Сейчас открыта веб-версия: {platform === 'web' ? 'браузер' : platform}. Данные хранятся
                локально, офлайн-режим уже работает.
              </p>
            </>
          )}
        </div>
      </section>

      <section class="settings-group">
        <h2 class="settings-group-title">Главный экран</h2>
        <div class="settings-card">
          <div class="settings-row settings-row-stack">
            <span class="settings-label">Что показывать в блоке из трёх карт</span>
            <div class="segmented" role="radiogroup" aria-label="Карты на главном экране">
              {HOME_MODES.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  role="radio"
                  aria-checked={settings.homeMode === mode.id}
                  class={`segmented-btn ${settings.homeMode === mode.id ? 'is-active' : ''}`}
                  onClick={() => onChange({ homeMode: mode.id })}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <p class="settings-hint">
              На главной всегда есть заметный блок из трёх карт. «Частые» — те, что вы чаще открываете;
              «Избранное» — отмеченные звёздочкой; «Свои» — выбранные вручную ниже.
            </p>
            {settings.homeMode === 'custom' && (
              <div class="home-pick-list" role="group" aria-label="Выберите карты для главного экрана">
                {cards.length === 0 ? (
                  <p class="settings-hint">Сначала добавьте карты — тогда их можно будет выбрать.</p>
                ) : (
                  cards.map((c) => {
                    const selected = chosenHomeIds.includes(c.id);
                    const disabled = !selected && chosenHomeIds.length >= 3;
                    return (
                      <label class={`check-row ${disabled ? 'is-disabled' : ''}`} key={c.id}>
                        <span class="check-row-name">
                          {c.name}
                          <span class="check-row-sub">{selected ? `выбрана` : ''}</span>
                        </span>
                        <input
                          type="checkbox"
                          class="check-input"
                          checked={selected}
                          disabled={disabled}
                          onChange={() => toggleHomeCard(c.id)}
                        />
                      </label>
                    );
                  })
                )}
                <p class="settings-hint">
                  Отметьте до трёх карт ({chosenHomeIds.length} из 3). Если ничего не выбрано, покажем
                  самые используемые.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      <section class="settings-group">
        <h2 class="settings-group-title">При показе карты</h2>
        <div class="settings-card">
          <SwitchRow
            title="Повышать яркость"
            sub={isWeb ? 'Доступно в приложении для iPhone и Android' : 'Устанавливать яркость 100% на время показа'}
            checked={settings.brightnessBoost}
            disabled={isWeb}
            onChange={(v) => onChange({ brightnessBoost: v })}
          />
          <SwitchRow
            title="Не давать экрану гаснуть"
            sub="Пока карта открыта"
            checked={settings.keepAwake}
            onChange={(v) => onChange({ keepAwake: v })}
          />
          <SwitchRow
            title="Виброотклик"
            sub="Короткая вибрация при открытии и копировании"
            checked={settings.haptics}
            onChange={(v) => onChange({ haptics: v })}
          />
        </div>
      </section>

      <LockSettings
        lockOnBackground={lockOnBackground}
        onChangePin={onChangePin}
        onLockOnBackgroundChange={onLockOnBackgroundChange}
        onLockNow={onLockNow}
        onToast={(text, kind) => onToast?.(text, kind)}
      />

      <section class="settings-group">
        <h2 class="settings-group-title">Аккаунт</h2>
        <div class="settings-card">
          <div class="settings-row settings-row-stack">
            <div class="data-summary">
              <span class="data-count">{accountUsername}</span>
              <span class="settings-hint">вход по паролю, карты открываются по PIN-коду</span>
            </div>
            <p class="settings-text">
              Сервер аккаунтов хранит только имя пользователя, хеш пароля и дату создания. Карты,
              настройки и PIN остаются на этом устройстве; для работы с картами после входа интернет
              не нужен.
            </p>
            <p class="settings-hint">
              Адрес сервера: <code>{accountsUrl}</code>. Изменить его можно на экране входа.
            </p>
            <div class="settings-buttons">
              <button
                type="button"
                class="btn btn-secondary btn-small"
                disabled={logoutBusy}
                onClick={() => void handleLogout()}
              >
                {logoutBusy ? 'Выходим…' : 'Выйти из аккаунта'}
              </button>
            </div>
            <p class="settings-hint">
              После выхода этот профиль скрывается: чтобы снова открыть его, понадобятся пароль
              аккаунта и PIN-код. Другой пользователь не увидит список профилей на экране входа.
            </p>
            {!deleteAccountArmed ? (
              <button
                type="button"
                class="btn btn-danger btn-small"
                onClick={() => {
                  setDeleteAccountArmed(true);
                  setDeleteError(null);
                  setDeletePassword('');
                }}
              >
                <Icon name="trash" size={17} />
                Удалить аккаунт
              </button>
            ) : (
              <form class="lock-reset" onSubmit={(e) => void submitDeleteAccount(e)}>
                <p class="lock-reset-text">
                  Аккаунт «{accountUsername}» будет удалён с сервера, а все карты, настройки и ключи на
                  этом устройстве — стёрты. Восстановить их нельзя. Для подтверждения введите пароль
                  аккаунта.
                </p>
                <label class="settings-label" for="delete-account-password">
                  Пароль аккаунта
                </label>
                <input
                  id="delete-account-password"
                  class="input"
                  type="password"
                  value={deletePassword}
                  autocomplete="current-password"
                  spellcheck={false}
                  disabled={deleteBusy}
                  onInput={(e) => {
                    setDeletePassword((e.currentTarget as HTMLInputElement).value);
                    if (deleteError) setDeleteError(null);
                  }}
                />
                {deleteError && (
                  <p class="form-error" role="alert">
                    {deleteError}
                  </p>
                )}
                <div class="lock-reset-actions">
                  <button
                    type="submit"
                    class="btn btn-danger btn-small"
                    disabled={deleteBusy || !deletePassword}
                  >
                    {deleteBusy ? 'Удаляем…' : 'Удалить навсегда'}
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary btn-small"
                    disabled={deleteBusy}
                    onClick={() => {
                      setDeleteAccountArmed(false);
                      setDeletePassword('');
                      setDeleteError(null);
                    }}
                  >
                    Отмена
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>

      <section class="settings-group">
        <h2 class="settings-group-title">Данные</h2>
        <div class="settings-card">
          <div class="settings-row settings-row-stack">
            <div class="data-summary">
              <span class="data-count">{plural(cards.length, 'карта', 'карты', 'карт')}</span>
              <span class="settings-hint">на этом устройстве</span>
            </div>
            <div class="settings-buttons">
              <button type="button" class="btn btn-secondary btn-small" onClick={onExport}>
                <Icon name="download" size={17} />
                Экспортировать копию
              </button>
              <button
                type="button"
                class="btn btn-secondary btn-small"
                onClick={() => importRef.current?.click()}
              >
                <Icon name="upload" size={17} />
                Импортировать
              </button>
            </div>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              class="visually-hidden"
              tabIndex={-1}
              onChange={(e) => {
                const input = e.currentTarget as HTMLInputElement;
                const file = input.files?.[0];
                input.value = '';
                if (file) onImport(file);
              }}
            />
            <p class="settings-hint">
              Резервная копия — JSON-файл без шифрования. В нём есть номера карт, поэтому храните файл
              в надёжном месте и не отправляйте в мессенджеры и облако.
            </p>
            {!wipeArmed ? (
              <button
                type="button"
                class="btn btn-danger btn-small"
                onClick={() => setWipeArmed(true)}
              >
                <Icon name="trash" size={17} />
                Стереть все данные
              </button>
            ) : (
              <div class="lock-reset">
                <p class="lock-reset-text">
                  Будут удалены все карты, настройки, ключ шифрования, привязки аккаунтов, токен
                  сервиса подписи и согласие на статистику на этом устройстве. Аккаунт на сервере
                  останется — удалить его можно отдельно. Действие необратимо.
                </p>
                <div class="lock-reset-actions">
                  <button
                    type="button"
                    class="btn btn-danger btn-small"
                    disabled={wiping}
                    onClick={() => {
                      if (wiping) return;
                      setWiping(true);
                      void onWipeAll().catch(() => {
                        setWiping(false);
                        onToast?.('Не удалось удалить данные', 'error');
                      });
                    }}
                  >
                    {wiping ? 'Удаляем…' : 'Стереть всё'}
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary btn-small"
                    disabled={wiping}
                    onClick={() => setWipeArmed(false)}
                  >
                    Отмена
                  </button>
                </div>
              </div>
            )}
            {onAddDemo && (
              <button type="button" class="link-btn link-left" onClick={onAddDemo}>
                Загрузить демо-карты (только в режиме разработки)
              </button>
            )}
          </div>
        </div>
      </section>

      <section class="settings-group">
        <h2 class="settings-group-title">Приватность и статистика</h2>
        <div class="settings-card">
          <p class="settings-text">
            Карты и настройки хранятся только на этом устройстве в зашифрованном виде. Сервер
            аккаунтов получает только имя пользователя, хеш пароля и дату создания — доступ к картам
            у него отсутствует.
          </p>
          <SwitchRow
            title="Анонимная статистика"
            sub={
              statsAvailable
                ? 'Согласие на отправку обезличенных событий использования'
                : 'В этой сборке сбор статистики не подключён'
            }
            checked={statsConsent}
            disabled={!statsAvailable}
            onChange={onStatsConsentChange}
          />
          <p class="settings-hint">
            По умолчанию выключена. При согласии отправляются только названия действий (открытие
            приложения, добавление или удаление карты, смена PIN, создание профиля) — без номеров и
            названий карт, без идентификаторов устройства, cookie и IP-адреса в сохраняемых данных.
            Согласие можно отозвать в любой момент.
          </p>
          <div class="settings-buttons">
            <button type="button" class="link-btn link-left" onClick={onOpenPrivacy}>
              Политика конфиденциальности
            </button>
          </div>
        </div>
      </section>

      <section class="settings-group">
        <h2 class="settings-group-title">Apple Wallet</h2>
        <div class="settings-card">
          <div class="settings-row settings-row-stack">
            <p class="settings-text">
              На экране карты в меню «⋯» есть пункт <strong>«Добавить в Apple Wallet»</strong>. Он
              собирает .pkpass и отправляет его в сервис подписи. Сервису нужны сертификат Pass Type
              ID, ключ и сертификат Apple WWDR — без них iOS не примет файл.
            </p>
            <label class="settings-label" for="pass-url">
              Адрес сервиса подписи
            </label>
            <input
              id="pass-url"
              class="input mono"
              value={passUrl}
              onInput={(e) => onPassUrlChange((e.currentTarget as HTMLInputElement).value)}
              placeholder="http://localhost:8787"
              autocomplete="off"
              spellcheck={false}
            />
            <p class="settings-hint">
              Локальный сервис: <code>npm run pass:server</code>. Он не хранит карты и работает только
              на вашем компьютере. Без токена доступа сервис не принимает запросы.
            </p>
            <label class="settings-label" for="pass-token">
              Токен доступа
            </label>
            <input
              id="pass-token"
              class="input mono"
              type="password"
              value={passToken}
              onInput={(e) => onPassTokenChange((e.currentTarget as HTMLInputElement).value)}
              placeholder="значение PASS_TOKEN"
              autocomplete="off"
              spellcheck={false}
            />
            <p class="settings-hint">
              Передаётся в заголовке <code>Authorization</code> и хранится в зашифрованном виде
              только на этом устройстве.
            </p>
            <div class="settings-buttons">
              <button
                type="button"
                class="btn btn-secondary btn-small"
                disabled={checking}
                onClick={() => void handleCheckPass()}
              >
                <Icon name="wallet" size={17} />
                {checking ? 'Проверяем…' : 'Проверить сервис'}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section class="settings-group">
        <h2 class="settings-group-title">О приложении</h2>
        <div class="settings-card about-card">
          <div class="about-icon" aria-hidden="true">
            <Icon name="shield" size={22} />
          </div>
          <div>
            <div class="about-title">
              {APP_NAME} <span class="about-version">{APP_VERSION}</span>
            </div>
            <p class="settings-text">
              Офлайн-кошелёк для дисконтных карт. Аккаунт нужен только для входа; карты хранятся
              только на устройстве в зашифрованном виде и на сервер не отправляются. Рекламы и
              обязательной аналитики нет: анонимная статистика — только по вашему согласию.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function SwitchRow({
  title,
  sub,
  checked,
  disabled = false,
  onChange
}: {
  title: string;
  sub?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label class={`switch-row ${disabled ? 'is-disabled' : ''}`}>
      <span class="switch-copy">
        <span class="switch-title">{title}</span>
        {sub && <span class="switch-sub">{sub}</span>}
      </span>
      <input
        type="checkbox"
        class="switch-input"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)}
      />
      <span class="switch-ui" aria-hidden="true" />
    </label>
  );
}
