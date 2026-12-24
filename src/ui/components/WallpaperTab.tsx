import { useRef, useState } from 'react';
import { MAX_RASTER_BYTES, MAX_SVG_BYTES } from '../../shared/constants.js';
import type {
  EffectConfig,
  SurfaceFilterConfig,
  SurfaceKey,
  WallpaperRendering,
} from '../../shared/types.js';
import type { I18nStrings } from '../i18n.js';
import { formatByteSize } from '../lib/imageProcessor.js';

export type SurfaceImageSource =
  | { kind: 'none' }
  | {
      kind: 'existing';
      src: string;
      dataUri?: string;
      mimeType: string;
      bytes: number;
    }
  | {
      kind: 'uploaded';
      file: File;
      img: HTMLImageElement;
      originalDataUri: string;
      filename: string;
      width: number;
      height: number;
    };

export interface SurfaceDraft {
  opacity: number;
  rendering: WallpaperRendering;
  filters: SurfaceFilterConfig;
  effect: EffectConfig;
  imageSource: SurfaceImageSource;
  /** True when user modified effect/filters/image from loaded server state */
  assetDirty: boolean;
  /** True specifically when user altered effect on an existing SVG surface */
  effectDirty: boolean;
}

export interface SurfaceBudgetEstimate {
  mode: 'empty' | 'hybrid-svg' | 'overlay-svg' | 'raster';
  bytes: number;
  maxBytes: number;
  calculating: boolean;
}

export interface WallpaperTabProps {
  t: I18nStrings;
  activeSurface: SurfaceKey;
  onSelectSurface: (surface: SurfaceKey) => void;
  surfaces: Record<SurfaceKey, SurfaceDraft>;
  budget: SurfaceBudgetEstimate;
  onUploadImage: (surface: SurfaceKey, file: File) => void;
  onClearImage: (surface: SurfaceKey) => void;
  onUpdateSurface: (surface: SurfaceKey, patch: Partial<SurfaceDraft>) => void;
  onUpdateFilters: (surface: SurfaceKey, filters: SurfaceFilterConfig) => void;
}

const SURFACE_KEYS: SurfaceKey[] = ['home', 'chat', 'chatColumn'];

