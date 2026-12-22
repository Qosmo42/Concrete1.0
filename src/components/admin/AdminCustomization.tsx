import { useEffect, useState } from 'react';
import { Palette, RotateCcw, Save } from 'lucide-react';
import { THEME_PRESETS } from '../../shared/defaults';
import {
  ContestSettings,
  FontPairing,
  Language,
  ThemeColors,
  ThemePreset,
} from '../../shared/types';

interface AdminCustomizationProps {
  settings: ContestSettings;
  lang: Language;
  saving: boolean;
  onSave: (partial: Partial<ContestSettings>) => Promise<void>;
}

const COLOR_FIELDS: Array<{ key: keyof ThemeColors; labelEn: string; labelUk: string }> = [
  { key: 'background', labelEn: 'Page Background', labelUk: 'Фон сайту' },
  { key: 'surface', labelEn: 'Card Surface', labelUk: 'Колір карток' },
  { key: 'surfaceAlt', labelEn: 'Secondary Surface (Festive Red)', labelUk: 'Додатковий фон (червоний)' },
  { key: 'primary', labelEn: 'Primary Color (Red)', labelUk: 'Основний колір' },
  { key: 'secondary', labelEn: 'Secondary Color (Green)', labelUk: 'Другорядний колір (зелений)' },
  { key: 'accent', labelEn: 'Accent Color (Gold)', labelUk: 'Акцент (золото)' },
  { key: 'text', labelEn: 'Main Text Color', labelUk: 'Основний текст' },
  { key: 'mutedText', labelEn: 'Muted Text Color', labelUk: 'Другорядний текст' },
  { key: 'buttonBg', labelEn: 'Button Background', labelUk: 'Фон кнопок' },
  { key: 'buttonText', labelEn: 'Button Text', labelUk: 'Текст кнопок' },
];

