import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  BRANDS,
  brandById,
  detectBrand,
  findBrandByName,
  suggestBrands,
  type BrandPreset
} from '../data/brands';
import { CATEGORIES, categoryLabel } from '../data/categories';
import type { Card, CategoryId, DynamicQrConfig, ScanResult, Symbology, ToastKind } from '../types';
import { autoSymbology, normalizeCodeValue, SYMBOLOGIES, symbologyLabel, validateCode } from '../lib/barcode';
import { nextFavoriteOrder, resolveCardColor } from '../lib/cards';
import {
  DYNAMIC_PERIOD_DEFAULT,
  DYNAMIC_PERIOD_MAX,
  DYNAMIC_PERIOD_MIN,
  normalizeDynamicPeriod,
  normalizeDynamicQr,
  validateDynamicQr
} from '../lib/dynamicQr';
import { scanImageFile, type ScanOutcome } from '../lib/scan';
import { cardGradient, COLOR_SWATCHES, contrastText, uid } from '../lib/utils';
import { BrandPattern } from './BrandPattern';
import { Icon } from './Icon';
import { Scanner } from './Scanner';
import { Sheet } from './Sheet';

interface AddCardSheetProps {
  initial?: Card | null;
  prefillName?: string;
  existingCards: Card[];
  onClose: () => void;
  onSave: (card: Card) => Promise<void> | void;
  onToast?: (text: string, kind?: ToastKind) => void;
}

type SymChoice = 'auto' | Symbology;

