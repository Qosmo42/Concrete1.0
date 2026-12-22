import { useEffect, useState } from 'preact/hooks';
import { categoryLabel } from '../data/categories';
import type { Card, Settings, ToastKind } from '../types';
import { symbologyLabel, validateCode } from '../lib/barcode';
import {
  dynamicPeriodMs,
  fetchDynamicQr,
  msUntilNextSlot,
  renderDynamicTemplate
} from '../lib/dynamicQr';
import { displayNumber, maskedCardNumber, monogramFor, resolveCardBrand, resolveCardColor } from '../lib/cards';
import { haptic, keepAwake, platformName, setBrightness } from '../lib/platform';
import { cardGradient, contrastText, formatNumber, rgbString, rgba } from '../lib/utils';
import { Barcode } from './Barcode';
import { BrandPattern } from './BrandPattern';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

interface CardViewProps {
  card: Card;
  settings: Settings;
  onBack: () => void;
  onToggleFavorite: (card: Card) => void;
  onEdit: (card: Card) => void;
  onDelete: (card: Card) => void;
  onToast: (text: string, kind?: ToastKind) => void;
  onAddToWallet: (card: Card) => void;
  walletBusy?: boolean;
}

export function CardView({
  card,
  settings,
  onBack,
  onToggleFavorite,
  onEdit,
  onDelete,
  onToast,
  onAddToWallet,
  walletBusy = false
}: CardViewProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dynamicValue, setDynamicValue] = useState<string | null>(null);
  const [dynamicError, setDynamicError] = useState<string | null>(null);
  const [dynamicBusy, setDynamicBusy] = useState(false);
  const [dynamicFreshAt, setDynamicFreshAt] = useState<number | null>(null);
  const [dynamicReload, setDynamicReload] = useState(0);

  const isQrCard = card.code.sym === 'qr';
  const dynamicCfg = isQrCard ? card.dynamicQr : undefined;
  const dynamicTemplate = dynamicCfg?.template?.trim() ?? '';
  const dynamicUrl = dynamicCfg?.url?.trim() ?? '';
  const isDynamicTemplate = Boolean(dynamicTemplate);
  const isDynamicUrl = Boolean(dynamicUrl);
  const dynamicPeriod = dynamicCfg ? dynamicPeriodMs(dynamicCfg) : 60_000;

  /* Динамический QR по шаблону: пересчитывается на границе интервала, работает офлайн. */
  useEffect(() => {
    if (!isDynamicTemplate) return;
    let cancelled = false;
    let timer = 0;
    const tick = () => {
      const now = Date.now();
      const value = renderDynamicTemplate(dynamicTemplate, card.code.value, dynamicPeriod, now);
      if (cancelled) return;
      const problem = validateCode('qr', value);
      if (problem) {
        setDynamicError('Шаблон динамического QR даёт некорректный код');
        setDynamicValue(null);
      } else {
        setDynamicError(null);
        setDynamicValue(value);
        setDynamicFreshAt(now);
      }
      timer = window.setTimeout(tick, Math.max(250, msUntilNextSlot(dynamicPeriod, Date.now()) + 30));
    };
    tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isDynamicTemplate, dynamicTemplate, dynamicPeriod, card.code.value]);

  /* Динамический QR от поставщика: свежий код при открытии, по истечении срока и по кнопке. */
  useEffect(() => {
    if (!isDynamicUrl || !dynamicCfg) return;
    let cancelled = false;
    let timer = 0;
    setDynamicBusy(true);
    setDynamicError(null);
    fetchDynamicQr(dynamicCfg)
      .then((res) => {
        if (cancelled) return;
        const now = Date.now();
        setDynamicValue(res.value);
        setDynamicFreshAt(now);
        setDynamicBusy(false);
        const ttl = res.expiresAt && res.expiresAt > now ? res.expiresAt - now : dynamicPeriod;
        const wait = Math.max(5000, Math.min(ttl, 24 * 60 * 60 * 1000));
        timer = window.setTimeout(() => {
          if (!cancelled) setDynamicReload((n) => n + 1);
        }, wait);
      })
      .catch((e) => {
        if (cancelled) return;
        setDynamicBusy(false);
        setDynamicError(e instanceof Error && e.message ? e.message : 'не удалось обновить код');
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isDynamicUrl, dynamicUrl, dynamicCfg?.token, dynamicPeriod, dynamicReload]);

  useEffect(() => {
    const native = platformName() !== 'web';
    if (settings.haptics) void haptic(settings.haptics, 'light');
    if (settings.brightnessBoost) void setBrightness(1);
    if (settings.keepAwake) void keepAwake(true);
    return () => {
      if (settings.brightnessBoost && native) void setBrightness(-1);
      if (settings.keepAwake) void keepAwake(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id, settings.brightnessBoost, settings.keepAwake, settings.haptics]);

  const color = resolveCardColor(card);
  const fg = contrastText(color);
  const brand = resolveCardBrand(card);
  const accent = brand?.accent;
  const numberRaw = displayNumber(card);
  const isQr = card.code.sym === 'qr';
  const shownCode = isQr && dynamicValue ? { sym: 'qr' as const, value: dynamicValue } : card.code;
  const displayValue = isQr ? numberRaw : numberRaw || card.code.value;
  const copyValue = isQr ? numberRaw : numberRaw || card.code.value;
  const subtitle = `${brand ? `${brand.name} · ` : ''}${categoryLabel(card.category)}`;
  const native = platformName() !== 'web';

  const copyNumber = async () => {
    if (!copyValue) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(copyValue);
      } else {
        const ta = document.createElement('textarea');
        ta.value = copyValue;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      void haptic(settings.haptics, 'light');
      onToast('Номер скопирован', 'success');
    } catch {
      onToast('Не удалось скопировать номер', 'error');
    }
  };

  let hint: string;
  if (native) {
    const parts: string[] = [];
    if (settings.brightnessBoost) parts.push('Яркость 100%');
    if (settings.keepAwake) parts.push('экран не гаснет');
    hint = parts.length ? parts.join(' · ') : 'Показывайте код с этой карточки';
  } else {
    hint = 'Для уверенного сканирования увеличьте яркость экрана';
  }

  return (
    <div class="screen card-screen">
      <header class="card-top">
        <button type="button" class="icon-btn" onClick={onBack} aria-label="Назад">
          <Icon name="chevron-left" size={26} />
        </button>
        <div class="card-top-title">{card.name}</div>
        <button
          type="button"
          class={`icon-btn star-top ${card.favorite ? 'is-fav' : ''}`}
          onClick={() => onToggleFavorite(card)}
          aria-label={card.favorite ? 'Убрать из избранного' : 'Добавить в избранное'}
          aria-pressed={card.favorite}
        >
          <Icon name="star" size={22} filled={card.favorite} />
        </button>
        <button type="button" class="icon-btn" onClick={() => setMenuOpen(true)} aria-label="Действия с картой">
          <Icon name="more" size={24} />
        </button>
      </header>

      <main class="card-stage">
        <article class="wallet-card" aria-label={`Карта ${card.name}`}>
          <div
            class="wallet-card-head"
            style={{ background: cardGradient(color), color: fg }}
          >
            {accent && (
              <span
                class="wc-glow"
                style={{ background: `radial-gradient(circle at 88% 12%, ${rgba(accent, 0.55)} 0%, transparent 62%)` }}
                aria-hidden="true"
              />
            )}
            <BrandPattern brand={brand} opacity={0.24} />
            <div class="wc-top">
              <div class="wc-brand">
                <span
                  class="wc-mark"
                  style={{ background: fg === '#ffffff' ? 'rgba(255,255,255,.17)' : 'rgba(0,0,0,.10)' }}
                  aria-hidden="true"
                >
                  {monogramFor(card)}
                </span>
                <div class="wc-titles">
                  <div class="wc-name">{card.name}</div>
                  <div class="wc-sub">{subtitle}</div>
                </div>
              </div>
              <div class="wc-masked">{maskedCardNumber(card)}</div>
            </div>
            <div class="wc-bottom">
              <span class="wc-chip" aria-hidden="true" />
              {brand && <span class="wc-brand-label">{brand.name}</span>}
            </div>
          </div>

          <div class="wallet-card-code">
            <Barcode code={shownCode} />
            {isDynamicTemplate && (
              <div class="dynamic-qr-bar">
                <span class={`dynamic-qr-status ${dynamicError ? 'is-error' : ''}`}>
                  {dynamicError
                    ? `${dynamicError}. Показан сохранённый код.`
                    : `Динамический QR · обновляется каждые ${Math.round(dynamicPeriod / 1000)} с`}
                </span>
              </div>
            )}
            {isDynamicUrl && (
              <div class="dynamic-qr-bar">
                <span class={`dynamic-qr-status ${dynamicError ? 'is-error' : ''}`}>
                  {dynamicBusy
                    ? 'Получаем свежий код…'
                    : dynamicError
                      ? `Не удалось обновить: ${dynamicError}. Показан ${dynamicValue ? 'последний полученный' : 'сохранённый'} код.`
                      : dynamicFreshAt
                        ? `Динамический QR · обновлён в ${new Date(dynamicFreshAt).toLocaleTimeString('ru-RU')}`
                        : 'Динамический QR'}
                </span>
                <button
                  type="button"
                  class="btn btn-secondary btn-small dynamic-qr-refresh"
                  disabled={dynamicBusy}
                  onClick={() => setDynamicReload((n) => n + 1)}
                >
                  Обновить
                </button>
              </div>
            )}
            {displayValue ? (
              <button
                type="button"
                class="wc-number"
                onClick={copyNumber}
                aria-label={`Скопировать номер ${displayValue}`}
              >
                {formatNumber(displayValue)}
              </button>
            ) : (
              <div class="wc-number wc-number-static">QR-код карты</div>
            )}
            <div class="wc-type">
              {symbologyLabel(card.code.sym)}
              {copyValue ? ' · нажмите на номер, чтобы скопировать' : ' · покажите код на кассе'}
            </div>
          </div>
        </article>

        <div class="card-hint">
          <Icon name="sun" size={16} />
          <span>{hint}</span>
        </div>

        <div class="card-actions">
          {copyValue && (
            <button type="button" class="btn btn-secondary" onClick={() => void copyNumber()}>
              <Icon name="copy" size={18} />
              Копировать номер
            </button>
          )}
          <button type="button" class="btn btn-secondary" onClick={() => onEdit(card)}>
            <Icon name="edit" size={18} />
            Изменить
          </button>
        </div>
      </main>

      {menuOpen && (
        <Sheet title="Действия с картой" onClose={() => setMenuOpen(false)}>
          <div class="action-list">
            <button
              type="button"
              class="action-row"
              disabled={walletBusy}
              onClick={() => {
                setMenuOpen(false);
                onAddToWallet(card);
              }}
            >
              <span class="action-icon">
                <Icon name="wallet" size={21} />
              </span>
              <span class="action-text">
                <span class="action-title">{walletBusy ? 'Готовим .pkpass…' : 'Добавить в Apple Wallet'}</span>
                <span class="action-sub">Файл .pkpass с кодом карты</span>
              </span>
            </button>
            <button
              type="button"
              class="action-row"
              onClick={() => {
                setMenuOpen(false);
                onEdit(card);
              }}
            >
              <span class="action-icon">
                <Icon name="edit" size={21} />
              </span>
              <span class="action-text">
                <span class="action-title">Изменить карту</span>
                <span class="action-sub">Название, номер, цвет, категория</span>
              </span>
            </button>
            <button
              type="button"
              class="action-row action-danger"
              onClick={() => {
                setMenuOpen(false);
                setConfirmDelete(true);
              }}
            >
              <span class="action-icon">
                <Icon name="trash" size={21} />
              </span>
              <span class="action-text">
                <span class="action-title">Удалить карту</span>
                <span class="action-sub">Карту можно будет добавить снова</span>
              </span>
            </button>
          </div>
        </Sheet>
      )}

      {confirmDelete && (
        <Sheet title="Удалить карту?" onClose={() => setConfirmDelete(false)}>
          <p class="sheet-text">
            Карта «{card.name}» будет удалена с этого устройства. Отменить действие будет нельзя.
          </p>
          <div class="sheet-actions">
            <button type="button" class="btn btn-secondary" onClick={() => setConfirmDelete(false)}>
              Отмена
            </button>
            <button
              type="button"
              class="btn btn-danger"
              onClick={() => {
                setConfirmDelete(false);
                onDelete(card);
              }}
            >
              Удалить
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** Преобразует hex в rgb-строку (используется в PassKit). */
export function hexToPassRgb(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 'rgb(52, 52, 58)';
  const n = parseInt(m[1], 16);
  return rgbString((n >> 16) & 255, (n >> 8) & 255, n & 255);
}