export function AdminCustomization({
  settings,
  lang,
  saving,
  onSave,
}: AdminCustomizationProps) {
  const [draft, setDraft] = useState<ContestSettings>(() => structuredClone(settings));

  useEffect(() => {
    setDraft(structuredClone(settings));
  }, [settings]);

  const applyPreset = (preset: ThemePreset) => {
    setDraft((prev) => ({
      ...prev,
      themePreset: preset,
      colors: { ...THEME_PRESETS[preset] },
    }));
  };

  const updateColor = (key: keyof ThemeColors, value: string) => {
    setDraft((prev) => ({
      ...prev,
      colors: { ...prev.colors, [key]: value },
    }));
  };

  const toHexInput = (val: string, fallback: string) =>
    /^#[0-9a-fA-F]{6}$/.test(val) ? val : fallback;

  return (
    <div className="space-y-6">
      {/* BRAND & IDENTITY */}
      <section className="sv-surface rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <h2 className="font-display text-xl font-bold text-white">
            {lang === 'uk' ? 'Інформація про конкурс' : 'Contest Identity & Text'}
          </h2>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSave(draft)}
            className="sv-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving
              ? lang === 'uk'
                ? 'Збереження...'
                : 'Saving...'
              : lang === 'uk'
                ? 'Зберегти все'
                : 'Save All Settings'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">Contest Name</label>
            <input
              type="text"
              value={draft.contestName}
              onChange={(e) => setDraft({ ...draft, contestName: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">Contest Year</label>
            <input
              type="text"
              value={draft.contestYear}
              onChange={(e) => setDraft({ ...draft, contestYear: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1 md:col-span-2">
            <label className="text-xs text-[var(--sv-muted)]">Main Website Title</label>
            <input
              type="text"
              value={draft.mainTitle}
              onChange={(e) => setDraft({ ...draft, mainTitle: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">Slogan (English)</label>
            <input
              type="text"
              value={draft.slogan}
              onChange={(e) => setDraft({ ...draft, slogan: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">Slogan (Ukrainian)</label>
            <input
              type="text"
              value={draft.sloganUk}
              onChange={(e) => setDraft({ ...draft, sloganUk: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">Host City (EN)</label>
            <input
              type="text"
              value={draft.hostCity}
              onChange={(e) => setDraft({ ...draft, hostCity: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">Host City (UK)</label>
            <input
              type="text"
              value={draft.hostCityUk}
              onChange={(e) => setDraft({ ...draft, hostCityUk: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">Host Country (EN)</label>
            <input
              type="text"
              value={draft.hostCountry}
              onChange={(e) => setDraft({ ...draft, hostCountry: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">Host Country (UK)</label>
            <input
              type="text"
              value={draft.hostCountryUk}
              onChange={(e) => setDraft({ ...draft, hostCountryUk: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">Header Edition Note</label>
            <input
              type="text"
              value={draft.headerNote}
              onChange={(e) => setDraft({ ...draft, headerNote: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">Font Pairing</label>
            <select
              value={draft.fontPairing}
              onChange={(e) =>
                setDraft({ ...draft, fontPairing: e.target.value as FontPairing })
              }
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            >
              <option value="cinzel-jakarta">Cinzel + Plus Jakarta Sans</option>
              <option value="playfair-dm">Playfair Display + DM Sans</option>
              <option value="outfit-manrope">Outfit + Manrope</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">
              Custom Logo URL (leave empty for STARVISION Turkish Heart)
            </label>
            <input
              type="url"
              value={draft.customLogoUrl}
              onChange={(e) => setDraft({ ...draft, customLogoUrl: e.target.value })}
              placeholder="https://..."
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--sv-muted)]">Hero Background Image URL</label>
            <input
              type="text"
              value={draft.backgroundImageUrl}
              onChange={(e) => setDraft({ ...draft, backgroundImageUrl: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1 md:col-span-2">
            <label className="text-xs text-[var(--sv-muted)]">Footer Text</label>
            <input
              type="text"
              value={draft.footerText}
              onChange={(e) => setDraft({ ...draft, footerText: e.target.value })}
              className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>
      </section>

      {/* THEME PRESETS & COLOR PICKERS */}
      <section className="sv-surface rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <Palette className="w-5 h-5 text-[var(--sv-accent)]" />
            <h2 className="font-display text-xl font-bold text-white">
              {lang === 'uk' ? 'Кольори інтерфейсу та теми' : 'Theme Presets & Live Color Pickers'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'christmas', label: lang === 'uk' ? 'Різдво' : 'Christmas' },
                { id: 'newyear', label: lang === 'uk' ? 'Новий рік' : 'New Year' },
                { id: 'classic', label: lang === 'uk' ? 'Класика' : 'Classic' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer border transition-colors ${
                  draft.themePreset === preset.id
                    ? 'bg-[var(--sv-accent)] text-[#091811] border-[var(--sv-accent)] font-semibold'
                    : 'sv-surface text-[var(--sv-muted)] hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {COLOR_FIELDS.map((field) => {
            const val = draft.colors[field.key];
            return (
              <div
                key={field.key}
                className="rounded-xl bg-black/25 border border-white/10 p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white truncate">
                    {lang === 'uk' ? field.labelUk : field.labelEn}
                  </div>
                  <input
                    type="text"
                    value={val}
                    onChange={(e) => updateColor(field.key, e.target.value)}
                    className="mt-1 w-28 bg-transparent text-xs font-tabular text-[var(--sv-muted)] border-b border-white/15 focus:border-[var(--sv-accent)] focus:outline-none"
                  />
                </div>
                <input
                  type="color"
                  value={toHexInput(val, '#0d261c')}
                  onChange={(e) => updateColor(field.key, e.target.value)}
                  className="w-11 h-10 rounded-lg border border-white/20 bg-transparent cursor-pointer shrink-0"
                  aria-label={field.labelEn}
                />
              </div>
            );
          })}
        </div>

        {/* Live Color Preview Bar */}
        <div
          className="rounded-xl p-5 border flex flex-wrap items-center justify-between gap-4"
          style={{
            background: `linear-gradient(135deg, ${draft.colors.surface}, ${draft.colors.surfaceAlt})`,
            borderColor: draft.colors.accent,
            color: draft.colors.text,
          }}
        >
          <div>
            <div className="text-xs font-semibold" style={{ color: draft.colors.accent }}>
              {lang === 'uk' ? 'Попередній перегляд палітри' : 'Live Palette Preview'}
            </div>
            <div className="font-display text-lg font-bold">{draft.contestName}</div>
            <div className="text-xs" style={{ color: draft.colors.mutedText }}>
              {lang === 'uk' ? draft.sloganUk : draft.slogan}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span
              className="rounded-lg px-4 py-2 text-xs font-semibold"
              style={{
                backgroundColor: draft.colors.buttonBg,
                color: draft.colors.buttonText,
              }}
            >
              {lang === 'uk' ? 'Приклад кнопки' : 'Sample Button'}
            </span>
            <button
              type="button"
              onClick={() => applyPreset('christmas')}
              className="inline-flex items-center gap-1.5 text-xs text-white/80 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {lang === 'uk' ? 'Скинути' : 'Reset'}
            </button>
          </div>
        </div>
      </section>

      {/* EFFECTS */}
      <section className="sv-surface rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-xl font-bold text-white">
          {lang === 'uk' ? 'Святкові ефекти' : 'Festive Visual Effects'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {(
            [
              { key: 'snowEnabled', labelEn: 'Falling Snow', labelUk: 'Снігопад' },
              { key: 'lightsEnabled', labelEn: 'Christmas Lights', labelUk: 'Гірлянди вогників' },
              { key: 'ornamentsEnabled', labelEn: 'Pine Trees & Ornaments', labelUk: 'Ялинки та декор' },
              { key: 'glowEnabled', labelEn: 'Ambient Glow', labelUk: 'Світлові ефекти' },
            ] as const
          ).map((eff) => (
            <label
              key={eff.key}
              className="rounded-xl border border-white/10 bg-black/25 p-4 flex items-center gap-3 cursor-pointer hover:border-[var(--sv-accent)]/40"
            >
              <input
                type="checkbox"
                checked={draft.effects[eff.key]}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    effects: { ...draft.effects, [eff.key]: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[#e2bd5d]"
              />
              <span className="text-sm text-white">
                {lang === 'uk' ? eff.labelUk : eff.labelEn}
              </span>
            </label>
          ))}
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={() => onSave(draft)}
            className="sv-btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving
              ? lang === 'uk'
                ? 'Збереження...'
                : 'Saving...'
              : lang === 'uk'
                ? 'Зберегти дизайн і застосувати'
                : 'Save & Publish Changes'}
          </button>
        </div>
      </section>
    </div>
  );
}
