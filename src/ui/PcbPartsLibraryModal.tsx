/**
 * CircuitLoft — Full-Page PCB Parts, Elements & Fabrication/IPC-2221 Library Modal
 *
 * Replaces the narrow PCB side drawer and legacy "Tools & Layers" / "Board & Fab" ribbon tabs
 * with a clean, spacious PickDevicesModal-style full-page workspace featuring:
 *  - Tab 1 (`parts`): Searchable, categorized commercial PCB footprints with unmistakable Selected
 *    cards (accent ring + checkmark badge), 2D Pin-1 orientation diagram, and live 3D GLB turntable
 *    preview (`Model3DPreviewCanvas`).
 *  - Tab 2 (`elements`): Quick PCB board elements & routing controls (Via tool, KF301 Power Terminal,
 *    Active Routing Trace Width presets & custom mm input, Active Copper Layer).
 *  - Tab 3 (`fab`): Complete Board Dimensions, Substrate (`FR-4 / Aluminum MCPCB / Rogers RO4350B / CEM-1`),
 *    Soldermask Color swatches, Copper Oz (`0.5 / 1 / 2 oz`), IPC-2221 Calculator & Electrical Nets manager.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Check,
  CircleDot,
  CircuitBoard,
  Cpu,
  Layers,
  PackagePlus,
  Plus,
  Route,
  Search,
  Sliders,
  Trash2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  buildPreviewFootprintFromCatalog,
  computePcbQualityMetrics,
  getPcbFabSpec,
  listPcbLibraryParts,
  PCB_FINISH_SPECS,
  PCB_MATERIAL_SPECS,
  type PcbBoardDocument,
  type PcbFabSpec,
  type PcbLayer,
  type PcbLibraryCategoryId,
  type PcbLibraryPartEntry,
  type PcbSoldermaskColor,
} from '../core/pcb';
import { getCatalogShortName } from '../core/catalogShortNames';
import type { StudioLang, StudioTheme } from '../core/types';
import { Model3DPreviewCanvas } from './Model3DPreviewCanvas';
import { PcbFabPanel } from './PcbFabPanel';
import {
  classifyPcbSilkPackageStyle,
  MiniPcbOrientationDiagram,
} from './PcbOrientationGraphics';
import type { PcbTool2D } from './PcbCanvas2D';

export type PcbLibraryModalTab = 'parts' | 'elements' | 'fab';

const SOLDERMASK_SWATCHES: Array<{
  id: PcbSoldermaskColor;
  hex: string;
  labelFa: string;
  labelEn: string;
}> = [
  { id: 'green', hex: '#0e6b3d', labelFa: 'سبز کلاسیک', labelEn: 'Classic Green' },
  { id: 'teal', hex: '#0d7482', labelFa: 'فیروزه‌ای Arduino', labelEn: 'Arduino Teal' },
  { id: 'blue', hex: '#14449c', labelFa: 'آبی مهندسی', labelEn: 'Engineering Blue' },
  { id: 'black', hex: '#1e2430', labelFa: 'مشکی مات', labelEn: 'Matte Black' },
  { id: 'red', hex: '#a11b2a', labelFa: 'قرمز آزمایشگاهی', labelEn: 'Lab Red' },
  { id: 'purple', hex: '#5d2696', labelFa: 'بنفش OSHPark', labelEn: 'Royal Purple' },
];

const CATEGORY_TABS: Array<{ id: 'all' | PcbLibraryCategoryId; fa: string; en: string }> = [
  { id: 'all', fa: 'همه قطعات', en: 'All Parts' },
  { id: 'connectors', fa: 'ترمینال و قدرت', en: 'Power & Terminals' },
  { id: 'ics', fa: 'آی‌سی و دیجیتال', en: 'ICs & Logic' },
  { id: 'resistors', fa: 'مقاومت‌ها', en: 'Resistors' },
  { id: 'capacitors', fa: 'خازن‌ها', en: 'Capacitors' },
  { id: 'diodes', fa: 'دیود و LED', en: 'Diodes & LEDs' },
  { id: 'transistors', fa: 'ترانزیستور و قدرت', en: 'Transistors' },
  { id: 'inductors', fa: 'سلف و ترانس', en: 'Inductors & Xfmr' },
  { id: 'displays', fa: 'نمایشگر', en: 'Displays' },
  { id: 'switches', fa: 'کلید و سوئیچ', en: 'Switches' },
];

const TRACE_WIDTH_PRESETS = [0.2, 0.25, 0.32, 0.65, 1.0];

export interface PcbPartsLibraryModalProps {
  open: boolean;
  initialTab?: PcbLibraryModalTab;
  lang: StudioLang;
  theme: StudioTheme;
  doc: PcbBoardDocument;
  placingCatalogId: string | null;
  activeTool: PcbTool2D;
  activeLayer: PcbLayer;
  highlightedNetId: string | null;
  manualTraceWidthMm: number;
  previewPaused?: boolean;
  onStartPlacePart: (catalogId: string) => void;
  onActivateTool: (tool: PcbTool2D) => void;
  onSelectCopperLayer: (layer: PcbLayer) => void;
  onChangeManualTraceWidth: (wMm: number) => void;
  onResizeBoard: (wMm: number, hMm: number) => void;
  onUpdateFabSpec: (patch: {
    fabSpec?: Partial<PcbFabSpec>;
    thicknessMm?: number;
    cornerRadiusMm?: number;
    mountingHolesEnabled?: boolean;
  }) => void;
  onSetSoldermask: (color: PcbSoldermaskColor) => void;
  onApplyIpcToNet: (netId: string, widthMm: number, currentAmps: number) => void;
  onHighlightNet: (netId: string | null) => void;
  onDeleteNetTraces: (netId: string) => void;
  onClose: () => void;
}

export const PcbPartsLibraryModal: React.FC<PcbPartsLibraryModalProps> = ({
  open,
  initialTab = 'parts',
  lang,
  theme,
  doc,
  placingCatalogId,
  activeTool,
  activeLayer,
  highlightedNetId,
  manualTraceWidthMm,
  previewPaused = false,
  onStartPlacePart,
  onActivateTool,
  onSelectCopperLayer,
  onChangeManualTraceWidth,
  onResizeBoard,
  onUpdateFabSpec,
  onSetSoldermask,
  onApplyIpcToNet,
  onHighlightNet,
  onDeleteNetTraces,
  onClose,
}) => {
  const isFa = lang === 'fa';
  const [modalTab, setModalTab] = useState<PcbLibraryModalTab>(initialTab);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | PcbLibraryCategoryId>('all');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const allParts = useMemo<readonly PcbLibraryPartEntry[]>(() => listPcbLibraryParts(), []);
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>(
    () => placingCatalogId ?? allParts[0]?.catalogId ?? 'pcb-header-pwr-2pin'
  );

  useEffect(() => {
    if (!open) return;
    setModalTab(initialTab);
    if (placingCatalogId) {
      setSelectedCatalogId(placingCatalogId);
    }
    const timer = window.setTimeout(() => {
      if (initialTab === 'parts') searchInputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open, initialTab, placingCatalogId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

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

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { all: allParts.length };
    for (const p of allParts) {
      map[p.category] = (map[p.category] ?? 0) + 1;
    }
    return map;
  }, [allParts]);

  const selectedPart = useMemo(
    () =>
      allParts.find((p) => p.catalogId === selectedCatalogId) ??
      filteredParts[0] ??
      allParts[0] ??
      null,
    [allParts, filteredParts, selectedCatalogId]
  );

  const miniFootprintById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof buildPreviewFootprintFromCatalog>>();
    for (const p of allParts) {
      map.set(p.catalogId, buildPreviewFootprintFromCatalog(p.catalogId, 'U1'));
    }
    return map;
  }, [allParts]);

  const selectedPreviewFp = useMemo(
    () => (selectedPart ? buildPreviewFootprintFromCatalog(selectedPart.catalogId, 'P1') : null),
    [selectedPart]
  );

  const uniqueNets = useMemo(() => {
    const nets = new Set<string>();
    for (const fp of doc.footprints) {
      for (const p of fp.pads) {
        if (p.netId) nets.add(p.netId);
      }
    }
    return Array.from(nets).sort();
  }, [doc.footprints]);

  const fabSpec = useMemo(() => getPcbFabSpec(doc), [doc]);
  const fabMatMeta = PCB_MATERIAL_SPECS[fabSpec.material];
  const fabFinishMeta = PCB_FINISH_SPECS[fabSpec.surfaceFinish];
  const quality = useMemo(() => computePcbQualityMetrics(doc), [doc]);
  const scoreTier =
    quality.efficiencyScore >= 90 ? 'excellent' : quality.efficiencyScore >= 75 ? 'good' : 'fair';

  if (!open) return null;

  const handlePlaceSelected = (catalogId: string) => {
    onStartPlacePart(catalogId);
    onClose();
  };

  return (
    <div
      className="vc-modal-backdrop vc-pcb-lib-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isFa ? 'کتابخانه قطعات، عناصر و ساخت PCB' : 'PCB Parts, Elements & Fab Library'}
      onClick={onClose}
      data-testid="pcb-parts-library-modal"
    >
      <div
        className="vc-pcb-lib-modal"
        onClick={(e) => e.stopPropagation()}
        dir={isFa ? 'rtl' : 'ltr'}
      >
        {/* MODAL HEADER */}
        <div className="vc-modal-header vc-pcb-lib-modal-head">
          <div className="vc-pcb-lib-modal-title-group">
            <div className="vc-pcb-lib-modal-icon">
              <CircuitBoard size={17} />
            </div>
            <div>
              <h2>
                {isFa ? 'کتابخانه قطعات و عناصر PCB' : 'PCB Parts, Elements & Stackup Library'}
              </h2>
              <p>
                {isFa
                  ? 'انتخاب قطعات واقعی تجاری با پیش‌نمایش سه‌بعدی GLB، عناصر برد (Via / ترمینال) و تنظیمات ساخت IPC-2221'
                  : 'Select real commercial footprints with 3D GLB previews, PCB board elements (Via / Terminals), and IPC-2221 stackup'}
              </p>
            </div>
          </div>

          {/* 3 Primary Section Tabs inside the Modal */}
          <div className="vc-pcb-lib-modal-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={modalTab === 'parts'}
              className={`vc-pcb-lib-mtab ${modalTab === 'parts' ? 'active' : ''}`}
              onClick={() => setModalTab('parts')}
              data-testid="pcb-lib-tab-parts"
            >
              <PackagePlus size={14} />
              <span>{isFa ? 'قطعات واقعی PCB' : 'PCB Parts'}</span>
              <span className="vc-pcb-lib-mtab-count eng-ltr">{allParts.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modalTab === 'elements'}
              className={`vc-pcb-lib-mtab ${modalTab === 'elements' ? 'active' : ''}`}
              onClick={() => setModalTab('elements')}
              data-testid="pcb-lib-tab-elements"
            >
              <Wrench size={14} />
              <span>{isFa ? 'عناصر و ابزارهای PCB' : 'Board Elements & Tools'}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modalTab === 'fab'}
              className={`vc-pcb-lib-mtab ${modalTab === 'fab' ? 'active' : ''}`}
              onClick={() => setModalTab('fab')}
              data-testid="pcb-lib-tab-fab"
            >
              <Sliders size={14} />
              <span>{isFa ? 'ساخت، ابعاد و IPC-2221' : 'Board Fab & IPC-2221'}</span>
            </button>
          </div>

          <button
            type="button"
            className="vc-btn vc-btn-icon"
            onClick={onClose}
            aria-label={isFa ? 'بستن' : 'Close'}
            data-testid="pcb-lib-modal-close"
          >
            <X size={16} />
          </button>
        </div>

        {/* ==================== TAB 1: COMMERCIAL PCB PARTS GALLERY + LIVE 3D PREVIEW ==================== */}
        {modalTab === 'parts' && (
          <div className="vc-pcb-lib-modal-body parts-layout">
            {/* Start Column: Category Sidebar (PickDevicesModal style) */}
            <aside className="vc-pcb-lib-cats-col vc-scroll" aria-label="Part Categories">
              <div className="vc-pcb-lib-cats-title">
                <Cpu size={13} style={{ color: 'var(--accent)' }} />
                <span>{isFa ? 'دسته‌بندی قطعات' : 'Component Families'}</span>
              </div>
              {CATEGORY_TABS.map((cat) => {
                const isAct = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`vc-pcb-lib-cat-row ${isAct ? 'active' : ''}`}
                    onClick={() => setCategory(cat.id)}
                    data-testid={`pcb-lib-cat-${cat.id}`}
                  >
                    <span>{isFa ? cat.fa : cat.en}</span>
                    <span className="vc-pcb-lib-cat-cnt eng-ltr">{categoryCounts[cat.id] ?? 0}</span>
                  </button>
                );
              })}
            </aside>

            {/* Center Column: Search + Clear Visual Part Cards Grid */}
            <section className="vc-pcb-lib-cards-col">
              <div className="vc-pcb-lib-searchbar">
                <Search size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    isFa
                      ? 'جستجوی قطعه، پکیج یا کد (مثلاً NE555، LM7805، TO-220، KF301، LED)...'
                      : 'Search part, package or code (e.g. NE555, LM7805, TO-220, KF301, LED)...'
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
                    <X size={13} />
                  </button>
                )}
                <span className="vc-badge eng-ltr" style={{ fontSize: 10.5, flexShrink: 0 }}>
                  {filteredParts.length} / {allParts.length}
                </span>
              </div>

              <div className="vc-pcb-lib-cards-grid vc-scroll" data-testid="pcb-lib-cards-grid">
                {filteredParts.length === 0 ? (
                  <div className="vc-pcb-lib-empty-state">
                    <Box size={26} style={{ opacity: 0.4 }} />
                    <span>
                      {isFa
                        ? 'قطعه‌ای با این فیلتر یافت نشد.'
                        : 'No PCB footprints match your search.'}
                    </span>
                  </div>
                ) : (
                  filteredParts.map((part) => {
                    const isSelected = selectedPart?.catalogId === part.catalogId;
                    const isCurrentlyPlacing = placingCatalogId === part.catalogId;
                    const miniFp = miniFootprintById.get(part.catalogId) ?? null;
                    const hasOrientationMark = miniFp
                      ? classifyPcbSilkPackageStyle(miniFp) !== 'generic'
                      : false;
                    return (
                      <div
                        key={part.catalogId}
                        role="button"
                        tabIndex={0}
                        aria-pressed={isSelected}
                        className={`vc-pcb-part-card ${isSelected ? 'selected' : ''} ${
                          isCurrentlyPlacing ? 'placing' : ''
                        }`}
                        onClick={() => setSelectedCatalogId(part.catalogId)}
                        onDoubleClick={() => handlePlaceSelected(part.catalogId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handlePlaceSelected(part.catalogId);
                          } else if (e.key === ' ') {
                            e.preventDefault();
                            setSelectedCatalogId(part.catalogId);
                          }
                        }}
                        data-testid={`pcb-lib-part-${part.catalogId}`}
                        data-selected={isSelected ? 'true' : 'false'}
                      >
                        {/* Clear Selected Checkmark Badge */}
                        {isSelected && (
                          <span
                            className="vc-pcb-part-selected-pill"
                            data-testid="pcb-lib-selected-badge"
                          >
                            <Check size={11} strokeWidth={3} />
                            <span>{isFa ? 'انتخاب‌شده' : 'Selected'}</span>
                          </span>
                        )}

                        <div className="vc-pcb-part-card-thumb">
                          {miniFp ? (
                            <MiniPcbOrientationDiagram fp={miniFp} />
                          ) : (
                            <Cpu size={22} style={{ opacity: 0.5 }} />
                          )}
                        </div>

                        <div className="vc-pcb-part-card-info">
                          <div className="vc-pcb-part-card-head">
                            <strong className="eng-ltr">{part.partNumber}</strong>
                            <span className="vc-pcb-lib-pkg eng-ltr">{part.packageName}</span>
                          </div>
                          <div className="vc-pcb-part-card-name">
                            {getCatalogShortName(part, isFa ? 'fa' : 'en')}
                          </div>
                          <div className="vc-pcb-part-card-meta eng-ltr">
                            <span>
                              {part.widthMm.toFixed(1)}×{part.heightMm.toFixed(1)} mm · {part.pinCount}P
                            </span>
                            {hasOrientationMark && (
                              <span className="vc-pcb-pol-pill">Pin 1 / ±</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* End Column: Spacious 3D GLB Turntable + 2D Pin-1 Preview + Place CTA */}
            <aside className="vc-pcb-lib-detail-col vc-scroll" data-testid="pcb-lib-3d-preview">
              {selectedPart ? (
                <>
                  <div className="vc-pcb-lib-detail-head">
                    <div>
                      <div className="vc-pcb-lib-detail-code eng-ltr">
                        <strong>{selectedPart.partNumber}</strong>
                        <span className="vc-badge vc-badge-accent eng-ltr">
                          {selectedPart.packageName}
                        </span>
                      </div>
                      <div className="vc-pcb-lib-detail-name">
                        {getCatalogShortName(selectedPart, isFa ? 'fa' : 'en')}
                      </div>
                    </div>
                  </div>

                  {/* Live 3D GLB Preview Box */}
                  <div className="vc-pcb-lib-detail-box">
                    <div className="vc-pcb-lib-detail-box-head">
                      <span>{isFa ? 'پیش‌نمایش سه‌بعدی GLB واقعی' : 'Interactive 3D GLB Model'}</span>
                      <span className="eng-ltr" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                        {selectedPart.widthMm.toFixed(1)}×{selectedPart.heightMm.toFixed(1)} mm
                      </span>
                    </div>
                    <div className="vc-pcb-lib-detail-3d-stage">
                      {!previewPaused ? (
                        <Model3DPreviewCanvas
                          catalogId={selectedPart.catalogId}
                          partNumber={selectedPart.partNumber}
                          glbPath={selectedPart.glbPath}
                          theme={theme}
                        />
                      ) : (
                        <div className="vc-pcb-lib-preview-paused">
                          <Box size={18} />
                          <span>{isFa ? 'نمای ۳بعدی فعال است' : '3D Preview Paused'}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 2D Footprint & Pin-1 Orientation Diagram */}
                  {selectedPreviewFp && (
                    <div className="vc-pcb-lib-detail-box">
                      <div className="vc-pcb-lib-detail-box-head">
                        <span>{isFa ? 'فوترپرینت ۲بعدی و نشانگر پایه ۱' : '2D Footprint & Pin-1 Mark'}</span>
                        <span className="vc-badge eng-ltr" style={{ fontSize: 10 }}>
                          {selectedPart.pinCount} Pins
                        </span>
                      </div>
                      <div className="vc-pcb-lib-detail-2d-stage">
                        <MiniPcbOrientationDiagram fp={selectedPreviewFp} />
                      </div>
                      {selectedPreviewFp.isPolarized && (
                        <div className="vc-pcb-lib-detail-pol-note">
                          {isFa
                            ? selectedPreviewFp.polarityNoteFa
                            : selectedPreviewFp.polarityNoteEn}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Quick Spec Tags */}
                  <div className="vc-pcb-lib-detail-specs">
                    <div>
                      <small>{isFa ? 'ابعاد بدنه' : 'Footprint'}</small>
                      <strong className="eng-ltr">
                        {selectedPart.widthMm.toFixed(1)} × {selectedPart.heightMm.toFixed(1)} mm
                      </strong>
                    </div>
                    <div>
                      <small>{isFa ? 'پایه‌ها' : 'Pads'}</small>
                      <strong className="eng-ltr">{selectedPart.pinCount} PTH</strong>
                    </div>
                    <div>
                      <small>{isFa ? 'کد کاتالوگ' : 'Catalog'}</small>
                      <strong className="eng-ltr">{selectedPart.catalogId}</strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="vc-btn vc-btn-primary vc-pcb-lib-big-place-btn"
                    onClick={() => handlePlaceSelected(selectedPart.catalogId)}
                    data-testid="pcb-lib-place-cta"
                  >
                    <Plus size={15} />
                    <span>
                      {isFa
                        ? `قرار دادن ${selectedPart.partNumber} روی برد ۲بعدی`
                        : `Place ${selectedPart.partNumber} on 2D Board`}
                    </span>
                  </button>
                </>
              ) : null}
            </aside>
          </div>
        )}

        {/* ==================== TAB 2: PCB ELEMENTS, TERMINALS & ROUTING TOOLS ==================== */}
        {modalTab === 'elements' && (
          <div className="vc-pcb-lib-modal-body elements-layout vc-scroll" data-testid="pcb-lib-elements-panel">
            <div className="vc-pcb-elem-grid">
              {/* Card 1: Quick Board Elements (Via, Power Terminal, Route, Delete) */}
              <div className="vc-pcb-elem-card">
                <div className="vc-pcb-elem-card-head">
                  <Zap size={15} style={{ color: '#facc15' }} />
                  <h3>{isFa ? 'عناصر برد و ابزارهای مسیریابی' : 'Board Elements & Routing Tools'}</h3>
                </div>
                <p className="vc-pcb-elem-desc">
                  {isFa
                    ? 'افزودن سریع ترمینال تغذیه پیچی، Via دو‌لایه یا فعال‌سازی ابزارهای مستقیم روی بوم PCB ۲بعدی:'
                    : 'Quickly insert board-edge screw terminals, plated 2-layer vias, or switch active 2D routing tools:'}
                </p>
                <div className="vc-pcb-elem-actions">
                  <button
                    type="button"
                    className="vc-pcb-elem-action-btn"
                    onClick={() => handlePlaceSelected('pcb-header-pwr-2pin')}
                    data-testid="pcb-elem-kf301-btn"
                  >
                    <PackagePlus size={16} style={{ color: '#38bdf8' }} />
                    <div>
                      <strong>{isFa ? 'ترمینال تغذیه پیچی KF301-2P' : 'KF301-2P Power Screw Terminal'}</strong>
                      <span>{isFa ? 'گام 5.08mm — ورودی تغذیه لبه برد' : '5.08mm pitch — Board-edge power input'}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`vc-pcb-elem-action-btn ${activeTool === 'via' ? 'active' : ''}`}
                    onClick={() => {
                      onActivateTool('via');
                      onClose();
                    }}
                    data-testid="pcb-elem-via-btn"
                  >
                    <CircleDot size={16} style={{ color: '#facc15' }} />
                    <div>
                      <strong>{isFa ? 'قرار دادن ویا دو‌لایه (Via · V)' : 'Place Plated Via (V)'}</strong>
                      <span>{isFa ? 'اتصال بین لایه مس رو (F.Cu) و زیر (B.Cu)' : 'Connect Top Copper (F.Cu) to Bottom (B.Cu)'}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`vc-pcb-elem-action-btn ${activeTool === 'route' ? 'active' : ''}`}
                    onClick={() => {
                      onActivateTool('route');
                      onClose();
                    }}
                    data-testid="pcb-elem-route-btn"
                  >
                    <Route size={16} style={{ color: '#ef4444' }} />
                    <div>
                      <strong>{isFa ? 'رسم مسیر مس دستی (W)' : 'Manual Copper Trace Routing (W)'}</strong>
                      <span>{isFa ? 'مسیرکشی ۴۵ درجه همراه با L برای تغییر لایه و Via خودکار' : '45° routing with L key auto-via layer switching'}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`vc-pcb-elem-action-btn ${activeTool === 'delete' ? 'active' : ''}`}
                    onClick={() => {
                      onActivateTool('delete');
                      onClose();
                    }}
                    data-testid="pcb-elem-delete-btn"
                  >
                    <Trash2 size={16} style={{ color: '#f87171' }} />
                    <div>
                      <strong>{isFa ? 'ابزار حذف قطعه / مسیر / ویا' : 'Delete Footprint / Trace / Via Tool'}</strong>
                      <span>{isFa ? 'کلیک روی هر عنصر برای حذف فوری' : 'Click any footprint, segment, or via to delete'}</span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Card 2: Active Copper Layer & Manual Trace Width */}
              <div className="vc-pcb-elem-card">
                <div className="vc-pcb-elem-card-head">
                  <Layers size={15} style={{ color: '#38bdf8' }} />
                  <h3>{isFa ? 'لایه مس فعال و پهنای پیش‌فرض مسیر' : 'Active Copper Layer & Default Trace Width'}</h3>
                </div>

                <div className="vc-pcb-elem-block">
                  <span className="vc-pcb-elem-label">
                    {isFa ? 'لایه رسم مسیر جدید:' : 'Active Routing Layer:'}
                  </span>
                  <div className="vc-pcb-elem-layer-row">
                    <button
                      type="button"
                      className={`vc-pcb-layer-chip fcu visible ${activeLayer === 'F.Cu' ? 'active-draw' : ''}`}
                      onClick={() => onSelectCopperLayer('F.Cu')}
                    >
                      <span className="vc-pcb-layer-dot" style={{ background: '#ef4444' }} />
                      <span>
                        <span className="eng-ltr-inline">F.Cu</span> ({isFa ? 'رو' : 'Top'})
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`vc-pcb-layer-chip bcu visible ${activeLayer === 'B.Cu' ? 'active-draw' : ''}`}
                      onClick={() => onSelectCopperLayer('B.Cu')}
                    >
                      <span className="vc-pcb-layer-dot" style={{ background: '#38bdf8' }} />
                      <span>
                        <span className="eng-ltr-inline">B.Cu</span> ({isFa ? 'زیر' : 'Bottom'})
                      </span>
                    </button>
                  </div>
                </div>

                <div className="vc-pcb-elem-block">
                  <span className="vc-pcb-elem-label">
                    {isFa ? 'پهنای مسیر مس دستی (mm):' : 'Manual Trace Width (mm):'}
                  </span>
                  <div className="vc-pcb-width-chips" style={{ gap: 6 }}>
                    {TRACE_WIDTH_PRESETS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        className={`vc-pcb-wchip eng-ltr ${Math.abs(manualTraceWidthMm - w) < 0.02 ? 'active' : ''}`}
                        style={{ height: 28, paddingInline: 10 }}
                        onClick={() => onChangeManualTraceWidth(w)}
                        data-testid={`pcb-width-preset-${w}`}
                      >
                        {w} mm
                      </button>
                    ))}
                  </div>
                  <div className="vc-pcb-rib-width-input-row" style={{ marginTop: 8, maxWidth: 210 }}>
                    <input
                      type="number"
                      className="vc-pcb-width-input eng-ltr"
                      style={{ height: 30 }}
                      min={fabSpec.minTraceWidthMm}
                      max={4.0}
                      step={0.05}
                      value={manualTraceWidthMm}
                      onChange={(e) => {
                        const val = Number.parseFloat(e.target.value);
                        if (Number.isFinite(val) && val >= 0.1 && val <= 4.0) {
                          onChangeManualTraceWidth(val);
                        }
                      }}
                      aria-label="Trace width mm"
                      data-testid="pcb-trace-width-input"
                    />
                    <span className="eng-ltr" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      mm
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 3: BOARD FAB, SOLDERMASK, IPC-2221 & NETS ==================== */}
        {modalTab === 'fab' && (
          <div className="vc-pcb-lib-modal-body fab-layout vc-scroll" data-testid="pcb-lib-fab-panel">
            <div className="vc-pcb-fab-modal-grid">
              {/* Left/Main: Full Commercial Stackup & IPC-2221 Calculator */}
              <div className="vc-pcb-elem-card">
                <PcbFabPanel
                  doc={doc}
                  lang={lang}
                  highlightedNetId={highlightedNetId}
                  manualTraceWidthMm={manualTraceWidthMm}
                  onChangeManualTraceWidth={onChangeManualTraceWidth}
                  onResizeBoard={onResizeBoard}
                  onUpdateFabSpec={onUpdateFabSpec}
                  onApplyWidthToNet={onApplyIpcToNet}
                />
              </div>

              {/* Right: Soldermask Color + Board Quality Telemetry + Electrical Nets Manager */}
              <div className="vc-pcb-fab-side-stack">
                <div className="vc-pcb-elem-card">
                  <div className="vc-pcb-elem-card-head">
                    <CircuitBoard size={15} style={{ color: '#34d399' }} />
                    <h3>{isFa ? 'وضعیت و امتیاز طراحی برد' : 'Board Telemetry & Score'}</h3>
                  </div>
                  <div className="vc-pcb-rib-telemetry" data-testid="pcb-telemetry-card">
                    <div className="vc-pcb-rib-tel-row eng-ltr">
                      <strong>
                        {doc.widthMm.toFixed(0)}×{doc.heightMm.toFixed(0)} mm
                      </strong>
                      <span className={`vc-pcb-score-badge ${scoreTier}`} data-testid="pcb-efficiency-score">
                        {quality.efficiencyScore}/100
                      </span>
                    </div>
                    <div className="vc-pcb-rib-tel-sub eng-ltr">
                      {fabMatMeta.shortLabel} · {fabSpec.copperOz}oz · {fabFinishMeta.shortLabel} ·{' '}
                      {Math.round(quality.totalTraceLengthMm)} mm Cu · {quality.viaCount} Vias
                    </div>
                  </div>
                </div>

                <div className="vc-pcb-elem-card">
                  <div className="vc-pcb-elem-card-head">
                    <Layers size={15} style={{ color: '#38bdf8' }} />
                    <h3>{isFa ? 'رنگ محافظ لحیم (Soldermask)' : 'Soldermask Color'}</h3>
                  </div>
                  <div
                    className="vc-pcb-mask-swatches"
                    style={{ gap: 8, flexWrap: 'wrap' }}
                    role="radiogroup"
                    aria-label="Soldermask"
                    data-testid="pcb-soldermask-swatches"
                  >
                    {SOLDERMASK_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        role="radio"
                        aria-checked={doc.soldermask === sw.id}
                        className={`vc-pcb-mask-pill ${doc.soldermask === sw.id ? 'active' : ''}`}
                        onClick={() => onSetSoldermask(sw.id)}
                        data-testid={`pcb-mask-${sw.id}`}
                      >
                        <span
                          className="vc-pcb-mask-dot"
                          style={{ backgroundColor: sw.hex, pointerEvents: 'none' }}
                        />
                        <span>{isFa ? sw.labelFa : sw.labelEn}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="vc-pcb-elem-card">
                  <div className="vc-pcb-elem-card-head">
                    <Route size={15} style={{ color: '#fbbf24' }} />
                    <h3>{isFa ? 'مدیریت نت‌های الکتریکی برد' : 'Electrical Nets Manager'}</h3>
                  </div>
                  <div className="vc-pcb-nets-modal-list" dir="ltr">
                    {uniqueNets.length === 0 ? (
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {isFa ? 'نت الکتریکی فعالی روی برد نیست.' : 'No active electrical nets yet.'}
                      </span>
                    ) : (
                      uniqueNets.map((netId) => (
                        <button
                          key={netId}
                          type="button"
                          className={`vc-chip eng-ltr ${highlightedNetId === netId ? 'active' : ''}`}
                          onClick={() =>
                            onHighlightNet(highlightedNetId === netId ? null : netId)
                          }
                        >
                          {netId}
                        </button>
                      ))
                    )}
                  </div>
                  {highlightedNetId && (
                    <button
                      type="button"
                      className="vc-btn vc-btn-danger"
                      style={{ marginTop: 8, height: 30, fontSize: 11.5 }}
                      onClick={() => {
                        onDeleteNetTraces(highlightedNetId);
                        onHighlightNet(null);
                      }}
                    >
                      <Trash2 size={12} />
                      <span>
                        {isFa
                          ? `حذف کل مسیرهای نت ${highlightedNetId}`
                          : `Rip All ${highlightedNetId} Traces`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* MODAL FOOTER */}
        <div className="vc-modal-footer">
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            {isFa
              ? 'دابل‌کلیک روی هر قطعه برای قرارگیری فوری روی برد · R برای چرخش ۹۰° · راست‌کلیک روی هر مسیر برای دیتاشیت'
              : 'Double-click any footprint to place immediately · R to rotate 90° · Right-click any trace for datasheet'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="vc-btn vc-btn-surface" onClick={onClose}>
              {isFa ? 'بستن' : 'Close'}
            </button>
            {modalTab === 'parts' && selectedPart && (
              <button
                type="button"
                className="vc-btn vc-btn-primary"
                onClick={() => handlePlaceSelected(selectedPart.catalogId)}
                data-testid="pcb-lib-footer-place-btn"
              >
                <Check size={14} />
                <span>{isFa ? 'قرار دادن روی برد' : 'Place on Board'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