export function AddCardSheet({
  initial,
  prefillName,
  existingCards,
  onClose,
  onSave
}: AddCardSheetProps) {
  const editing = Boolean(initial);
  const prefillIsCode = !editing && !!prefillName && /^[\d\s-]{6,}$/.test(prefillName.trim());
  const [stage, setStage] = useState<'capture' | 'form'>(() =>
    editing || prefillName ? 'form' : 'capture'
  );
  const [showScanner, setShowScanner] = useState(false);
  const [name, setName] = useState(
    initial?.name ?? (prefillIsCode ? '' : prefillName ?? '')
  );
  const [codeValue, setCodeValue] = useState(
    initial?.code.value ?? (prefillIsCode ? (prefillName ?? '').trim() : '')
  );
  const [symChoice, setSymChoice] = useState<SymChoice>(initial ? initial.code.sym : 'auto');
  const [number, setNumber] = useState(initial?.number ?? '');
  const [category, setCategory] = useState<CategoryId>(initial?.category ?? 'other');
  const [color, setColor] = useState(initial ? resolveCardColor(initial) : '#34343A');
  const [brandId, setBrandId] = useState<string | undefined>(initial?.brandId);
  const [favorite, setFavorite] = useState(initial?.favorite ?? false);
  const [formError, setFormError] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [justScanned, setJustScanned] = useState(false);
  const [dynamicEnabled, setDynamicEnabled] = useState(Boolean(initial?.dynamicQr));
  const [dynamicMode, setDynamicMode] = useState<'template' | 'url'>(
    initial?.dynamicQr?.url ? 'url' : 'template'
  );
  const [dynamicTemplate, setDynamicTemplate] = useState(initial?.dynamicQr?.template ?? '');
  const [dynamicPeriod, setDynamicPeriod] = useState(
    String(initial?.dynamicQr?.periodSec ?? DYNAMIC_PERIOD_DEFAULT)
  );
  const [dynamicUrl, setDynamicUrl] = useState(initial?.dynamicQr?.url ?? '');
  const [dynamicToken, setDynamicToken] = useState(initial?.dynamicQr?.token ?? '');

  const nameRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const manualBrand = useRef(Boolean(initial?.brandId));
  const manualCategory = useRef(Boolean(initial?.category));
  const manualColor = useRef(Boolean(initial?.color));

  const derivedSym: Symbology = symChoice === 'auto' ? autoSymbology(codeValue) : symChoice;
  const codeError = codeValue.trim() ? validateCode(derivedSym, codeValue) : null;
  const suggestions = useMemo(() => suggestBrands(name, 4), [name]);
  const previewBrand = brandById(brandId) ?? detectBrand({ name, code: codeValue });

  useEffect(() => {
    if (stage === 'form' && !showScanner) {
      requestAnimationFrame(() => {
        document.querySelector('.sheet-body')?.scrollTo({ top: 0 });
      });
    }
  }, [stage, showScanner]);

  const applyBrand = (brand: BrandPreset) => {
    manualBrand.current = true;
    manualCategory.current = true;
    manualColor.current = true;
    setName(brand.name);
    setBrandId(brand.id);
    setCategory(brand.category);
    setColor(brand.color);
  };

  /** Автоопределение бренда по названию и/или коду; ручные правки пользователя не перезаписывает. */
  const applyDetected = (nextName: string, codeText: string, allowRename: boolean) => {
    const brand = detectBrand({ name: nextName, code: codeText });
    if (!brand) return;
    if (!manualBrand.current) setBrandId(brand.id);
    if (!manualCategory.current) setCategory(brand.category);
    if (!manualColor.current) setColor(brand.color);
    if (allowRename && !nextName.trim()) setName(brand.name);
  };

  const onNameInput = (value: string) => {
    setName(value);
    applyDetected(value, codeValue, false);
  };

  const onNameBlur = () => {
    if (manualBrand.current) return;
    const brand = findBrandByName(name) ?? detectBrand({ name, code: codeValue });
    if (!brand) return;
    setBrandId(brand.id);
    if (!manualCategory.current) setCategory(brand.category);
    if (!manualColor.current) setColor(brand.color);
  };

  const handleScanResult = (result: ScanResult) => {
    setCodeValue(result.value);
    setSymChoice(result.sym);
    if (result.sym !== 'qr') setNumber('');
    applyDetected(name, result.value, true);
    setJustScanned(true);
    setFormError(null);
    setCaptureError(null);
    setShowScanner(false);
    setStage('form');
  };

  const handleOutcome = (outcome: ScanOutcome) => {
    if (outcome.status === 'ok') {
      handleScanResult(outcome.result);
      return;
    }
    if (outcome.status === 'unsupported') {
      setCaptureError(
        `Формат ${outcome.format} пока не поддерживается. Введите номер карты вручную.`
      );
      return;
    }
    setCaptureError('Код не найден. Попробуйте другое фото или введите номер вручную.');
  };

  const onPhotoPicked = async (file: File | undefined) => {
    if (!file) return;
    setPhotoBusy(true);
    setCaptureError(null);
    const outcome = await scanImageFile(file);
    setPhotoBusy(false);
    handleOutcome(outcome);
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (saving) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Укажите название карты');
      nameRef.current?.focus();
      return;
    }
    const finalSym: Symbology = symChoice === 'auto' ? autoSymbology(codeValue) : symChoice;
    const finalValue = normalizeCodeValue(finalSym, codeValue);
    const error = validateCode(finalSym, finalValue);
    if (error) {
      setFormError(error);
      document.getElementById('card-code')?.focus();
      return;
    }
    let dynamicQr: DynamicQrConfig | undefined;
    if (finalSym === 'qr' && dynamicEnabled) {
      dynamicQr =
        dynamicMode === 'template'
          ? { template: dynamicTemplate.trim(), periodSec: normalizeDynamicPeriod(dynamicPeriod) }
          : {
              url: dynamicUrl.trim(),
              ...(dynamicToken.trim() ? { token: dynamicToken.trim() } : {})
            };
      const dynamicProblem = validateDynamicQr(dynamicQr);
      if (dynamicProblem) {
        setFormError(dynamicProblem);
        document
          .getElementById(dynamicMode === 'template' ? 'dynamic-template' : 'dynamic-url')
          ?.focus();
        return;
      }
      const normalizedDynamic = normalizeDynamicQr(dynamicQr);
      if (!normalizedDynamic) {
        setFormError('Проверьте настройки динамического QR-кода.');
        return;
      }
      dynamicQr = normalizedDynamic;
    }
    setFormError(null);

    const now = Date.now();
    const others = existingCards.filter((c) => c.id !== initial?.id);
    const wasFavorite = initial?.favorite ?? false;
    const favoriteOrder = favorite
      ? wasFavorite && initial?.favoriteOrder
        ? initial.favoriteOrder
        : nextFavoriteOrder(others)
      : (initial?.favoriteOrder ?? 0);

    const finalBrand = brandId ?? detectBrand({ name: trimmedName, code: finalValue })?.id;
    const card: Card = {
      id: initial?.id ?? uid(),
      name: trimmedName,
      category,
      code: { sym: finalSym, value: finalValue },
      color,
      favorite,
      favoriteOrder,
      createdAt: initial?.createdAt ?? now,
      updatedAt: now
    };
    if (finalBrand) card.brandId = finalBrand;
    if (finalSym === 'qr' && number.trim()) card.number = number.trim();
    if (dynamicQr) card.dynamicQr = dynamicQr;
    if (initial?.lastUsedAt) card.lastUsedAt = initial.lastUsedAt;
    if (initial?.useCount !== undefined) card.useCount = initial.useCount;

    setSaving(true);
    try {
      await onSave(card);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Не удалось сохранить карту');
      setSaving(false);
    }
  };

  const title = showScanner ? 'Сканировать код' : editing ? 'Изменить карту' : 'Новая карта';

  if (stage === 'capture') {
    return (
      <Sheet title={title} onClose={onClose}>
        {showScanner ? (
          <Scanner
            onResult={handleScanResult}
            onCancel={() => setShowScanner(false)}
            onManual={() => {
              setShowScanner(false);
              setStage('form');
            }}
          />
        ) : (
          <div class="capture">
            <p class="capture-lead">
              Добавьте карту любым способом. Данные останутся на этом устройстве.
            </p>
            <div class="capture-options">
              <button type="button" class="capture-btn" onClick={() => setShowScanner(true)}>
                <span class="capture-icon" aria-hidden="true">
                  <Icon name="camera" size={23} />
                </span>
                <span class="capture-text">
                  <span class="capture-title">Сканировать код</span>
                  <span class="capture-sub">Наведите камеру на штрих-код или QR</span>
                </span>
                <Icon name="chevron-right" size={18} />
              </button>
              <button
                type="button"
                class="capture-btn"
                disabled={photoBusy}
                onClick={() => photoRef.current?.click()}
              >
                <span class="capture-icon" aria-hidden="true">
                  <Icon name="image" size={23} />
                </span>
                <span class="capture-text">
                  <span class="capture-title">
                    {photoBusy ? 'Ищем код…' : 'Загрузить фото или скриншот'}
                  </span>
                  <span class="capture-sub">
                    Подойдёт фото пластиковой карты или экран приложения магазина
                  </span>
                </span>
                <Icon name="chevron-right" size={18} />
              </button>
              <button type="button" class="capture-btn" onClick={() => setStage('form')}>
                <span class="capture-icon" aria-hidden="true">
                  <Icon name="keyboard" size={23} />
                </span>
                <span class="capture-text">
                  <span class="capture-title">Ввести номер вручную</span>
                  <span class="capture-sub">Номер карты или текст QR-кода</span>
                </span>
                <Icon name="chevron-right" size={18} />
              </button>
            </div>
            {captureError && (
              <div class="form-error" role="alert">
                {captureError}
              </div>
            )}
            <input
              ref={photoRef}
              type="file"
              accept="image/*"
              class="visually-hidden"
              tabIndex={-1}
              onChange={(e) => {
                const input = e.currentTarget as HTMLInputElement;
                const file = input.files?.[0];
                input.value = '';
                void onPhotoPicked(file);
              }}
            />
          </div>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet title={title} onClose={onClose} full>
      <form class="card-form" onSubmit={handleSubmit} noValidate>
        {!editing && (
          <button
            type="button"
            class="form-back"
            onClick={() => {
              setStage('capture');
              setCaptureError(null);
            }}
          >
            <Icon name="chevron-left" size={18} />
            Другой способ
          </button>
        )}

        {justScanned && (
          <div class="scan-success" role="status">
            <Icon name="check" size={16} />
            Код распознан — проверьте поля
          </div>
        )}

        {(previewBrand || name.trim() || codeValue.trim()) && (
          <div class="brand-preview-wrap">
            <div class="brand-preview" style={{ background: cardGradient(color), color: contrastText(color) }}>
              <BrandPattern brand={previewBrand} opacity={0.26} />
              <span class="bp-mark" aria-hidden="true">
                {previewBrand?.monogram ?? (name.trim() ? name.trim().slice(0, 1).toUpperCase() : '?')}
              </span>
              <span class="bp-info">
                <span class="bp-name">{name.trim() || previewBrand?.name || 'Название карты'}</span>
                <span class="bp-sub">
                  {previewBrand ? `${previewBrand.name} · ` : ''}
                  {categoryLabel(category)}
                </span>
              </span>
            </div>
            <p class="brand-preview-hint">
              {previewBrand
                ? manualBrand.current
                  ? `Бренд: ${previewBrand.name}. Цвет и категорию можно изменить.`
                  : `Бренд определён автоматически: ${previewBrand.name}. Цвет и категорию можно изменить.`
                : 'Так будет выглядеть карточка. Бренд определится по названию или коду.'}
            </p>
          </div>
        )}

        <div class="field">
          <label for="card-code">Код карты</label>
          <input
            id="card-code"
            class="input mono"
            value={codeValue}
            onInput={(e) => {
              const value = (e.currentTarget as HTMLInputElement).value;
              setCodeValue(value);
              setJustScanned(false);
              applyDetected(name, value, true);
            }}
            placeholder="Например, 2000 0000 0001 5"
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
          />
          <div class="field-inline">
            <select
              class="select"
              aria-label="Формат кода"
              value={symChoice}
              onChange={(e) => setSymChoice((e.currentTarget as HTMLSelectElement).value as SymChoice)}
            >
              <option value="auto">
                Авто{symChoice === 'auto' && codeValue.trim() ? ` · ${symbologyLabel(derivedSym)}` : ''}
              </option>
              {SYMBOLOGIES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          {codeError ? (
            <p class="field-error" role="alert">
              {codeError}
            </p>
          ) : codeValue.trim() ? (
            <p class="field-hint">Формат: {symbologyLabel(derivedSym)}</p>
          ) : (
            <p class="field-hint">Можно вставить номер с пробелами — мы их уберём.</p>
          )}
        </div>

        {derivedSym === 'qr' && (
          <div class="field">
            <label for="card-number">
              Номер для кассира <span class="optional">необязательно</span>
            </label>
            <input
              id="card-number"
              class="input mono"
              value={number}
              onInput={(e) => setNumber((e.currentTarget as HTMLInputElement).value)}
              placeholder="Если у карты есть номер"
              inputMode="numeric"
              autocomplete="off"
            />
            <p class="field-hint">
              Покажем его под QR-кодом — пригодится, если кассир вводит номер вручную.
            </p>
          </div>
        )}

        {derivedSym === 'qr' && (
          <div class="dynamic-qr-setup">
            <label class="switch-row">
              <span class="switch-copy">
                <span class="switch-title">Динамический QR-код</span>
                <span class="switch-sub">
                  Код меняется со временем: шаблон на устройстве или свежий код от HTTPS-поставщика
                </span>
              </span>
              <input
                type="checkbox"
                class="switch-input"
                checked={dynamicEnabled}
                onChange={(e) => setDynamicEnabled((e.currentTarget as HTMLInputElement).checked)}
              />
              <span class="switch-ui" aria-hidden="true" />
            </label>
            {dynamicEnabled && (
              <>
                <div class="field">
                  <label for="dynamic-mode">Как обновляется код</label>
                  <select
                    id="dynamic-mode"
                    class="select"
                    value={dynamicMode}
                    onChange={(e) => {
                      const mode = (e.currentTarget as HTMLSelectElement).value as 'template' | 'url';
                      setDynamicMode(mode);
                      setFormError(null);
                    }}
                  >
                    <option value="template">По шаблону на устройстве (работает офлайн)</option>
                    <option value="url">От поставщика по HTTPS</option>
                  </select>
                </div>
                {dynamicMode === 'template' ? (
                  <>
                    <div class="field">
                      <label for="dynamic-template">Шаблон динамического кода</label>
                      <input
                        id="dynamic-template"
                        class="input mono"
                        value={dynamicTemplate}
                        onInput={(e) => setDynamicTemplate((e.currentTarget as HTMLInputElement).value)}
                        placeholder="Например, https://pay.example/ticket?t={time}&c={value}"
                        autocomplete="off"
                        autocapitalize="off"
                        spellcheck={false}
                      />
                      <p class="field-hint">
                        Подстановки: {'{value}'} — код карты, {'{time}'} — время в секундах, {'{date}'} — дата
                        ГГГГММДД, {'{slot}'} — номер интервала. Новый QR считается на устройстве без сети.
                      </p>
                    </div>
                    <div class="field">
                      <label for="dynamic-period">Интервал обновления, секунд</label>
                      <input
                        id="dynamic-period"
                        class="input mono"
                        type="number"
                        min={DYNAMIC_PERIOD_MIN}
                        max={DYNAMIC_PERIOD_MAX}
                        value={dynamicPeriod}
                        onInput={(e) => setDynamicPeriod((e.currentTarget as HTMLInputElement).value)}
                      />
                      <p class="field-hint">
                        От {DYNAMIC_PERIOD_MIN} до {DYNAMIC_PERIOD_MAX} секунд. Код в шаблоне сменится в начале
                        следующего интервала.
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div class="field">
                      <label for="dynamic-url">Адрес поставщика свежего кода</label>
                      <input
                        id="dynamic-url"
                        class="input mono"
                        value={dynamicUrl}
                        onInput={(e) => setDynamicUrl((e.currentTarget as HTMLInputElement).value)}
                        placeholder="https://example.ru/api/qr"
                        inputMode="url"
                        autocomplete="off"
                        autocapitalize="off"
                        spellcheck={false}
                      />
                      <p class="field-hint">
                        Поставщик должен вернуть текст кода или JSON вида {'{"value":"…","ttl":60}'}.
                        Нужен HTTPS и CORS-доступ. Без сети покажем последний полученный код.
                      </p>
                    </div>
                    <div class="field">
                      <label for="dynamic-token">
                        Токен поставщика <span class="optional">необязательно</span>
                      </label>
                      <input
                        id="dynamic-token"
                        class="input mono"
                        type="password"
                        value={dynamicToken}
                        onInput={(e) => setDynamicToken((e.currentTarget as HTMLInputElement).value)}
                        placeholder="Bearer-токен, если нужен"
                        autocomplete="off"
                        spellcheck={false}
                      />
                      <p class="field-hint">
                        Передаётся только этому адресу и хранится в зашифрованном виде вместе с картой.
                      </p>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}

        <div class="field">
          <label for="card-name">Название</label>
          <input
            id="card-name"
            ref={nameRef}
            class="input"
            value={name}
            onInput={(e) => onNameInput((e.currentTarget as HTMLInputElement).value)}
            onBlur={onNameBlur}
            placeholder="Например, Пятёрочка"
            list="brand-list"
            autocomplete="off"
            autocapitalize="words"
          />
          <datalist id="brand-list">
            {BRANDS.map((b) => (
              <option key={b.id} value={b.name} />
            ))}
          </datalist>
          {suggestions.length > 0 && (
            <div class="suggestions" role="group" aria-label="Подходящие магазины">
              {suggestions.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  class="chip"
                  onClick={() => applyBrand(b)}
                >
                  {b.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div class="field">
          <label for="card-category">Категория</label>
          <select
            id="card-category"
            class="select"
            value={category}
            onChange={(e) => {
              manualCategory.current = true;
              setCategory((e.currentTarget as HTMLSelectElement).value as CategoryId);
            }}
          >
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div class="field">
          <label>Цвет карточки</label>
          <div class="color-row">
            {COLOR_SWATCHES.map((sw) => (
              <button
                key={sw}
                type="button"
                class={`swatch ${color.toLowerCase() === sw.toLowerCase() ? 'is-selected' : ''}`}
                style={{ background: sw }}
                onClick={() => {
                  manualColor.current = true;
                  setColor(sw);
                }}
                aria-label={`Цвет ${sw}`}
                aria-pressed={color.toLowerCase() === sw.toLowerCase()}
              />
            ))}
            <label class="swatch swatch-custom" title="Свой цвет">
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#34343A'}
                onInput={(e) => {
                  manualColor.current = true;
                  setColor((e.currentTarget as HTMLInputElement).value);
                }}
                aria-label="Свой цвет"
              />
              <span class="swatch-custom-ring" style={{ background: color }} aria-hidden="true" />
            </label>
          </div>
        </div>

        <label class="switch-row">
          <span class="switch-copy">
            <span class="switch-title">В избранное</span>
            <span class="switch-sub">Показывать в блоке избранного на главной</span>
          </span>
          <input
            type="checkbox"
            class="switch-input"
            checked={favorite}
            onChange={(e) => setFavorite((e.currentTarget as HTMLInputElement).checked)}
          />
          <span class="switch-ui" aria-hidden="true" />
        </label>

        {formError && (
          <div class="form-error" role="alert">
            {formError}
          </div>
        )}

        <button type="submit" class="btn btn-primary btn-block" disabled={saving}>
          {saving ? 'Сохраняем…' : editing ? 'Сохранить изменения' : 'Сохранить карту'}
        </button>
      </form>
    </Sheet>
  );
}
