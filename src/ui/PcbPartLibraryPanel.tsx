/**
 * CircuitLoft — Real Commercial PCB Footprint Library Panel
 *
 * Allows engineers to browse, filter, and place authentic commercial parts
 * (resistors, capacitors, inductors, diodes/LEDs, BJTs/MOSFETs, DIP ICs,
 * 7-segment displays, switches, and KF301-2P screw terminals) directly onto
 * the 2D PCB canvas with real packages, drills, courtyards, and 3D GLBs.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Box, Cpu, Plus, Search, X } from 'lucide-react';
import {
  buildPreviewFootprintFromCatalog,
  listPcbLibraryParts,
  type PcbLibraryCategoryId,
  type PcbLibraryPartEntry,
} from '../core/pcb';
import type { StudioLang, StudioTheme } from '../core/types';
import { Model3DPreviewCanvas } from './Model3DPreviewCanvas';
import { MiniPcbOrientationDiagram } from './PcbOrientationGraphics';

export interface PcbPartLibraryPanelProps {
  lang: StudioLang;
  theme: StudioTheme;
  placingCatalogId: string | null;
  /** Pause the inline WebGL turntable when another WebGL canvas (e.g. footprint 3D popover) is open */
  previewPaused?: boolean;
  onStartPlacePart: (catalogId: string | null) => void;
  onClose?: () => void;
}

const CATEGORY_TABS: Array<{ id: 'all' | PcbLibraryCategoryId; fa: string; en: string }> = [
  { id: 'all', fa: 'همه', en: 'All' },
  { id: 'connectors', fa: 'ترمینال', en: 'Power' },
  { id: 'ics', fa: 'آی‌سی', en: 'ICs' },
  { id: 'resistors', fa: 'مقاومت', en: 'Res' },
  { id: 'capacitors', fa: 'خازن', en: 'Cap' },
  { id: 'diodes', fa: 'دیود/LED', en: 'Diode' },
  { id: 'transistors', fa: 'ترانزیستور', en: 'Semi' },
  { id: 'inductors', fa: 'سلف/ترانس', en: 'Ind' },
  { id: 'displays', fa: 'نمایشگر', en: 'Disp' },
  { id: 'switches', fa: 'کلید', en: 'Switch' },
];