export function WallpaperTab({
  t,
  activeSurface,
  onSelectSurface,
  surfaces,
  budget,
  onUploadImage,
  onClearImage,
  onUpdateSurface,
  onUpdateFilters,
}: WallpaperTabProps) {
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const current = surfaces[activeSurface];

  const surfaceLabel = (key: SurfaceKey): string => {
    if (key === 'home') return t.surfaceHome;
    if (key === 'chat') return t.surfaceChat;
    return t.surfaceChatColumn;
  };

  const surfaceHasContent = (key: SurfaceKey): boolean => {
    const s = surfaces[key];
    return s.imageSource.kind !== 'none' || s.effect.id !== 'none';
  };

  const handleFile = (file?: File) => {
    if (!file) return;
    onUploadImage(activeSurface, file);
  };

  const budgetRatio =
    budget.maxBytes > 0 ? Math.min(1, budget.bytes / budget.maxBytes) : 0;
  const budgetStatus =
    budget.bytes > budget.maxBytes
      ? 'danger'
      : budgetRatio > 0.82
        ? 'warn'
        : 'ok';

  const budgetModeLabel = () => {
    switch (budget.mode) {
      case 'hybrid-svg':
        return t.budgetModeHybrid;
      case 'overlay-svg':
        return t.budgetModeOverlay;
      case 'raster':
        return t.budgetModeRaster;
      default:
        return t.budgetModeEmpty;
    }
  };

  const maxDisplay =
    budget.mode === 'raster'
      ? formatByteSize(MAX_RASTER_BYTES)
      : formatByteSize(MAX_SVG_BYTES);

  const isExistingSvg =
    current.imageSource.kind === 'existing' &&
    current.imageSource.mimeType === 'image/svg+xml';

  return (
    <div className="section-block">
      <div className="section-head">
        <div className="segmented" role="tablist" aria-label="Wallpaper surface">
          {SURFACE_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeSurface === key}
              className={`segmented-btn ${activeSurface === key ? 'active' : ''}`}
              onClick={() => onSelectSurface(key)}
            >
              {surfaceHasContent(key) && <span className="surface-dot" />}
              {surfaceLabel(key)}
            </button>
          ))}
        </div>
      </div>

      <p className="section-desc">{t.surfaceDescriptions[activeSurface]}</p>

      {/* Current image info or dropzone */}
      {current.imageSource.kind === 'uploaded' && (
        <div className="uploaded-thumb-row">
          <img
            src={current.imageSource.originalDataUri}
            alt={current.imageSource.filename}
            className="uploaded-thumb"
          />
          <div className="uploaded-meta">
            <span className="uploaded-name">{current.imageSource.filename}</span>
            <span className="uploaded-sub tabular">
              {current.imageSource.width} × {current.imageSource.height} ·{' '}
              {formatByteSize(current.imageSource.file.size)}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            {t.replaceImage}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => onClearImage(activeSurface)}
          >
            {t.clearImage}
          </button>
        </div>
      )}

      {current.imageSource.kind === 'existing' && (
        <div className="uploaded-thumb-row">
          {current.imageSource.dataUri ? (
            <img
              src={current.imageSource.dataUri}
              alt={current.imageSource.src}
              className="uploaded-thumb"
            />
          ) : (
            <div className="uploaded-thumb" />
          )}
          <div className="uploaded-meta">
            <span className="uploaded-name">{current.imageSource.src}</span>
            <span className="uploaded-sub tabular">
              {current.imageSource.mimeType} · {formatByteSize(current.imageSource.bytes)}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            {t.replaceImage}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => onClearImage(activeSurface)}
          >
            {t.clearImage}
          </button>
        </div>
      )}

      {isExistingSvg && (
        <p className="section-desc">{t.imageReadOnlySvgHint}</p>
      )}

      <div
        className={`dropzone ${dragging ? 'dragging' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          handleFile(file);
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
        <div className="dropzone-title">{t.dropzoneTitle}</div>
        <div className="dropzone-sub">{t.dropzoneSub}</div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Sliders */}
      <div className="section-head">
        <span className="section-title">{t.opacityLabel} &amp; {t.brightnessLabel}</span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() =>
            onUpdateFilters(activeSurface, {
              brightness: 1,
              contrast: 1,
              saturation: 1,
            })
          }
        >
          {t.resetFilters}
        </button>
      </div>

      <div className="slider-grid">
        <div className="slider-row">
          <div className="slider-label-row">
            <span>{t.opacityLabel}</span>
            <span className="slider-value tabular">
              {Math.round(current.opacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            className="range-input"
            min={0.05}
            max={1}
            step={0.01}
            value={current.opacity}
            onChange={(e) =>
              onUpdateSurface(activeSurface, {
                opacity: Number(e.target.value),
              })
            }
          />
        </div>

        <div className="slider-row">
          <div className="slider-label-row">
            <span>{t.brightnessLabel}</span>
            <span className="slider-value tabular">
              {current.filters.brightness.toFixed(2)}×
            </span>
          </div>
          <input
            type="range"
            className="range-input"
            min={0.3}
            max={1.8}
            step={0.02}
            value={current.filters.brightness}
            onChange={(e) =>
              onUpdateFilters(activeSurface, {
                ...current.filters,
                brightness: Number(e.target.value),
              })
            }
          />
        </div>

        <div className="slider-row">
          <div className="slider-label-row">
            <span>{t.contrastLabel}</span>
            <span className="slider-value tabular">
              {current.filters.contrast.toFixed(2)}×
            </span>
          </div>
          <input
            type="range"
            className="range-input"
            min={0.6}
            max={1.6}
            step={0.02}
            value={current.filters.contrast}
            onChange={(e) =>
              onUpdateFilters(activeSurface, {
                ...current.filters,
                contrast: Number(e.target.value),
              })
            }
          />
        </div>

        <div className="slider-row">
          <div className="slider-label-row">
            <span>{t.saturationLabel}</span>
            <span className="slider-value tabular">
              {current.filters.saturation.toFixed(2)}×
            </span>
          </div>
          <input
            type="range"
            className="range-input"
            min={0}
            max={1.8}
            step={0.02}
            value={current.filters.saturation}
            onChange={(e) =>
              onUpdateFilters(activeSurface, {
                ...current.filters,
                saturation: Number(e.target.value),
              })
            }
          />
        </div>
      </div>

      {/* Rendering mode */}
      <div className="section-head">
        <span className="section-title">{t.renderingLabel}</span>
        <div className="segmented" role="group" aria-label={t.renderingLabel}>
          <button
            type="button"
            className={`segmented-btn ${current.rendering === 'auto' ? 'active' : ''}`}
            onClick={() => onUpdateSurface(activeSurface, { rendering: 'auto' })}
          >
            {t.renderingAuto}
          </button>
          <button
            type="button"
            className={`segmented-btn ${current.rendering === 'pixelated' ? 'active' : ''}`}
            onClick={() =>
              onUpdateSurface(activeSurface, { rendering: 'pixelated' })
            }
          >
            {t.renderingPixelated}
          </button>
        </div>
      </div>

      {/* Size Budget Bar */}
      <div className="budget-box">
        <div className="budget-top">
          <span className="section-title">{t.budgetTitle}</span>
          <span className="slider-value tabular">
            {budget.calculating
              ? t.budgetCalculating
              : budget.mode === 'empty'
                ? '0 B'
                : `${formatByteSize(budget.bytes)} / ${maxDisplay}`}
          </span>
        </div>
        <div className="budget-track" role="progressbar" aria-valuenow={Math.round(budgetRatio * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div
            className={`budget-fill ${budgetStatus}`}
            style={{ width: `${budget.mode === 'empty' ? 0 : Math.max(3, Math.round(budgetRatio * 100))}%` }}
          />
        </div>
        <div className="budget-top">
          <span className="section-desc">{budgetModeLabel()}</span>
          <span className="section-desc">
            {budget.mode === 'empty'
              ? t.noImageSelected
              : budgetStatus === 'danger'
                ? t.budgetOverLimit
                : budgetStatus === 'warn'
                  ? t.budgetNearLimit
                  : t.budgetWithinLimit}
          </span>
        </div>
      </div>
    </div>
  );
}
