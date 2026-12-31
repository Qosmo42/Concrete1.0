/**
 * CircuitLoft — Full-Page Datasheet Building Blocks
 *
 * Shared by the placed-component datasheet page (`ComponentDatasheetModal`) and the
 * pre-placement catalog datasheet page (`CatalogDatasheetPage`). Lives in the lazy
 * `datasheet-modal` chunk only (0 bytes on initial Workbench load).
 *
 *  - DatasheetParamTable: real datasheet-style "Electrical Characteristics" table where every
 *    value is edited inline (SI prefixes 4.7k / 100n / 10m, range validation, factory column,
 *    per-row restore, blank-datasheet placeholders).
 *  - DatasheetHeroPanel: large 2D package / interactive 3D GLB preview + IEEE schematic symbol.
 *  - DatasheetRatingsStrip, DatasheetPinTable, DatasheetSpecsTable.
 */

import React, { useEffect, useState } from 'react';
import { Box, Cpu, Pin, RotateCcw, ShieldAlert, Zap } from 'lucide-react';
import type { CatalogDevice } from '../../core/catalog';
import { formatEngineeringValue, parseEngineeringValue } from '../../core/colorCodes';
import type {
  ComponentParameters15,
  LedColorId,
  NumericParam15Key,
  Param15FieldSpec,
  Param15GroupId,
} from '../../core/contracts';
import type { StudioLang, StudioTheme } from '../../core/types';
import type { StudioTranslations } from '../../i18n/translations';
import { Model3DPreviewCanvas } from '../Model3DPreviewCanvas';
import { PhysicalPreview } from '../PhysicalPreviews';
import { SchematicSymbol } from '../SchematicSymbols';

const SI_UNITS = new Set(['Ω', 'F', 'H', 'Hz', 'V', 'A', 'W', 's']);

export function formatDatasheetNumber(val: number | undefined): string {
  if (val === undefined || !Number.isFinite(val)) return '—';
  if (val === 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 1e5 || abs < 1e-3) {
    return val.toExponential(2).replace(/\.?0+e/, 'e');
  }
  return Number(val.toPrecision(5)).toString();
}

