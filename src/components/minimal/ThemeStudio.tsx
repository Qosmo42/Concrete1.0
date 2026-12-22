import { useState } from 'react';
import { Moon, Palette, RotateCcw, Save, Snowflake, Sun, Trees, X } from 'lucide-react';
import { useFirebase } from '../../lib/FirebaseContext';
import { saveThemeConfig } from '../../lib/firestoreService';
import {
  findPresetForFestiveToggle,
  getContrastInk,
  isColorDark,
  THEME_PRESETS,
  ThemePresetDefinition,
  ThemeSettings,
} from '../../lib/themes';
import { NotificationKind } from '../../shared/types';

interface ThemeStudioProps {
  compact?: boolean;
  onClose?: () => void;
  notify: (kind: NotificationKind, title: string, message: string) => void;
}

const ACCENT_SWATCHES = [
  '#B91C1C',
  '#DC2626',
  '#E2BD5D',
  '#0F766E',
  '#047857',
  '#1D4ED8',
  '#6D28D9',
  '#B45309',
  '#BE185D',
  '#111827',
];

export function ThemeStudio({ compact = false, onClose, notify }: ThemeStudioProps) {
  const { isAdmin, config, activeTheme, hasLocalThemeOverride, setLocalTheme, resetLocalTheme } =
    useFirebase();
  const [saving, setSaving] = useState(false);

  const festivePresets = THEME_PRESETS.filter((p) => p.festiveMode);
  const minimalPresets = THEME_PRESETS.filter((p) => !p.festiveMode);

  const applyInstant = (next: ThemeSettings) => {
    setLocalTheme(next);
  };

  const handleToggleFestive = (nextFestive: boolean) => {
    applyInstant(findPresetForFestiveToggle(nextFestive));
  };

  const handleSelectPreset = (preset: ThemePresetDefinition) => {
    applyInstant({
      festiveMode: preset.festiveMode,
      themeSurfaceMode: preset.themeSurfaceMode,
      themePreset: preset.id,
      themeAccent: preset.themeAccent,
      themeBg: preset.themeBg,
      themeSurface: preset.themeSurface,
      themeInk: preset.themeInk,
      snowEnabled: preset.snowEnabled,
      lightsEnabled: preset.lightsEnabled,
      ornamentsEnabled: preset.ornamentsEnabled,
    });
  };

  const handleSurfaceMode = (mode: 'light' | 'dark') => {
    if (mode === 'dark') {
      applyInstant({
        ...activeTheme,
        themePreset: 'custom',
        themeSurfaceMode: 'dark',
        themeBg: activeTheme.festiveMode ? '#0A1713' : '#0E1116',
        themeSurface: activeTheme.festiveMode ? '#11241E' : '#161B22',
        themeInk: '#F6F3EB',
        themeAccent: isColorDark(activeTheme.themeAccent) ? '#E2BD5D' : activeTheme.themeAccent,
      });
    } else {
      applyInstant({
        ...activeTheme,
        themePreset: 'custom',
        themeSurfaceMode: 'light',
        themeBg: activeTheme.festiveMode ? '#F4F7FA' : '#F7F7F5',
        themeSurface: '#FFFFFF',
        themeInk: '#111827',
        themeAccent: activeTheme.themeAccent === '#E2BD5D' ? '#B91C1C' : activeTheme.themeAccent,
      });
    }
  };

  const handleSaveGlobal = async () => {
    if (!isAdmin) return;
    setSaving(true);
    try {
      await saveThemeConfig(config, activeTheme);
      resetLocalTheme();
      notify(
        'success',
        'Дизайн збережено',
        activeTheme.festiveMode
          ? 'Різдвяний стиль і вибрані кольори застосовано для всіх.'
          : 'Мінімалістичний стиль і вибрані кольори застосовано для всіх.'
      );
    } catch (err) {
      notify(
        'error',
        'Помилка збереження',
        err instanceof Error ? err.message : 'Не вдалося зберегти тему.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={compact ? 'space-y-4' : 'space-y-6'}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className={`font-display font-bold text-[var(--ink)] ${compact ? 'text-base' : 'text-lg'}`}>
            Оформлення та кольори
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            {isAdmin
              ? 'Зміни видно одразу. Натисніть «Зберегти для всіх», щоб закріпити дизайн у базі даних.'
              : 'Ви можете перемкнути стиль та кольори для себе у цьому браузері.'}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] cursor-pointer shrink-0"
            aria-label="Закрити"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Mode Switch: Minimalist vs Christmas */}
      <div className="space-y-2">
        <div className="text-xs font-medium text-[var(--ink-secondary)]">Режим оформлення</div>
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)]">
          <button
            type="button"
            onClick={() => handleToggleFestive(false)}
            className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              !activeTheme.festiveMode
                ? 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--border-strong)] shadow-xs'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)] border border-transparent'
            }`}
          >
            <Palette className="w-3.5 h-3.5 shrink-0" />
            Звичайний
          </button>
          <button
            type="button"
            onClick={() => handleToggleFestive(true)}
            className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              activeTheme.festiveMode
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border border-transparent'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)] border border-transparent'
            }`}
          >
            <Snowflake className="w-3.5 h-3.5 shrink-0" />
            Різдвяний
          </button>
        </div>
      </div>

      {/* Surface polarity: Light / Dark */}
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-[var(--ink-secondary)]">Фон інтерфейсу</span>
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--surface-muted)] border border-[var(--border)] text-xs">
          <button
            type="button"
            onClick={() => handleSurfaceMode('light')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
              activeTheme.themeSurfaceMode === 'light'
                ? 'bg-[var(--surface)] text-[var(--ink)] font-semibold border border-[var(--border)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)] border border-transparent'
            }`}
          >
            <Sun className="w-3 h-3" /> Світлий
          </button>
          <button
            type="button"
            onClick={() => handleSurfaceMode('dark')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
              activeTheme.themeSurfaceMode === 'dark'
                ? 'bg-[var(--surface)] text-[var(--ink)] font-semibold border border-[var(--border)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)] border border-transparent'
            }`}
          >
            <Moon className="w-3 h-3" /> Темний
          </button>
        </div>
      </div>

      {/* Festive effects toggles */}
      {activeTheme.festiveMode && (
        <div className="space-y-2 pt-3 border-t border-[var(--border)]">
          <div className="text-xs font-medium text-[var(--ink-secondary)] flex items-center gap-1.5">
            <Trees className="w-3.5 h-3.5" />
            Різдвяні ефекти
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--ink)]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activeTheme.snowEnabled}
                onChange={(e) => applyInstant({ ...activeTheme, snowEnabled: e.target.checked })}
                className="accent-[var(--accent)]"
              />
              Сніг
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activeTheme.lightsEnabled}
                onChange={(e) => applyInstant({ ...activeTheme, lightsEnabled: e.target.checked })}
                className="accent-[var(--accent)]"
              />
              Гірлянда
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activeTheme.ornamentsEnabled}
                onChange={(e) =>
                  applyInstant({ ...activeTheme, ornamentsEnabled: e.target.checked })
                }
                className="accent-[var(--accent)]"
              />
              Ялинки та декор
            </label>
          </div>
        </div>
      )}

      {/* Quick Presets */}
      <div className="space-y-3 pt-3 border-t border-[var(--border)]">
        <div className="text-xs font-medium text-[var(--ink-secondary)]">
          {activeTheme.festiveMode ? 'Різдвяні палітри' : 'Мінімалістичні палітри'}
        </div>
        <div className={`grid gap-2 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
          {(activeTheme.festiveMode ? festivePresets : minimalPresets).map((preset) => {
            const active = activeTheme.themePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`text-left rounded-xl p-2.5 border cursor-pointer transition-colors ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1.5">
                  <span
                    className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: preset.themeBg }}
                  />
                  <span
                    className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: preset.themeSurface }}
                  />
                  <span
                    className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: preset.themeAccent }}
                  />
                </div>
                <div className="text-xs font-semibold text-[var(--ink)] truncate">
                  {preset.label}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Accent Quick Swatches */}
      <div className="space-y-2 pt-3 border-t border-[var(--border)]">
        <div className="text-xs font-medium text-[var(--ink-secondary)]">
          Швидкий вибір акценту
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ACCENT_SWATCHES.map((hex) => {
            const active = activeTheme.themeAccent.toUpperCase() === hex.toUpperCase();
            return (
              <button
                key={hex}
                type="button"
                onClick={() =>
                  applyInstant({
                    ...activeTheme,
                    themePreset: 'custom',
                    themeAccent: hex,
                  })
                }
                className={`w-7 h-7 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                  active
                    ? 'ring-2 ring-offset-2 ring-[var(--accent)] border-white'
                    : 'border-[var(--border-strong)]'
                }`}
                style={{ backgroundColor: hex }}
                title={hex}
                aria-label={`Акцент ${hex}`}
              />
            );
          })}
        </div>
      </div>

      {/* Custom color pickers */}
      <div className="space-y-2.5 pt-3 border-t border-[var(--border)]">
        <div className="text-xs font-medium text-[var(--ink-secondary)]">Свої кольори</div>
        <div className={`grid gap-2.5 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
          {[
            {
              key: 'themeAccent' as const,
              label: 'Акцент',
              value: activeTheme.themeAccent,
            },
            {
              key: 'themeBg' as const,
              label: 'Фон',
              value: activeTheme.themeBg,
            },
            {
              key: 'themeSurface' as const,
              label: 'Картки',
              value: activeTheme.themeSurface,
            },
            {
              key: 'themeInk' as const,
              label: 'Текст',
              value: activeTheme.themeInk,
            },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2 cursor-pointer"
            >
              <input
                type="color"
                value={item.value}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  if (item.key === 'themeBg') {
                    const dark = isColorDark(val);
                    applyInstant({
                      ...activeTheme,
                      themePreset: 'custom',
                      themeBg: val,
                      themeSurfaceMode: dark ? 'dark' : 'light',
                      themeInk: getContrastInk(val),
                    });
                  } else {
                    applyInstant({
                      ...activeTheme,
                      themePreset: 'custom',
                      [item.key]: val,
                    });
                  }
                }}
                className="w-6 h-6 rounded border-0 bg-transparent p-0 cursor-pointer shrink-0"
              />
              <div className="min-w-0 leading-tight">
                <div className="text-[11px] font-medium text-[var(--ink)]">{item.label}</div>
                <div className="text-[10px] font-tabular text-[var(--ink-muted)] truncate">
                  {item.value.toUpperCase()}
                </div>
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
        {hasLocalThemeOverride ? (
          <button
            type="button"
            onClick={() => {
              resetLocalTheme();
              notify('info', 'Скинуто', 'Повернуто збережену тему адміністратора.');
            }}
            className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {isAdmin ? 'Скасувати зміни' : 'Як у адміна'}
          </button>
        ) : (
          <span className="text-[11px] text-[var(--ink-muted)]">
            {isAdmin ? 'Збережено в базі' : 'Тема від адміна'}
          </span>
        )}

        {isAdmin && (
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveGlobal}
            className="min-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Збереження...' : 'Зберегти для всіх'}
          </button>
        )}
      </div>
    </div>
  );
}
