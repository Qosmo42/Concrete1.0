import { useState } from 'react';
import {
  formatHexColor,
  getDefaultThemeSeeds,
  parseHexColor,
} from '../../shared/color.js';
import type {
  ContrastAuditReport,
  ThemeConfig,
  ThemeSeeds,
} from '../../shared/types.js';
import type { I18nStrings } from '../i18n.js';

export interface PaletteTabProps {
  t: I18nStrings;
  theme: ThemeConfig;
  audit: ContrastAuditReport;
  dominantColors: string[];
  hasWallpaperImage: boolean;
  onUpdateSeeds: (patch: Partial<ThemeSeeds>) => void;
  onExtractPalette: () => void;
  onAutoFixContrast: () => void;
  onResetModeDefaults: () => void;
}

const CORE_KEYS: Array<keyof ThemeSeeds> = [
  'background',
  'foreground',
  'primary',
  'primaryForeground',
  'codeForeground',
];

const GLASS_KEYS: Array<keyof ThemeSeeds> = [
  'card',
  'sidebar',
  'border',
  'cardBorder',
  'homeGlow',
];

const STRONG_AND_STATUS_KEYS: Array<keyof ThemeSeeds> = [
  'link',
  'success',
  'warning',
  'error',
  'cardStrong',
  'sidebarStrong',
  'borderStrong',
  'cardBorderStrong',
];

function toOpaquePickerHex(hex: string | undefined, fallback: string): string {
  const parsed = parseHexColor(hex || '');
  if (!parsed) return fallback;
  return formatHexColor({ r: parsed.r, g: parsed.g, b: parsed.b, a: 1 }, false);
}

function getAlphaPercent(hex: string | undefined): number {
  const parsed = parseHexColor(hex || '');
  if (!parsed) return 100;
  return Math.round(parsed.a * 100);
}

function setAlphaOnHex(hex: string | undefined, fallback: string, alphaPercent: number): string {
  const parsed = parseHexColor(hex || '') || parseHexColor(fallback) || { r: 24, g: 32, b: 40, a: 1 };
  const clampedA = Math.max(0, Math.min(1, alphaPercent / 100));
  return formatHexColor(
    { r: parsed.r, g: parsed.g, b: parsed.b, a: clampedA },
    clampedA < 0.995,
  );
}

function updateRgbPreserveAlpha(
  existingHex: string | undefined,
  newRgbHex: string,
): string {
  const oldParsed = parseHexColor(existingHex || '');
  const newParsed = parseHexColor(newRgbHex);
  if (!newParsed) return newRgbHex;
  const a = oldParsed ? oldParsed.a : 1;
  return formatHexColor(
    { r: newParsed.r, g: newParsed.g, b: newParsed.b, a },
    a < 0.995,
  );
}