export const PcbPartLibraryPanel: React.FC<PcbPartLibraryPanelProps> = React.memo(
  ({ lang, theme, placingCatalogId, previewPaused = false, onStartPlacePart, onClose }) => {
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState<'all' | PcbLibraryCategoryId>('all');

    const allParts = useMemo<readonly PcbLibraryPartEntry[]>(() => listPcbLibraryParts(), []);
    const [selectedCatalogId, setSelectedCatalogId] = useState<string>(
      () => allParts[0]?.catalogId ?? 'pcb-header-pwr-2pin'
    );

    useEffect(() => {
      if (placingCatalogId) {
        setSelectedCatalogId(placingCatalogId);
      }
    }, [placingCatalogId]);

    const filteredParts = useMemo(() => {
      const q = query.trim().toLowerCase();
      return allParts.filter((p) => {
        if (category !== 'all' && p.category !== category) return false;
        if (!q) return true;
        return (
          p.partNumber.toLowerCase().includes(q) ||
          p.nameEn.toLowerCase().includes(q) ||
          p.nameFa.toLowerCase().includes(q) ||
          p.packageName.toLowerCase().includes(q) ||
          p.catalogId.toLowerCase().includes(q)
        );
      });
    }, [allParts, category, query]);

    const selectedPart = useMemo(
      () =>
        allParts.find((p) => p.catalogId === selectedCatalogId) ??
        filteredParts[0] ??
        allParts[0] ??
        null,
      [allParts, filteredParts, selectedCatalogId]
    );

    const selectedPreviewFp = useMemo(
      () => (selectedPart ? buildPreviewFootprintFromCatalog(selectedPart.catalogId, 'P1') : null),
      [selectedPart]
    );

    const isSelectedPlacing = Boolean(selectedPart && placingCatalogId === selectedPart.catalogId);

    return (
      <aside className="vc-pcb-lib-panel" data-testid="pcb-part-library-panel">
        <div className="vc-pcb-lib-head">
          <div className="vc-pcb-panel-title">
            <Cpu size={13} style={{ color: '#38bdf8' }} />
            <span>{lang === 'fa' ? 'قطعات واقعی PCB' : 'Real PCB Parts'}</span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span className="vc-badge eng-ltr" style={{ fontSize: 9.5, padding: '1px 5px' }}>
              {filteredParts.length}
            </span>
            {onClose && (
              <button
                type="button"
                className="vc-pcb-lib-close"
                onClick={onClose}
                title={lang === 'fa' ? 'بستن پنل قطعات' : 'Close Parts Drawer'}
                aria-label="Close Parts Drawer"
                data-testid="pcb-lib-close-btn"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Selected Part Live 3D GLB + 2D Pin-1 Orientation Preview Card */}
        {selectedPart && (
          <div className="vc-pcb-lib-preview-card" data-testid="pcb-lib-3d-preview">
            <div className="vc-pcb-lib-preview-head">
              <div className="vc-pcb-lib-preview-titles">
                <strong className="eng-ltr">{selectedPart.partNumber}</strong>
                <span>{lang === 'fa' ? selectedPart.nameFa : selectedPart.nameEn}</span>
              </div>
              <span className="vc-pcb-lib-pkg eng-ltr">{selectedPart.packageName}</span>
            </div>

            <div className="vc-pcb-lib-preview-stage">
              <div className="vc-pcb-lib-preview-3d">
                {!previewPaused ? (
                  <Model3DPreviewCanvas
                    catalogId={selectedPart.catalogId}
                    partNumber={selectedPart.partNumber}
                    glbPath={selectedPart.glbPath}
                    theme={theme}
                  />
                ) : (
                  <div className="vc-pcb-lib-preview-paused">
                    <Box size={16} />
                    <span>{lang === 'fa' ? 'نمای ۳بعدی باز است' : '3D Popover Active'}</span>
                  </div>
                )}
              </div>

              {selectedPreviewFp && (
                <div className="vc-pcb-lib-preview-pinout" title={lang === 'fa' ? 'جهت پایه‌ها و پین ۱' : 'Pin-1 & Package Orientation'}>
                  <MiniPcbOrientationDiagram fp={selectedPreviewFp} />
                </div>
              )}
            </div>

            <div className="vc-pcb-lib-preview-foot">
              <span className="vc-pcb-lib-preview-dims eng-ltr">
                {selectedPart.widthMm.toFixed(1)}×{selectedPart.heightMm.toFixed(1)} mm ·{' '}
                {selectedPart.pinCount}P
              </span>
              <button
                type="button"
                className={`vc-btn vc-pcb-lib-place-cta ${isSelectedPlacing ? 'vc-btn-ghost' : 'vc-btn-primary'}`}
                onClick={() =>
                  onStartPlacePart(isSelectedPlacing ? null : selectedPart.catalogId)
                }
                data-testid="pcb-lib-place-cta"
              >
                {isSelectedPlacing ? <X size={12} /> : <Plus size={12} />}
                <span>
                  {isSelectedPlacing
                    ? lang === 'fa'
                      ? 'لغو جای‌گذاری'
                      : 'Cancel Placement'
                    : lang === 'fa'
                      ? 'قرارگیری روی برد ۲بعدی'
                      : 'Place on 2D Board'}
                </span>
              </button>
            </div>
          </div>
        )}

        <div className="vc-pcb-lib-search">
          <Search size={12} style={{ opacity: 0.65, flexShrink: 0 }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === 'fa' ? 'جستجو: NE555، 7805، DIP، LED...' : 'Search: NE555, 7805, DIP, LED...'
            }
            data-testid="pcb-lib-search-input"
          />
          {query && (
            <button
              type="button"
              className="vc-pcb-lib-clear"
              onClick={() => setQuery('')}
              aria-label="Clear search"
            >
              <X size={11} />
            </button>
          )}
        </div>

        <div className="vc-pcb-lib-cats" role="tablist">
          {CATEGORY_TABS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category === cat.id}
              className={`vc-pcb-lib-cat ${category === cat.id ? 'active' : ''}`}
              onClick={() => setCategory(cat.id)}
              data-testid={`pcb-lib-cat-${cat.id}`}
            >
              {lang === 'fa' ? cat.fa : cat.en}
            </button>
          ))}
        </div>

        {placingCatalogId && (
          <div className="vc-pcb-lib-placing-banner" data-testid="pcb-placing-banner">
            <span>
              {lang === 'fa'
                ? 'روی برد کلیک کنید · R برای چرخش · Esc لغو'
                : 'Click board to place · R rotate · Esc cancel'}
            </span>
            <button
              type="button"
              className="vc-pcb-lib-clear"
              onClick={() => onStartPlacePart(null)}
              aria-label="Cancel placement"
            >
              <X size={11} />
            </button>
          </div>
        )}

        <div className="vc-pcb-lib-list vc-scroll">
          {filteredParts.length === 0 ? (
            <div className="vc-pcb-lib-empty">
              {lang === 'fa' ? 'قطعه‌ای با این جستجو یافت نشد.' : 'No matching PCB parts found.'}
            </div>
          ) : (
            filteredParts.map((part) => {
              const isPlacing = placingCatalogId === part.catalogId;
              const isSelected = selectedPart?.catalogId === part.catalogId;
              return (
                <div
                  key={part.catalogId}
                  role="button"
                  tabIndex={0}
                  className={`vc-pcb-lib-item ${isPlacing ? 'active' : isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedCatalogId(part.catalogId)}
                  onDoubleClick={() => {
                    setSelectedCatalogId(part.catalogId);
                    onStartPlacePart(part.catalogId);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedCatalogId(part.catalogId);
                      if (e.key === 'Enter') onStartPlacePart(part.catalogId);
                    }
                  }}
                  title={`${part.partNumber} · ${part.packageName} (${part.widthMm}×${part.heightMm} mm)`}
                  data-testid={`pcb-lib-part-${part.catalogId}`}
                >
                  <div className="vc-pcb-lib-item-top">
                    <strong className="eng-ltr">{part.partNumber}</strong>
                    <span className="vc-pcb-lib-pkg eng-ltr">{part.packageName}</span>
                  </div>
                  <div className="vc-pcb-lib-item-name">
                    {lang === 'fa' ? part.nameFa : part.nameEn}
                  </div>
                  <div className="vc-pcb-lib-item-meta">
                    <span className="eng-ltr">
                      {part.widthMm.toFixed(1)}×{part.heightMm.toFixed(1)} mm · {part.pinCount}P
                    </span>
                    <button
                      type="button"
                      className="vc-pcb-lib-add-tag"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCatalogId(part.catalogId);
                        onStartPlacePart(isPlacing ? null : part.catalogId);
                      }}
                    >
                      <Plus size={10} />
                      {isPlacing
                        ? lang === 'fa'
                          ? 'آماده جایگذاری'
                          : 'Placing'
                        : lang === 'fa'
                          ? 'قرار دادن'
                          : 'Place'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    );
  }
);
