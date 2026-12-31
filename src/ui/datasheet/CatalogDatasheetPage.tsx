/**
 * CircuitLoft — Full-Page Pre-Placement Catalog Datasheet (`CatalogDatasheetPage`)
 *
 * Opened directly from PickDevicesModal's "Datasheet" button (`openCatalogDatasheet`).
 * Clean 2-column engineering datasheet layout:
 *  - Start column: Interactive 2D/3D Package preview (without redundant meta strip) + IEEE Schematic
 *  - Main column: Overview summary + Full inline-editable 15-factor / family parameter table
 *    (containing all Absolute Maximum Ratings inline) + Specs + Pin Configuration.
 *
 * Saving workflow:
 *  - Factory catalog defaults stay 100% immutable.
 *  - Save as New Part is STRICTLY disabled (and a no-op) until at least one parameter is changed.
 *  - Once modified, clicking Save prompts the user to name the new part and saves it directly
 *    into its own category/section in PickDevicesModal (persisted in localStorage).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import {
  countParamDifferences,
  findCommercialVariant,
  getCatalogDevice,
  getCatalogShortName,
  getDefaultParams15,
  getFamilyDatasheetFields,
  isCustomBlankCatalogId,
} from '../../core/catalog';
import { formatEngineeringValue, formatResistance } from '../../core/colorCodes';
import {
  PARAM15_FIELDS,
  type ComponentParameters15,
  type NumericParam15Key,
  type Param15GroupId,
} from '../../core/contracts';
import { getTranslations } from '../../i18n/translations';
import { useStudioStore } from '../../store/useStudioStore';
import { MathText } from '../MathText';
import {
  DatasheetHeroPanel,
  DatasheetParamTable,
  DatasheetPinTable,
  DatasheetSpecsTable,
  ensureRatingsInDatasheetFields,
} from './DatasheetParts';

type ParamFilterId = 'all' | Param15GroupId;

export const CatalogDatasheetPage: React.FC = () => {
  const catalogDatasheet = useStudioStore((s) => s.catalogDatasheet);
  const userSavedParts = useStudioStore((s) => s.userSavedParts);
  const lang = useStudioStore((s) => s.lang);
  const theme = useStudioStore((s) => s.theme);
  const closeCatalogDatasheet = useStudioStore((s) => s.closeCatalogDatasheet);
  const saveUserCustomPart = useStudioStore((s) => s.saveUserCustomPart);

  const [overrides, setOverrides] = useState<Partial<ComponentParameters15>>({});
  const [enteredBlankKeys, setEnteredBlankKeys] = useState<NumericParam15Key[]>([]);
  const [paramFilter, setParamFilter] = useState<ParamFilterId>('all');
  const [resetTick, setResetTick] = useState(0);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveNameError, setSaveNameError] = useState(false);
  const saveNameInputRef = useRef<HTMLInputElement | null>(null);

  const catalogId = catalogDatasheet?.catalogId ?? null;
  const variantId = catalogDatasheet?.variantId ?? null;
  const savedPartId = catalogDatasheet?.savedPartId ?? null;

  const device = useMemo(() => (catalogId ? getCatalogDevice(catalogId) ?? null : null), [catalogId]);
  const selectedVariant = useMemo(
    () => (catalogId ? findCommercialVariant(catalogId, variantId) : null),
    [catalogId, variantId]
  );
  const existingSavedPart = useMemo(
    () => (savedPartId ? userSavedParts.find((p) => p.id === savedPartId) ?? null : null),
    [savedPartId, userSavedParts]
  );

  const factoryParams = useMemo(
    () => (device ? getDefaultParams15(device.id) : null),
    [device]
  );

  // Baseline parameters when opening the datasheet (factory + optional variant + optional saved part)
  const baselineOverrides = useMemo<Partial<ComponentParameters15>>(() => {
    const patch: Partial<ComponentParameters15> = {};
    if (selectedVariant?.paramsPatch) Object.assign(patch, selectedVariant.paramsPatch);
    if (existingSavedPart?.paramsOverrides) Object.assign(patch, existingSavedPart.paramsOverrides);
    return patch;
  }, [selectedVariant, existingSavedPart]);

  const baselineEnteredKeys = useMemo<readonly NumericParam15Key[]>(
    () => existingSavedPart?.enteredBlankKeys ?? [],
    [existingSavedPart]
  );

  const baselineParams = useMemo<ComponentParameters15 | null>(
    () => (factoryParams ? { ...factoryParams, ...baselineOverrides } : null),
    [factoryParams, baselineOverrides]
  );

  useEffect(() => {
    setOverrides({ ...baselineOverrides });
    setEnteredBlankKeys([...baselineEnteredKeys]);
    setParamFilter('all');
    setResetTick((n) => n + 1);
    setSaveDialogOpen(false);
    setSaveName('');
    setSaveNameError(false);
  }, [catalogId, variantId, savedPartId, baselineOverrides, baselineEnteredKeys]);

  useEffect(() => {
    if (saveDialogOpen) {
      window.setTimeout(() => saveNameInputRef.current?.focus(), 30);
    }
  }, [saveDialogOpen]);

  const isCustomBlank = device ? isCustomBlankCatalogId(device.id) && !existingSavedPart : false;

  const mergedParams = useMemo<ComponentParameters15 | null>(
    () => (factoryParams ? { ...factoryParams, ...overrides } : null),
    [factoryParams, overrides]
  );

  // Strict dirty count compared against opening baseline (0 until user modifies at least one parameter!)
  const changedCount = useMemo(() => {
    if (!device || !baselineParams || !mergedParams) return 0;
    return countParamDifferences(baselineParams, mergedParams, {
      isBlank: isCustomBlank,
      enteredBlankKeys,
      baselineEnteredKeys,
    });
  }, [device, baselineParams, mergedParams, isCustomBlank, enteredBlankKeys, baselineEnteredKeys]);

  if (!catalogDatasheet || !device || !factoryParams || !baselineParams || !mergedParams) return null;

  const t = getTranslations(lang);
  const canSave = changedCount > 0;
  const familyFields = getFamilyDatasheetFields(device);
  const hasColorBands = Boolean(device.assetContract.colorBandMeshName);
  const effectivePartNumber = existingSavedPart?.name ?? selectedVariant?.mpn ?? device.partNumber;
  const isResistor = device.category === 'resistors';
  const isBlankBjt = device.id === 'bjt-custom-blank';
  const isBlankMosfet = device.id === 'mosfet-custom-blank';

  const baseVisibleFields = familyFields
    ? familyFields
    : paramFilter === 'all'
      ? PARAM15_FIELDS
      : PARAM15_FIELDS.filter((f) => f.group === paramFilter);

  const visibleFields = ensureRatingsInDatasheetFields(
    baseVisibleFields,
    factoryParams,
    familyFields ? 'all' : paramFilter
  );

  const effectiveOhms =
    isResistor && typeof mergedParams.nominalValue === 'number' && mergedParams.nominalValue > 0
      ? mergedParams.nominalValue
      : selectedVariant?.numericValue ?? device.defaultNumericValue;

  const effectiveValueLabel = (() => {
    if (isBlankBjt && mergedParams.bjtPolarity) {
      return `Q? (${mergedParams.bjtPolarity.toUpperCase()})`;
    }
    if (isBlankMosfet && mergedParams.mosfetChannel) {
      return `M? (${mergedParams.mosfetChannel === 'pch' ? 'P-Ch' : 'N-Ch'})`;
    }
    if (typeof overrides.nominalValue === 'number' && overrides.nominalValue > 0) {
      if (isResistor) return formatResistance(overrides.nominalValue);
      if (device.unit) return formatEngineeringValue(overrides.nominalValue, device.unit);
    }
    if (existingSavedPart?.displayValue) return existingSavedPart.displayValue;
    if (selectedVariant?.displayValue) return selectedVariant.displayValue;
    return device.defaultValue;
  })();

  const handleCommitParam = (key: NumericParam15Key, val: number) => {
    setOverrides((prev) => ({ ...prev, [key]: val }));
    if (isCustomBlank) {
      setEnteredBlankKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    }
  };

  const handleClearBlankKey = (key: NumericParam15Key) => {
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setEnteredBlankKeys((prev) => prev.filter((k) => k !== key));
  };

  const handleResetField = (key: NumericParam15Key) => {
    setOverrides((prev) => {
      const next = { ...prev };
      const baseOverride = baselineOverrides[key];
      if (baseOverride !== undefined) {
        (next as Record<string, unknown>)[key] = baseOverride;
      } else {
        delete next[key];
      }
      return next;
    });
  };

  const handleResetAll = () => {
    setOverrides({ ...baselineOverrides });
    setEnteredBlankKeys([...baselineEnteredKeys]);
    setResetTick((n) => n + 1);
    setSaveDialogOpen(false);
  };

  const handleRequestSave = () => {
    // Strictly impossible to save until at least one parameter has been changed!
    if (!canSave) return;
    setSaveNameError(false);
    setSaveDialogOpen(true);
  };

  const handleConfirmSave = () => {
    if (!canSave) return;
    const trimmed = saveName.trim();
    if (!trimmed) {
      setSaveNameError(true);
      saveNameInputRef.current?.focus();
      return;
    }
    const customNum =
      typeof overrides.nominalValue === 'number' && overrides.nominalValue > 0
        ? overrides.nominalValue
        : existingSavedPart?.numericValue ??
          selectedVariant?.numericValue ??
          device.defaultNumericValue ??
          null;

    const saved = saveUserCustomPart({
      name: trimmed,
      baseCatalogId: device.id,
      baseVariantId: selectedVariant?.id ?? existingSavedPart?.baseVariantId ?? null,
      baselineParams,
      currentParams: mergedParams,
      paramsOverrides: overrides,
      isBlank: isCustomBlank,
      enteredBlankKeys,
      baselineEnteredKeys,
      numericValue: customNum,
      displayValue: effectiveValueLabel,
    });
    if (saved) {
      setSaveDialogOpen(false);
      setSaveName('');
    }
  };

  const paramFilterTabs: Array<{ id: ParamFilterId; label: string }> = [
    { id: 'all', label: t.dsParamAll },
    { id: 'electrical', label: t.param15Tabs.electrical },
    { id: 'parasitics', label: t.param15Tabs.parasitics },
    { id: 'thermal', label: t.param15Tabs.thermal },
    { id: 'noise', label: t.param15Tabs.noise },
  ];

  const BackIcon = lang === 'fa' ? ArrowRight : ArrowLeft;
  const saveBtnLabel = lang === 'fa' ? 'ذخیره به عنوان قطعه جدید' : 'Save as New Part';
  const saveDisabledHint =
    lang === 'fa'
      ? 'برای ذخیره به عنوان قطعه جدید، ابتدا حداقل یک پارامتر را تغییر دهید.'
      : 'Modify at least one parameter to save as a new part.';

  return (
    <div
      className="vc-modal-backdrop vc-ds-fullpage-backdrop vc-ds-catalog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${effectivePartNumber} ${t.dsFullPageBadge}`}
      data-testid="catalog-datasheet-page"
    >
      <div className="vc-datasheet-modal vc-ds-fullpage">
        {/* ==================== FULL-PAGE HEADER ==================== */}
        <header className="vc-ds-header">
          <div className="vc-ds-header-top">
            <div className="vc-ds-identity">
              <button
                type="button"
                className="vc-ds-back-btn"
                onClick={closeCatalogDatasheet}
                data-testid="catalog-ds-back-btn"
              >
                <BackIcon size={14} />
                <span>{t.dsBackToLibrary}</span>
              </button>

              <span className="vc-ds-desig eng-ltr">{device.designatorPrefix}?</span>

              <div className="vc-ds-title-block">
                <div className="vc-ds-title-row">
                  <span className="vc-ds-part eng-ltr">{effectivePartNumber}</span>
                  <span className="vc-ds-pkg eng-ltr">{device.packageName}</span>
                  <span className="vc-ds-kind-pill real">{t.dsFullPageBadge}</span>
                  {!isCustomBlank && changedCount > 0 && (
                    <span className="vc-ds-edited-pill" data-testid="catalog-ds-edited-badge">
                      {t.dsEditedBadge} ({changedCount})
                    </span>
                  )}
                  {isCustomBlank && (
                    <span className="vc-ds-blank-pill" data-testid="catalog-ds-blank-badge">
                      <Sparkles size={10} />
                      <span>{t.dsBlankBadge}</span>
                    </span>
                  )}
                </div>
                <div className="vc-ds-subtitle">
                  <MathText
                    text={existingSavedPart ? existingSavedPart.name : getCatalogShortName(device, lang)}
                  />
                  {effectiveValueLabel && (
                    <span className="vc-ds-val-chip eng-ltr">{effectiveValueLabel}</span>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="vc-btn vc-btn-primary"
                style={{ height: 32, paddingInline: 14, fontSize: 12 }}
                disabled={!canSave}
                title={!canSave ? saveDisabledHint : saveBtnLabel}
                onClick={handleRequestSave}
                data-testid="catalog-ds-save-btn"
              >
                <Save size={14} />
                <span>{saveBtnLabel}</span>
              </button>
              <button
                type="button"
                className="vc-ds-close-btn"
                onClick={closeCatalogDatasheet}
                aria-label={t.pickClose}
                title={`${t.pickClose} (Esc)`}
                data-testid="catalog-ds-close-btn"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        </header>

        {/* ==================== FULL-PAGE 2-COLUMN BODY (CLEAN — NO LEFT PLACEMENT BOX) ==================== */}
        <div className="vc-ds-body vc-scroll">
          <div className="vc-ds-grid vc-ds-grid-full no-controls">
            {/* START COLUMN: Large 3D/2D Hero (Clean, zero meta texts below) + IEEE Schematic */}
            <div className="vc-ds-col-left">
              <DatasheetHeroPanel
                device={device}
                theme={theme}
                t={t}
                valueLabel={effectiveValueLabel}
                overrideOhms={effectiveOhms}
                overrideBandCount={isResistor && hasColorBands ? device.defaultBandCount : undefined}
                ledColor={mergedParams.ledColor}
              />
            </div>

            {/* MAIN COLUMN: Overview + All 15-Factor / Family Parameters (incl. Max Ratings) + Specs + Pinout */}
            <div className="vc-ds-col-center">
              <section className="vc-ds-card vc-ds-overview-card">
                <div className="vc-ds-card-head">
                  <span className="vc-ds-card-title">
                    <FileText size={13} style={{ color: 'var(--accent)' }} />
                    <span>{t.dsSummaryTitle}</span>
                  </span>
                </div>
                <p className="vc-ds-summary-text">
                  <MathText
                    text={lang === 'fa' ? device.datasheetSummaryFa : device.datasheetSummaryEn}
                  />
                </p>
                <p className="vc-ds-summary-sub">
                  <MathText text={lang === 'fa' ? device.descriptionFa : device.descriptionEn} />
                </p>
              </section>

              <section className="vc-ds-card vc-ds-params-card" data-testid="catalog-ds-params-section">
                <div className="vc-ds-card-head">
                  <span className="vc-ds-card-title">
                    <Sliders size={13} style={{ color: 'var(--accent)' }} />
                    <span>{t.dsElecTableTitle}</span>
                    {!isCustomBlank && changedCount > 0 && (
                      <span className="vc-ds-edited-pill" style={{ fontSize: 9.5 }}>
                        {t.dsEditedBadge} ({changedCount})
                      </span>
                    )}
                    {isCustomBlank && (
                      <span className="vc-ds-blank-pill" style={{ fontSize: 9.5 }}>
                        {t.dsBlankBadge}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    className="vc-btn vc-btn-surface"
                    style={{ height: 26, fontSize: 11, paddingInline: 10 }}
                    onClick={handleResetAll}
                    disabled={!canSave}
                    data-testid="catalog-ds-reset-btn"
                  >
                    <RotateCcw size={12} />
                    <span>{familyFields && !isCustomBlank ? t.dsResetFactory : t.dsResetDefaults}</span>
                  </button>
                </div>

                {/* Inline Polarity Selector for Custom Blank BJT / MOSFET */}
                {isBlankBjt && (() => {
                  const mode = mergedParams.bjtPolarity === 'pnp' ? 'pnp' : 'npn';
                  return (
                    <div
                      className="vc-field"
                      style={{ maxWidth: 280 }}
                      data-testid="catalog-ds-bjt-polarity"
                    >
                      <div className="vc-field-label">
                        <span>{t.dsPolarityLabel}</span>
                        <span className="vc-badge vc-badge-accent eng-ltr">{mode.toUpperCase()}</span>
                      </div>
                      <div className="vc-seg" style={{ width: '100%' }} dir="ltr">
                        <button
                          type="button"
                          className={`vc-seg-btn ${mode === 'npn' ? 'active' : ''}`}
                          style={{ flex: 1, justifyContent: 'center' }}
                          onClick={() => setOverrides((p) => ({ ...p, bjtPolarity: 'npn' }))}
                        >
                          NPN
                        </button>
                        <button
                          type="button"
                          className={`vc-seg-btn ${mode === 'pnp' ? 'active' : ''}`}
                          style={{ flex: 1, justifyContent: 'center' }}
                          onClick={() => setOverrides((p) => ({ ...p, bjtPolarity: 'pnp' }))}
                        >
                          PNP
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {isBlankMosfet && (() => {
                  const mode = mergedParams.mosfetChannel === 'pch' ? 'pch' : 'nch';
                  return (
                    <div
                      className="vc-field"
                      style={{ maxWidth: 280 }}
                      data-testid="catalog-ds-mosfet-channel"
                    >
                      <div className="vc-field-label">
                        <span>{t.dsPolarityLabel}</span>
                        <span className="vc-badge vc-badge-accent eng-ltr">
                          {mode === 'pch' ? 'P-CH' : 'N-CH'}
                        </span>
                      </div>
                      <div className="vc-seg" style={{ width: '100%' }} dir="ltr">
                        <button
                          type="button"
                          className={`vc-seg-btn ${mode === 'nch' ? 'active' : ''}`}
                          style={{ flex: 1, justifyContent: 'center' }}
                          onClick={() => setOverrides((p) => ({ ...p, mosfetChannel: 'nch' }))}
                        >
                          N-Channel
                        </button>
                        <button
                          type="button"
                          className={`vc-seg-btn ${mode === 'pch' ? 'active' : ''}`}
                          style={{ flex: 1, justifyContent: 'center' }}
                          onClick={() => setOverrides((p) => ({ ...p, mosfetChannel: 'pch' }))}
                        >
                          P-Channel
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {!familyFields && (
                  <div className="vc-ds-filter-pills" role="tablist">
                    {paramFilterTabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={paramFilter === tab.id}
                        className={`vc-ds-pill ${paramFilter === tab.id ? 'active' : ''}`}
                        onClick={() => setParamFilter(tab.id)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}

                <DatasheetParamTable
                  lang={lang}
                  t={t}
                  fields={visibleFields}
                  values={mergedParams}
                  factory={baselineParams}
                  isBlank={isCustomBlank}
                  enteredKeys={enteredBlankKeys}
                  onCommit={handleCommitParam}
                  onClear={handleClearBlankKey}
                  onResetField={handleResetField}
                  resetSignal={`${device.id}:${variantId ?? ''}:${savedPartId ?? ''}:${resetTick}`}
                />
              </section>

              <DatasheetSpecsTable device={device} t={t} />
              <DatasheetPinTable device={device} t={t} />
            </div>
          </div>
        </div>

        {/* ==================== FULL-PAGE FOOTER (CONCISE STATUS — NO DUPLICATE HEADER BUTTONS) ==================== */}
        <footer className="vc-ds-footer">
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            {canSave
              ? lang === 'fa'
                ? `${changedCount} پارامتر ویرایش شده — برای ذخیره، «${saveBtnLabel}» در نوار بالا را بزنید.`
                : `${changedCount} parameter(s) modified — use "${saveBtnLabel}" above to save.`
              : saveDisabledHint}
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span>{t.dsBackToLibrary}</span>
            <span className="vc-ctx-kbd eng-ltr">Esc</span>
          </span>
        </footer>

        {/* ==================== SAVE AS NEW PART NAME DIALOG ==================== */}
        {saveDialogOpen && canSave && (
          <div
            className="vc-ds-save-overlay"
            role="dialog"
            aria-modal="true"
            data-testid="catalog-ds-save-dialog"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSaveDialogOpen(false);
            }}
          >
            <div className="vc-ds-save-card">
              <div className="vc-ds-save-card-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Save size={15} style={{ color: 'var(--accent)' }} />
                  <strong>{saveBtnLabel}</strong>
                </div>
                <button
                  type="button"
                  className="vc-ds-close-btn"
                  onClick={() => setSaveDialogOpen(false)}
                  aria-label={t.pickClose}
                >
                  <X size={14} />
                </button>
              </div>

              <p className="vc-ds-save-card-desc">
                {lang === 'fa'
                  ? `${changedCount} پارامتر تغییر داده شده است. برای ذخیره این قطعه به‌عنوان یک قطعه جدید در بخش خودش، نام دلخواه وارد کنید:`
                  : `${changedCount} parameter(s) modified. Enter a name to save this as a new reusable part in its own library section:`}
              </p>

              <input
                ref={saveNameInputRef}
                type="text"
                className={`vc-input vc-ds-save-input ${saveNameError ? 'invalid' : ''}`}
                value={saveName}
                placeholder={
                  lang === 'fa'
                    ? 'نام قطعه جدید را وارد کنید...'
                    : 'Enter new part name...'
                }
                onChange={(e) => {
                  setSaveName(e.target.value);
                  if (saveNameError) setSaveNameError(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleConfirmSave();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setSaveDialogOpen(false);
                  }
                }}
                data-testid="catalog-ds-save-name-input"
              />

              {saveNameError && (
                <div className="vc-ds-et-err">
                  {lang === 'fa'
                    ? 'وارد کردن نام قطعه جدید الزامی است.'
                    : 'A name is required for the new part.'}
                </div>
              )}

              <div className="vc-ds-save-card-actions">
                <button
                  type="button"
                  className="vc-btn vc-btn-surface"
                  style={{ height: 32, paddingInline: 14 }}
                  onClick={() => setSaveDialogOpen(false)}
                  data-testid="catalog-ds-save-cancel-btn"
                >
                  {lang === 'fa' ? 'انصراف' : 'Cancel'}
                </button>
                <button
                  type="button"
                  className="vc-btn vc-btn-primary"
                  style={{ height: 32, paddingInline: 16 }}
                  disabled={saveName.trim().length === 0 || !canSave}
                  onClick={handleConfirmSave}
                  data-testid="catalog-ds-save-confirm-btn"
                >
                  <Save size={13} />
                  <span>{lang === 'fa' ? 'ذخیره در کتابخانه' : 'Save to Library'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
