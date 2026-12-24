import { useRef, useState } from 'react';
import { isReservedThemeLabel } from '../../shared/constants.js';
import type { StudioThemeRecord, ThemeMode } from '../../shared/types.js';
import type { I18nStrings, Locale } from '../i18n.js';

export interface PresetBarProps {
  t: I18nStrings;
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  themes: StudioThemeRecord[];
  maxThemes: number;
  selectedId: string;
  isNewDraft: boolean;
  isBuiltin: boolean;
  label: string;
  mode: ThemeMode;
  isDirty: boolean;
  isSaving: boolean;
  isConnected: boolean;
  onSelectTheme: (id: string) => void;
  onLabelChange: (label: string) => void;
  onModeChange: (mode: ThemeMode) => void;
  onNew: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onResetBuiltin: () => void;
  onExport: () => void;
  onImportFile: (file: File) => void;
  onSave: () => void;
}

export function PresetBar({
  t,
  locale,
  onLocaleChange,
  themes,
  maxThemes,
  selectedId,
  isNewDraft,
  isBuiltin,
  label,
  mode,
  isDirty,
  isSaving,
  isConnected,
  onSelectTheme,
  onLabelChange,
  onModeChange,
  onNew,
  onDuplicate,
  onDelete,
  onResetBuiltin,
  onExport,
  onImportFile,
  onSave,
}: PresetBarProps) {
  const [showApplyGuide, setShowApplyGuide] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'delete' | 'reset' | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const trimmedLabel = label.trim();
  const isEmptyLabel = trimmedLabel.length === 0;
  const isReserved = !isEmptyLabel && isReservedThemeLabel(trimmedLabel, mode);
  const atLimit = themes.length >= maxThemes;
  const saveDisabled = isSaving || isEmptyLabel || isReserved;

  return (
    <header className="preset-bar">
      <div className="preset-bar-row">
        <div className="preset-brand">
          <span className="preset-brand-dot" aria-hidden="true">
            <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
              <path
                d="M8 1.5L9.8 6.2L14.5 8L9.8 9.8L8 14.5L6.2 9.8L1.5 8L6.2 6.2L8 1.5Z"
                fill="#06131c"
              />
            </svg>
          </span>
          <span>{t.appTitle}</span>
        </div>

        <div className="preset-select-wrap">
          <span className={`mode-indicator ${mode}`} aria-hidden="true" />
          <select
            aria-label="Theme preset"
            value={isNewDraft ? '__new__' : selectedId}
            onChange={(e) => {
              setConfirmAction(null);
              if (e.target.value !== '__new__') {
                onSelectTheme(e.target.value);
              }
            }}
          >
            {isNewDraft && (
              <option value="__new__">
                {mode === 'dark' ? '● ' : '○ '}
                {label || t.themeLabelPlaceholder} ({t.unsavedBadge})
              </option>
            )}
            {themes.map((rec) => (
              <option key={rec.theme.id} value={rec.theme.id}>
                {rec.theme.mode === 'dark' ? '● ' : '○ '}
                {rec.theme.label}
                {rec.isBuiltin ? ` (${t.builtinTag})` : ''}
              </option>
            ))}
          </select>
        </div>

        <span className="pill tabular" title="Presets used">
          {t.presetCount(themes.length, maxThemes)}
        </span>

        <span className={`pill ${isBuiltin ? 'accent' : ''}`}>
          {isBuiltin ? t.builtinTag : t.customTag}
        </span>

        {isDirty && (
          <span className="pill warn">
            <span className="dirty-dot" />
            {t.unsavedBadge}
          </span>
        )}

        <div className="spacer" />

        <span className={`pill ${isConnected ? 'success' : ''}`}>
          {isConnected ? t.connectedBadge : t.demoModeBadge}
        </span>

        <button
          type="button"
          className={`btn btn-sm ${showApplyGuide ? 'btn-primary' : ''}`}
          onClick={() => setShowApplyGuide((v) => !v)}
        >
          {t.howToApplyBtn}
        </button>

        <div className="segmented" role="group" aria-label="Language">
          <button
            type="button"
            className={`segmented-btn ${locale === 'zh' ? 'active' : ''}`}
            onClick={() => onLocaleChange('zh')}
          >
            中文
          </button>
          <button
            type="button"
            className={`segmented-btn ${locale === 'en' ? 'active' : ''}`}
            onClick={() => onLocaleChange('en')}
          >
            EN
          </button>
        </div>
      </div>

      <div className="preset-bar-row">
        <div className="label-input-wrap">
          <input
            type="text"
            className={`text-input ${isReserved || isEmptyLabel ? 'has-error' : ''}`}
            value={label}
            onChange={(e) => onLabelChange(e.target.value)}
            placeholder={t.themeLabelPlaceholder}
            maxLength={64}
            aria-label={t.themeLabelPlaceholder}
          />
          {isEmptyLabel && <span className="inline-warning">{t.emptyLabelWarning}</span>}
          {isReserved && <span className="inline-warning">{t.reservedLabelWarning}</span>}
        </div>

        <div className="segmented" role="group" aria-label="Theme mode">
          <button
            type="button"
            className={`segmented-btn ${mode === 'dark' ? 'active' : ''}`}
            onClick={() => onModeChange('dark')}
          >
            <span className="mode-indicator dark" />
            {t.modeDark}
          </button>
          <button
            type="button"
            className={`segmented-btn ${mode === 'light' ? 'active' : ''}`}
            onClick={() => onModeChange('light')}
          >
            <span className="mode-indicator light" />
            {t.modeLight}
          </button>
        </div>

        <div className="preset-actions">
          <button
            type="button"
            className="btn"
            disabled={atLimit}
            title={atLimit ? t.limitReachedHint(maxThemes) : undefined}
            onClick={() => {
              setConfirmAction(null);
              onNew();
            }}
          >
            + {t.btnNew}
          </button>

          <button
            type="button"
            className="btn"
            disabled={atLimit}
            title={atLimit ? t.limitReachedHint(maxThemes) : undefined}
            onClick={() => {
              setConfirmAction(null);
              onDuplicate();
            }}
          >
            {t.btnDuplicate}
          </button>

          {isBuiltin ? (
            confirmAction === 'reset' ? (
              <>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    setConfirmAction(null);
                    onResetBuiltin();
                  }}
                >
                  {t.btnConfirmReset}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setConfirmAction(null)}
                >
                  {t.btnCancel}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn"
                onClick={() => setConfirmAction('reset')}
              >
                {t.btnResetBuiltin}
              </button>
            )
          ) : !isNewDraft ? (
            confirmAction === 'delete' ? (
              <>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    setConfirmAction(null);
                    onDelete();
                  }}
                >
                  {t.btnConfirmDelete}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setConfirmAction(null)}
                >
                  {t.btnCancel}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setConfirmAction('delete')}
              >
                {t.btnDelete}
              </button>
            )
          ) : null}

          <button
            type="button"
            className="btn"
            disabled={isNewDraft}
            onClick={onExport}
          >
            {t.btnExport}
          </button>

          <button
            type="button"
            className="btn"
            disabled={atLimit}
            onClick={() => importInputRef.current?.click()}
          >
            {t.btnImport}
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportFile(file);
              }
              e.target.value = '';
            }}
          />

          <button
            type="button"
            className="btn btn-primary"
            disabled={saveDisabled}
            onClick={onSave}
          >
            {isDirty && !isSaving && <span className="dirty-dot" />}
            {isSaving ? t.btnSaving : t.btnSave}
          </button>
        </div>
      </div>

      {showApplyGuide && (
        <div className="apply-banner" role="region" aria-label={t.howToApplyTitle}>
          <div className="apply-banner-head">
            <span>{t.howToApplyTitle}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowApplyGuide(false)}
            >
              ×
            </button>
          </div>
          <ol>
            {t.howToApplySteps.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ol>
        </div>
      )}
    </header>
  );
}
