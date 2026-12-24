import { EFFECT_CATALOG } from '../../shared/effects.js';
import type {
  EffectConfig,
  EffectId,
  EffectIntensity,
  EffectSpeed,
  SurfaceKey,
} from '../../shared/types.js';
import type { I18nStrings, Locale } from '../i18n.js';

export interface EffectTabProps {
  t: I18nStrings;
  locale: Locale;
  activeSurface: SurfaceKey;
  onSelectSurface: (surface: SurfaceKey) => void;
  effect: EffectConfig;
  onChangeEffect: (effect: EffectConfig) => void;
  reducedMotionPreview: boolean;
  onToggleReducedMotion: (val: boolean) => void;
}

const SURFACE_KEYS: SurfaceKey[] = ['home', 'chat', 'chatColumn'];

function EffectIcon({ id }: { id: EffectId }) {
  switch (id) {
    case 'none':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <line x1="5.6" y1="5.6" x2="18.4" y2="18.4" />
        </svg>
      );
    case 'fireflies':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="8" cy="9" r="3" opacity="0.95" />
          <circle cx="16.5" cy="7" r="2" opacity="0.7" />
          <circle cx="14.5" cy="16" r="2.6" opacity="0.85" />
          <circle cx="6.5" cy="17" r="1.5" opacity="0.55" />
        </svg>
      );
    case 'summer-breeze':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
          <path d="M3 9h12a3 3 0 1 0-3-3" />
          <path d="M3 14h15a2.5 2.5 0 1 1-2.5 2.5" />
          <path d="M5 19h8" />
        </svg>
      );
    case 'snowfall':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <line x1="12" y1="3" x2="12" y2="21" />
          <line x1="4.2" y1="7.5" x2="19.8" y2="16.5" />
          <line x1="19.8" y1="7.5" x2="4.2" y2="16.5" />
        </svg>
      );
    case 'starlight':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2L12 2z" />
        </svg>
      );
    case 'sakura':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 3c2.5 2.2 3.2 5.4 1.2 8.2C10.5 8.5 9.5 5.2 12 3z" opacity="0.95" />
          <path d="M20 11c-2.2 2.5-5.4 3.2-8.2 1.2 2.7-2.7 6-3.7 8.2-1.2z" opacity="0.82" />
          <path d="M12 21c-2.5-2.2-3.2-5.4-1.2-8.2 2.7 2.7 3.7 6 1.2 8.2z" opacity="0.88" />
          <path d="M4 11c2.2-2.5 5.4-3.2 8.2-1.2-2.7 2.7-6 3.7-8.2 1.2z" opacity="0.78" />
        </svg>
      );
  }
}

export function EffectTab({
  t,
  locale,
  activeSurface,
  onSelectSurface,
  effect,
  onChangeEffect,
  reducedMotionPreview,
  onToggleReducedMotion,
}: EffectTabProps) {
  const isNone = effect.id === 'none';

  const surfaceLabel = (key: SurfaceKey): string => {
    if (key === 'home') return t.surfaceHome;
    if (key === 'chat') return t.surfaceChat;
    return t.surfaceChatColumn;
  };

  const intensities: Array<{ id: EffectIntensity; label: string }> = [
    { id: 'low', label: t.intensityLow },
    { id: 'medium', label: t.intensityMedium },
    { id: 'high', label: t.intensityHigh },
  ];

  const speeds: Array<{ id: EffectSpeed; label: string }> = [
    { id: 'slow', label: t.speedSlow },
    { id: 'normal', label: t.speedNormal },
    { id: 'fast', label: t.speedFast },
  ];

  return (
    <div className="section-block">
      <div className="section-head">
        <span className="section-desc">{t.effectSurfaceHint}</span>
        <div className="segmented" role="tablist" aria-label="Effect surface">
          {SURFACE_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeSurface === key}
              className={`segmented-btn ${activeSurface === key ? 'active' : ''}`}
              onClick={() => onSelectSurface(key)}
            >
              {surfaceLabel(key)}
            </button>
          ))}
        </div>
      </div>

      {/* 6 Effect Cards */}
      <div className="effect-grid" role="radiogroup" aria-label={t.tabEffects}>
        {EFFECT_CATALOG.map((meta) => {
          const selected = effect.id === meta.id;
          const name = locale === 'zh' ? meta.nameZh : meta.nameEn;
          const desc = locale === 'zh' ? meta.descriptionZh : meta.descriptionEn;
          const modesBadge =
            meta.recommendedModes.length === 2
              ? `${t.modeDark}/${t.modeLight}`
              : meta.recommendedModes[0] === 'dark'
                ? t.modeDark
                : t.modeLight;

          return (
            <button
              key={meta.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`effect-card ${selected ? 'active' : ''}`}
              onClick={() =>
                onChangeEffect({
                  ...effect,
                  id: meta.id,
                })
              }
            >
              <div className="effect-card-top">
                <span className="effect-icon">
                  <EffectIcon id={meta.id} />
                </span>
                {meta.id !== 'none' && (
                  <span className="pill" style={{ fontSize: 10 }}>
                    {modesBadge}
                  </span>
                )}
              </div>
              <div className="effect-name">{name}</div>
              <div className="effect-desc">{desc}</div>
            </button>
          );
        })}
      </div>

      {/* Intensity & Speed */}
      <div
        className="section-block"
        style={{
          opacity: isNone ? 0.45 : 1,
          pointerEvents: isNone ? 'none' : 'auto',
        }}
      >
        <div className="section-head">
          <span className="section-title">{t.intensityLabel}</span>
          <div className="segmented" role="group" aria-label={t.intensityLabel}>
            {intensities.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`segmented-btn ${effect.intensity === item.id ? 'active' : ''}`}
                onClick={() => onChangeEffect({ ...effect, intensity: item.id })}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="section-head">
          <span className="section-title">{t.speedLabel}</span>
          <div className="segmented" role="group" aria-label={t.speedLabel}>
            {speeds.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`segmented-btn ${effect.speed === item.id ? 'active' : ''}`}
                onClick={() => onChangeEffect({ ...effect, speed: item.id })}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Accent Tint */}
        <div className="color-field">
          <div className="color-field-top">
            <span className="color-field-label">{t.accentTintLabel}</span>
            {effect.accentColor && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  onChangeEffect({
                    ...effect,
                    accentColor: undefined,
                  })
                }
              >
                {t.accentTintDefault}
              </button>
            )}
          </div>
          <div className="color-input-pair">
            <input
              type="color"
              className="color-swatch-input"
              value={effect.accentColor || '#ffd97d'}
              onChange={(e) =>
                onChangeEffect({
                  ...effect,
                  accentColor: e.target.value,
                })
              }
            />
            <input
              type="text"
              className="hex-input"
              placeholder="#ffd97d"
              value={effect.accentColor || ''}
              onChange={(e) => {
                const v = e.target.value.trim();
                onChangeEffect({
                  ...effect,
                  accentColor: v === '' ? undefined : v,
                });
              }}
            />
          </div>
        </div>
      </div>

      {/* Reduced motion preview toggle */}
      <div className="budget-box">
        <label className="toggle-label" style={{ color: 'var(--studio-text)', fontWeight: 550 }}>
          <input
            type="checkbox"
            checked={reducedMotionPreview}
            onChange={(e) => onToggleReducedMotion(e.target.checked)}
          />
          <span>{t.reducedMotionToggle}</span>
        </label>
        <p className="section-desc">{t.reducedMotionHint}</p>
      </div>
    </div>
  );
}