function readNumber(params: ComponentParameters15, key: string): number | undefined {
  const v = (params as unknown as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

/** Parse a user-typed datasheet value: plain numbers, exponent notation, SI prefixes, Persian digits. */
export function parseDatasheetInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const plain = Number(trimmed);
  if (Number.isFinite(plain)) return plain;
  const eng = parseEngineeringValue(trimmed);
  return eng !== null && Number.isFinite(eng) ? eng : null;
}

function prettyEngineering(val: number | undefined, unit: string): string | null {
  if (val === undefined || !Number.isFinite(val) || !SI_UNITS.has(unit)) return null;
  return formatEngineeringValue(val, unit);
}

function formatRange(field: Param15FieldSpec): string {
  const hasMin = typeof field.min === 'number';
  const hasMax = typeof field.max === 'number';
  if (!hasMin && !hasMax) return '—';
  const minStr = hasMin ? formatDatasheetNumber(field.min) : '−∞';
  const maxStr = hasMax ? formatDatasheetNumber(field.max) : '∞';
  return `${minStr} … ${maxStr}`;
}

// ==================== ELECTRICAL CHARACTERISTICS TABLE (INLINE EDITABLE) ====================

export interface DatasheetParamTableProps {
  lang: StudioLang;
  t: StudioTranslations;
  fields: readonly Param15FieldSpec[];
  values: ComponentParameters15;
  factory: ComponentParameters15;
  isBlank: boolean;
  enteredKeys?: readonly NumericParam15Key[];
  onCommit: (key: NumericParam15Key, value: number) => void;
  onClear?: (key: NumericParam15Key) => void;
  onResetField?: (key: NumericParam15Key) => void;
  /** Changing this value discards any in-progress drafts (e.g. switching component / full reset) */
  resetSignal?: string | number;
}

export const DatasheetParamTable: React.FC<DatasheetParamTableProps> = ({
  lang,
  t,
  fields,
  values,
  factory,
  isBlank,
  enteredKeys,
  onCommit,
  onClear,
  onResetField,
  resetSignal,
}) => {
  const [drafts, setDrafts] = useState<Partial<Record<NumericParam15Key, string>>>({});
  const [invalid, setInvalid] = useState<Partial<Record<NumericParam15Key, boolean>>>({});

  useEffect(() => {
    setDrafts({});
    setInvalid({});
  }, [resetSignal]);

  const clearDraft = (key: NumericParam15Key) => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const commit = (field: Param15FieldSpec, raw: string) => {
    const key = field.key;
    const trimmed = raw.trim();
    if (trimmed === '') {
      if (isBlank && onClear) onClear(key);
      setInvalid((p) => ({ ...p, [key]: false }));
      clearDraft(key);
      return;
    }
    const parsed = parseDatasheetInput(trimmed);
    const outOfRange =
      parsed === null ||
      (typeof field.min === 'number' && parsed < field.min) ||
      (typeof field.max === 'number' && parsed > field.max);
    if (outOfRange) {
      setInvalid((p) => ({ ...p, [key]: true }));
      return;
    }
    setInvalid((p) => ({ ...p, [key]: false }));
    onCommit(key, parsed as number);
    clearDraft(key);
  };

  return (
    <div className="vc-ds-et-wrap">
      <table className="vc-ds-et-table" data-testid="ds-elec-table">
        <thead>
          <tr>
            <th>{t.dsColParam}</th>
            <th>{t.dsColSymbol}</th>
            <th>{t.dsColValue}</th>
            <th>{t.dsColFactory}</th>
            <th>{t.dsColRange}</th>
            <th aria-label={t.dsResetField} />
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => {
            const key = field.key;
            const current = readNumber(values, key);
            const factoryVal = readNumber(factory, key);
            const entered = isBlank ? Boolean(enteredKeys?.includes(key)) : true;
            const modified = isBlank
              ? entered
              : current !== undefined &&
                factoryVal !== undefined &&
                Math.abs(current - factoryVal) > Math.max(1e-15, Math.abs(factoryVal) * 1e-6);
            const draft = drafts[key];
            const display =
              draft !== undefined ? draft : isBlank && !entered ? '' : formatDatasheetNumber(current);
            const pretty = isBlank && !entered ? null : prettyEngineering(current, field.unit);
            const isInvalid = Boolean(invalid[key]);
            return (
              <tr
                key={key}
                className={`${modified ? 'modified' : ''} ${isInvalid ? 'invalid' : ''}`.trim()}
                data-testid={`ds-et-row-${key}`}
              >
                <td className="vc-ds-et-name">{lang === 'fa' ? field.labelFa : field.labelEn}</td>
                <td className="vc-ds-et-sym eng-ltr">{field.symbol}</td>
                <td className="vc-ds-et-value">
                  <div className="vc-ds-et-input-wrap" dir="ltr">
                    <input
                      type="text"
                      dir="ltr"
                      inputMode="decimal"
                      className={`vc-ds-et-input eng-ltr ${isInvalid ? 'invalid' : ''} ${
                        isBlank && !entered ? 'blank-empty' : ''
                      }`}
                      value={display}
                      placeholder={isBlank ? t.dsBlankPlaceholder : undefined}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDrafts((prev) => ({ ...prev, [key]: v }));
                        if (isInvalid) setInvalid((p) => ({ ...p, [key]: false }));
                        // Live-commit valid in-range values immediately (while preserving draft text until blur)
                        // so dirty-state & Save button react instantly without requiring blur first.
                        const trimmed = v.trim();
                        if (trimmed === '') {
                          if (isBlank && onClear) onClear(key);
                          return;
                        }
                        const parsed = parseDatasheetInput(trimmed);
                        const inRange =
                          parsed !== null &&
                          !(typeof field.min === 'number' && parsed < field.min) &&
                          !(typeof field.max === 'number' && parsed > field.max);
                        if (inRange) {
                          onCommit(key, parsed as number);
                        }
                      }}
                      onBlur={(e) => {
                        if (drafts[key] !== undefined) commit(field, e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          commit(field, e.currentTarget.value);
                          e.currentTarget.blur();
                        } else if (e.key === 'Escape') {
                          e.stopPropagation();
                          clearDraft(key);
                          setInvalid((p) => ({ ...p, [key]: false }));
                          e.currentTarget.blur();
                        }
                      }}
                      aria-label={lang === 'fa' ? field.labelFa : field.labelEn}
                      data-testid={`param15-input-${key}`}
                    />
                    {field.unit && <span className="vc-ds-et-unit">{field.unit}</span>}
                  </div>
                  {isInvalid ? (
                    <div className="vc-ds-et-err">
                      {t.dsOutOfRange} (<span className="eng-ltr-inline">{formatRange(field)}</span>)
                    </div>
                  ) : pretty ? (
                    <div className="vc-ds-et-pretty eng-ltr">≈ {pretty}</div>
                  ) : null}
                </td>
                <td className="vc-ds-et-factory eng-ltr">
                  {isBlank ? '—' : `${formatDatasheetNumber(factoryVal)}${field.unit ? ` ${field.unit}` : ''}`}
                </td>
                <td className="vc-ds-et-range eng-ltr">{formatRange(field)}</td>
                <td className="vc-ds-et-act">
                  {modified && (onResetField || (isBlank && onClear)) && (
                    <button
                      type="button"
                      className="vc-ds-et-reset"
                      title={t.dsResetField}
                      aria-label={t.dsResetField}
                      onClick={() => {
                        clearDraft(key);
                        setInvalid((p) => ({ ...p, [key]: false }));
                        if (isBlank && onClear) onClear(key);
                        else onResetField?.(key);
                      }}
                      data-testid={`ds-reset-field-${key}`}
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="vc-ds-et-hint">{t.dsInputHint}</div>
    </div>
  );
};

// ==================== HERO: LARGE 2D PACKAGE / 3D GLB + IEEE SCHEMATIC ====================

export interface DatasheetHeroPanelProps {
  device: CatalogDevice;
  theme: StudioTheme;
  t: StudioTranslations;
  valueLabel?: string;
  overrideOhms?: number;
  overrideBandCount?: 4 | 5;
  ledColor?: LedColorId;
  meta?: React.ReactNode;
}

export const DatasheetHeroPanel: React.FC<DatasheetHeroPanelProps> = ({
  device,
  theme,
  t,
  valueLabel,
  overrideOhms,
  overrideBandCount,
  ledColor,
  meta,
}) => {
  const has3d = Boolean(device.glbPath);
  const [mode, setMode] = useState<'2d' | '3d'>(has3d ? '3d' : '2d');

  useEffect(() => {
    setMode(device.glbPath ? '3d' : '2d');
  }, [device.id, device.glbPath]);

  return (
    <>
      <section className="vc-ds-card vc-ds-hero-card" data-testid="ds-hero-panel">
        <div className="vc-ds-card-head">
          <span className="vc-ds-card-title">
            <Box size={13} style={{ color: 'var(--accent)' }} />
            <span>{t.dsPackageViewTitle}</span>
          </span>
          <div className="vc-seg" dir="ltr">
            <button
              type="button"
              className={`vc-seg-btn ${mode === '2d' ? 'active' : ''}`}
              onClick={() => setMode('2d')}
              data-testid="ds-hero-2d-btn"
            >
              2D
            </button>
            <button
              type="button"
              className={`vc-seg-btn ${mode === '3d' ? 'active' : ''}`}
              onClick={() => has3d && setMode('3d')}
              disabled={!has3d}
              data-testid="ds-hero-3d-btn"
            >
              3D
            </button>
          </div>
        </div>
        <div className={`vc-ds-hero-stage ${mode === '3d' ? 'is-3d' : ''}`}>
          {mode === '3d' && has3d ? (
            <Model3DPreviewCanvas catalogId={device.id} partNumber={device.partNumber} theme={theme} />
          ) : (
            <PhysicalPreview device={device} overrideOhms={overrideOhms} overrideBandCount={overrideBandCount} />
          )}
        </div>
        {meta}
      </section>

      <section className="vc-ds-card" data-testid="ds-schematic-card">
        <div className="vc-ds-card-head">
          <span className="vc-ds-card-title">
            <Cpu size={13} style={{ color: 'var(--accent)' }} />
            <span>{t.dsSchematicTitle}</span>
          </span>
        </div>
        <div className="vc-ds-schem-stage">
          <SchematicSymbol
            symbolId={device.schematicSymbolId}
            valueLabel={valueLabel ?? device.defaultValue}
            partLabel={device.partNumber}
            ledColor={ledColor ?? device.defaultParams15.ledColor}
          />
        </div>
      </section>
    </>
  );
};

const RATING_FIELD_SPECS: readonly Param15FieldSpec[] = [
  { key: 'maxVoltageV', group: 'electrical', labelEn: 'Max Rated Voltage', labelFa: 'حداکثر ولتاژ مجاز', symbol: 'V_max', unit: 'V', min: 0.1 },
  { key: 'maxCurrentA', group: 'electrical', labelEn: 'Max Rated Current', labelFa: 'حداکثر جریان مجاز', symbol: 'I_max', unit: 'A', min: 0.0001 },
  { key: 'ratedPowerW', group: 'thermal', labelEn: 'Max Rated Power', labelFa: 'حداکثر توان مجاز', symbol: 'P_max', unit: 'W', min: 0.001 },
  { key: 'maxTempC', group: 'thermal', labelEn: 'Max Operating Temp', labelFa: 'حداکثر دمای مجاز', symbol: 'T_max', unit: '°C', min: 40, max: 400 },
  { key: 'fuseCurrentA', group: 'electrical', labelEn: 'Fusing Cutoff Current', labelFa: 'جریان قطع فیوزی', symbol: 'I_fuse', unit: 'A', min: 0.001 },
  { key: 'zenerVoltageV', group: 'electrical', labelEn: 'Breakdown Voltage (V_Z)', labelFa: 'ولتاژ شکست (V_Z)', symbol: 'V_Z', unit: 'V', min: 0.5, max: 500 },
];

/**
 * Guarantees that every Absolute Maximum Rating value present on the component
 * (`V_max`, `I_max`, `P_max`, `T_max`, plus `I_fuse` / `V_Z` when applicable) is included
 * directly inside the editable parameter table (replacing the removed standalone ratings card).
 */
export function ensureRatingsInDatasheetFields(
  baseFields: readonly Param15FieldSpec[],
  factory: ComponentParameters15,
  groupFilter: 'all' | Param15GroupId = 'all'
): Param15FieldSpec[] {
  const existingKeys = new Set<string>(baseFields.map((f) => f.key));
  const merged = [...baseFields];
  for (const spec of RATING_FIELD_SPECS) {
    if (existingKeys.has(spec.key)) continue;
    if (groupFilter !== 'all' && spec.group !== groupFilter) continue;
    const v = readNumber(factory, spec.key);
    if (v !== undefined && v > 0) {
      merged.push(spec);
      existingKeys.add(spec.key);
    }
  }
  return merged;
}

// ==================== ABSOLUTE MAXIMUM RATINGS ====================

const RATING_KEYS: ReadonlyArray<{ key: string; sym: string; unit: string; fa: string; en: string }> = [
  { key: 'maxVoltageV', sym: 'V_max', unit: 'V', fa: 'حداکثر ولتاژ', en: 'Max Voltage' },
  { key: 'maxCurrentA', sym: 'I_max', unit: 'A', fa: 'حداکثر جریان', en: 'Max Current' },
  { key: 'ratedPowerW', sym: 'P_max', unit: 'W', fa: 'حداکثر توان', en: 'Max Power' },
  { key: 'maxTempC', sym: 'T_max', unit: '°C', fa: 'حداکثر دما', en: 'Max Temperature' },
  { key: 'fuseCurrentA', sym: 'I_fuse', unit: 'A', fa: 'جریان قطع فیوزی', en: 'Fusing Current' },
  { key: 'zenerVoltageV', sym: 'V_Z', unit: 'V', fa: 'ولتاژ شکست', en: 'Breakdown Voltage' },
];

export interface DatasheetRatingsStripProps {
  lang: StudioLang;
  t: StudioTranslations;
  values: ComponentParameters15;
  isBlank?: boolean;
  enteredKeys?: readonly NumericParam15Key[];
}

export const DatasheetRatingsStrip: React.FC<DatasheetRatingsStripProps> = ({
  lang,
  t,
  values,
  isBlank,
  enteredKeys,
}) => {
  const items = RATING_KEYS.map((r) => {
    const v = readNumber(values, r.key);
    const known = !isBlank || Boolean(enteredKeys?.includes(r.key as NumericParam15Key));
    return { ...r, v, known };
  }).filter((r) => r.v !== undefined && r.v > 0);
  if (items.length === 0) return null;
  return (
    <section className="vc-ds-card" data-testid="ds-ratings-card">
      <div className="vc-ds-card-head">
        <span className="vc-ds-card-title">
          <ShieldAlert size={13} style={{ color: 'var(--danger)' }} />
          <span>{t.dsRatingsTitle}</span>
        </span>
      </div>
      <div className="vc-ds-ratings-grid">
        {items.map((r) => (
          <div key={r.key} className="vc-ds-rating-cell">
            <span className="vc-ds-rating-lbl">{lang === 'fa' ? r.fa : r.en}</span>
            <span className="vc-ds-rating-val eng-ltr">
              {r.known
                ? SI_UNITS.has(r.unit)
                  ? formatEngineeringValue(r.v as number, r.unit)
                  : `${formatDatasheetNumber(r.v)} ${r.unit}`
                : '—'}
            </span>
            <span className="vc-ds-rating-sym eng-ltr">{r.sym}</span>
          </div>
        ))}
      </div>
    </section>
  );
};

// ==================== PIN CONFIGURATION ====================

export const DatasheetPinTable: React.FC<{ device: CatalogDevice; t: StudioTranslations }> = ({ device, t }) => {
  if (device.pins.length === 0) return null;
  return (
    <section className="vc-ds-card" data-testid="ds-pin-config-card">
      <div className="vc-ds-card-head">
        <span className="vc-ds-card-title">
          <Pin size={13} style={{ color: 'var(--accent)' }} />
          <span>{t.dsPinConfigTitle}</span>
        </span>
        <span className="vc-badge eng-ltr" style={{ fontSize: 10 }}>
          {device.pins.length} PINS
        </span>
      </div>
      <div className="vc-ds-et-wrap">
        <table className="vc-ds-et-table compact">
          <thead>
            <tr>
              <th>#</th>
              <th>{t.dsColPinId}</th>
              <th>{t.dsColFunction}</th>
              <th>{t.dsColDirection}</th>
            </tr>
          </thead>
          <tbody>
            {device.pins.map((p, idx) => (
              <tr key={p.id}>
                <td className="eng-ltr">{idx + 1}</td>
                <td>
                  <span className="vc-ds-pin-id eng-ltr">{p.shortLabel || p.id}</span>
                  {p.polarity && p.polarity !== 'neutral' && (
                    <span className={`vc-ds-pol-dot ${p.polarity}`}>{p.polarity === 'positive' ? '+' : '−'}</span>
                  )}
                </td>
                <td className="eng-ltr" style={{ textAlign: 'start' }}>
                  {p.name}
                </td>
                <td className="eng-ltr vc-ds-et-range">{p.direction}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

// ==================== KEY ENGINEERING SPECS ====================

export const DatasheetSpecsTable: React.FC<{ device: CatalogDevice; t: StudioTranslations }> = ({ device, t }) => {
  const entries = device.specs ? Object.entries(device.specs) : [];
  if (entries.length === 0) return null;
  return (
    <section className="vc-ds-card" data-testid="ds-specs-card">
      <div className="vc-ds-card-head">
        <span className="vc-ds-card-title">
          <Zap size={13} style={{ color: 'var(--amber)' }} />
          <span>{t.dsSpecsTitle}</span>
        </span>
      </div>
      <div className="vc-ds-specs-grid">
        {entries.map(([k, v]) => (
          <div key={k} className="vc-ds-spec-row">
            <span className="vc-ds-spec-k">{k}</span>
            <span className="vc-ds-spec-v eng-ltr">{v}</span>
          </div>
        ))}
      </div>
    </section>
  );
};