export function PaletteTab({
  t,
  theme,
  audit,
  dominantColors,
  hasWallpaperImage,
  onUpdateSeeds,
  onExtractPalette,
  onAutoFixContrast,
  onResetModeDefaults,
}: PaletteTabProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const defaults = getDefaultThemeSeeds(theme.mode);
  const passCount = audit.items.filter((i) => i.pass).length;
  const totalCount = audit.items.length;

  const renderColorControl = (key: keyof ThemeSeeds, withAlpha: boolean) => {
    const fallback = defaults[key] || '#38bdf8';
    const currentValue = theme.seeds[key] ?? fallback;
    const pickerValue = toOpaquePickerHex(currentValue, '#38bdf8');
    const alphaPct = getAlphaPercent(currentValue);

    return (
      <div key={key} className="color-field">
        <div className="color-field-top">
          <span className="color-field-label" title={key}>
            {t.seedLabels[key] || key}
          </span>
        </div>
        <div className="color-input-pair">
          <input
            type="color"
            className="color-swatch-input"
            aria-label={t.seedLabels[key] || key}
            value={pickerValue}
            onChange={(e) => {
              const next = withAlpha
                ? updateRgbPreserveAlpha(currentValue, e.target.value)
                : e.target.value;
              onUpdateSeeds({ [key]: next });
            }}
          />
          <input
            type="text"
            className="hex-input"
            value={currentValue}
            onChange={(e) => onUpdateSeeds({ [key]: e.target.value.trim() })}
            spellCheck={false}
          />
        </div>
        {withAlpha && (
          <div className="alpha-row">
            <span>{t.alphaLabel}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={alphaPct}
              onChange={(e) =>
                onUpdateSeeds({
                  [key]: setAlphaOnHex(currentValue, fallback, Number(e.target.value)),
                })
              }
            />
            <span className="tabular">{alphaPct}%</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="section-block">
      {/* Smart Wallpaper Palette Extraction Card */}
      <div className="hero-extract-card">
        <div className="section-head">
          <span className="section-title">{t.extractPaletteTitle}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onResetModeDefaults}
          >
            {t.resetToModeDefaults}
          </button>
        </div>
        <p className="section-desc">{t.extractPaletteDesc}</p>

        {dominantColors.length > 0 && (
          <div className="swatch-strip">
            <span className="section-desc">{t.dominantColorsLabel}:</span>
            {dominantColors.map((hex) => (
              <span
                key={hex}
                className="dominant-swatch"
                style={{ backgroundColor: hex }}
                title={hex}
              />
            ))}
          </div>
        )}

        <button
          type="button"
          className="btn btn-primary"
          onClick={onExtractPalette}
        >
          ✦ {t.extractPaletteBtn}
        </button>

        {!hasWallpaperImage && (
          <span className="section-desc">{t.extractPaletteNoImage}</span>
        )}
      </div>

      {/* Live WCAG AA Contrast Audit Panel */}
      <div className="wcag-panel">
        <div className="wcag-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="section-title">{t.wcagTitle}</span>
            <span className={`pill tabular ${audit.passed ? 'success' : 'danger'}`}>
              {t.wcagPassCount(passCount, totalCount)}
            </span>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${audit.passed ? '' : 'btn-primary'}`}
            onClick={onAutoFixContrast}
          >
            {t.autoFixContrastBtn}
          </button>
        </div>

        <div className="wcag-list">
          {audit.items.map((item) => (
            <div key={item.id} className="wcag-row">
              <div className="wcag-left">
                <span
                  className="wcag-sample-chip"
                  style={{
                    backgroundColor: item.bg,
                    color: item.fg,
                  }}
                >
                  Aa
                </span>
                <span className="wcag-label" title={item.label}>
                  {item.label}
                </span>
              </div>
              <div className="wcag-right">
                <span className="wcag-ratio tabular">
                  {item.ratio.toFixed(2)}:1
                </span>
                <span className="section-desc tabular">
                  (≥{item.threshold.toFixed(1)})
                </span>
                <span className={`pill ${item.pass ? 'success' : 'danger'}`}>
                  {item.pass ? t.wcagPassBadge : t.wcagFailBadge}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Core Opaque Seeds */}
      <div className="section-block">
        <span className="section-title">{t.coreSeedsTitle}</span>
        <div className="color-grid">
          {CORE_KEYS.map((key) => renderColorControl(key, false))}
        </div>
      </div>

      {/* Glass Surfaces & Glow */}
      <div className="section-block">
        <span className="section-title">{t.glassSeedsTitle}</span>
        <div className="color-grid">
          {GLASS_KEYS.map((key) => renderColorControl(key, true))}
        </div>
      </div>

      {/* Collapsible Strong Contrast & Status Seeds */}
      <div className="section-block">
        <button
          type="button"
          className="collapsible-toggle"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((v) => !v)}
        >
          <span>{t.strongStatusTitle}</span>
          <span>{showAdvanced ? '▾' : '▸'}</span>
        </button>

        {showAdvanced && (
          <div className="color-grid">
            {STRONG_AND_STATUS_KEYS.map((key) =>
              renderColorControl(
                key,
                key === 'cardStrong' ||
                  key === 'sidebarStrong' ||
                  key === 'borderStrong' ||
                  key === 'cardBorderStrong',
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}
