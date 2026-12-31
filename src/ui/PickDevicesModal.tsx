/**
 * CircuitLoft 4.0 — Real-Datasheet Commercial Component Library Modal
 *
 * Clean Proteus / PSpice-inspired Pick Devices dialog:
 * - Start sidebar: Clean 6-Domain Collapsible Accordion Tree with domain icons, chevrons & live counts.
 * - Center table: Clean commercial component form rows; clicking any real electronic form expands
 *   5 famous commercial manufacturer serial numbers (MPNs) directly underneath (name-only, zero clutter).
 * - End Dual Preview Panel: Clean 2-card preview (IEEE 2D Schematic Symbol + 2D/3D Physical Pinout)
 *   with direct link to the Full-Page Datasheet; post-placement values are edited via right-click Datasheet.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Binary,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  FileText,
  Flame,
  Layers,
  PackagePlus,
  Plus,
  Radio,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  downloadBlackBoxFile,
  getBlackBoxDefinition,
  isBlackBoxCatalogId,
  openBlackBoxFileDialog,
} from '../core/blackbox';
import {
  buildCatalogDeviceFromUserSavedPart,
  ELECTRONICS_FAMILY_IDS,
  findCommercialVariant,
  getCatalogDevice,
  getCatalogShortName,
  getCommercialVariants,
  getLibraryCatalogDevices,
  isCustomBlankCatalogId,
  isUserSavedPartId,
  PHASE48_FAMILY_CATALOG_IDS,
  type CatalogDevice,
  type CommercialPartVariant,
} from '../core/catalog';
import {
  matchPickTreeFilter,
  PICK_DOMAIN_TREE,
  type PickTreeDomainBranch,
  type PickTreeDomainId,
  type PickTreeFilterId,
} from '../core/pickDevicesTree';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import { Model3DPreviewCanvas } from './Model3DPreviewCanvas';
import { MathText } from './MathText';
import { PhysicalPreview } from './PhysicalPreviews';
import { SchematicSymbol } from './SchematicSymbols';

const PHASE48_SORT_RANK: ReadonlyMap<string, number> = (() => {
  const map = new Map<string, number>();
  let idx = 0;
  for (const fam of ELECTRONICS_FAMILY_IDS) {
    for (const id of PHASE48_FAMILY_CATALOG_IDS[fam]) {
      map.set(id, idx++);
    }
  }
  return map;
})();

function renderDomainIcon(icon: PickTreeDomainBranch['icon'], accent: string) {
  const style = { color: accent, flexShrink: 0 };
  switch (icon) {
    case 'electronics':
      return <Zap size={13} style={style} />;
    case 'power':
      return <Flame size={13} style={style} />;
    case 'telecom':
      return <Radio size={13} style={style} />;
    case 'logic':
      return <Binary size={13} style={style} />;
    case 'iot':
      return <Cpu size={13} style={style} />;
    case 'bench':
      return <Layers size={13} style={style} />;
    case 'scene':
      return <Box size={13} style={style} />;
    case 'blackbox':
      return <PackagePlus size={13} style={style} />;
  }
}

export const PickDevicesModal: React.FC = () => {
  const pickModalOpen = useStudioStore((s) => s.pickModalOpen);
  const lang = useStudioStore((s) => s.lang);
  const theme = useStudioStore((s) => s.theme);
  const activeSubTrack = useStudioStore((s) => s.activeSubTrack);
  const pickedDeviceIds = useStudioStore((s) => s.pickedDeviceIds);
  const blackBoxDefs = useStudioStore((s) => s.blackBoxDefs);
  const blackBoxVersion = useStudioStore((s) => s.blackBoxVersion);
  const setPickModalOpen = useStudioStore((s) => s.setPickModalOpen);
  const addPickedDevice = useStudioStore((s) => s.addPickedDevice);
  const startPlacingDevice = useStudioStore((s) => s.startPlacingDevice);
  const openBlackBoxModal = useStudioStore((s) => s.openBlackBoxModal);
  const importBlackBoxDefinition = useStudioStore((s) => s.importBlackBoxDefinition);
  const deleteBlackBoxDefinition = useStudioStore((s) => s.deleteBlackBoxDefinition);
  const catalogDatasheet = useStudioStore((s) => s.catalogDatasheet);
  const openCatalogDatasheet = useStudioStore((s) => s.openCatalogDatasheet);
  const closeCatalogDatasheet = useStudioStore((s) => s.closeCatalogDatasheet);
  const userSavedParts = useStudioStore((s) => s.userSavedParts);
  const lastSavedUserPartId = useStudioStore((s) => s.lastSavedUserPartId);
  const deleteUserCustomPart = useStudioStore((s) => s.deleteUserCustomPart);
  const clearLastSavedUserPartId = useStudioStore((s) => s.clearLastSavedUserPartId);

  const [query, setQuery] = useState('');
  const [treeFilter, setTreeFilter] = useState<PickTreeFilterId>('all');
  const [bbxFileFeedback, setBbxFileFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const primaryDomainForTrack: PickTreeDomainId =
    activeSubTrack === 'power'
      ? 'power'
      : activeSubTrack === 'telecom'
        ? 'telecom'
        : activeSubTrack === 'digital'
          ? 'logic'
          : activeSubTrack === 'embedded'
            ? 'iot'
            : 'electronics';

  const [expandedDomains, setExpandedDomains] = useState<Record<PickTreeDomainId, boolean>>(() => ({
    electronics: primaryDomainForTrack === 'electronics',
    power: primaryDomainForTrack === 'power',
    telecom: primaryDomainForTrack === 'telecom',
    logic: primaryDomainForTrack === 'logic',
    iot: primaryDomainForTrack === 'iot',
    bench: false,
    'scene-objects': false,
    blackbox: false,
  }));

  // Cleanly default-open the sub-track's dedicated discipline branch without mixing or hiding ANY parts
  useEffect(() => {
    setExpandedDomains({
      electronics: primaryDomainForTrack === 'electronics',
      power: primaryDomainForTrack === 'power',
      telecom: primaryDomainForTrack === 'telecom',
      logic: primaryDomainForTrack === 'logic',
      iot: primaryDomainForTrack === 'iot',
      bench: false,
      'scene-objects': false,
      blackbox: false,
    });
  }, [primaryDomainForTrack]);

  const orderedDomainTree = useMemo(() => {
    const primary = PICK_DOMAIN_TREE.find((b) => b.id === primaryDomainForTrack);
    if (!primary) return PICK_DOMAIN_TREE;
    return [primary, ...PICK_DOMAIN_TREE.filter((b) => b.id !== primaryDomainForTrack)];
  }, [primaryDomainForTrack]);

  const savedPartsById = useMemo(
    () => new Map(userSavedParts.map((p) => [p.id, p])),
    [userSavedParts]
  );

  const libraryCatalog = useMemo(() => {
    const baseDevices = getLibraryCatalogDevices();
    if (userSavedParts.length === 0) return baseDevices;
    const savedDevices: CatalogDevice[] = [];
    for (const part of userSavedParts) {
      const base = getCatalogDevice(part.baseCatalogId);
      if (base) {
        savedDevices.push(buildCatalogDeviceFromUserSavedPart(part, base));
      }
    }
    return [...baseDevices, ...savedDevices];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blackBoxVersion, blackBoxDefs.length, userSavedParts]);

  const [selectedId, setSelectedId] = useState<string>('');
  const [expandedFormId, setExpandedFormId] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'2d' | '3d'>('2d');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const prevPickOpenRef = useRef(false);
  const t = getTranslations(lang);

  useEffect(() => {
    if (pickModalOpen) {
      setBbxFileFeedback(null);
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [pickModalOpen]);

  const filteredDevices = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = libraryCatalog.filter((d) => {
      if (!matchPickTreeFilter(d, treeFilter)) return false;
      if (!q) return true;
      return (
        d.partNumber.toLowerCase().includes(q) ||
        d.nameEn.toLowerCase().includes(q) ||
        d.nameFa.toLowerCase().includes(q) ||
        d.descriptionEn.toLowerCase().includes(q) ||
        d.descriptionFa.toLowerCase().includes(q) ||
        (d.applicationTagEn?.toLowerCase().includes(q) ?? false) ||
        (d.applicationTagFa?.toLowerCase().includes(q) ?? false) ||
        d.packageName.toLowerCase().includes(q) ||
        d.keywords.some((k) => k.toLowerCase().includes(q)) ||
        getCommercialVariants(d.id).some((v) => v.mpn.toLowerCase().includes(q))
      );
    });
    // Sort Phase 48 8x(7+1) families in canonical order (7 real commercial parts first, 8th custom-blank last)
    return list.sort((a, b) => {
      const ra = PHASE48_SORT_RANK.get(a.id);
      const rb = PHASE48_SORT_RANK.get(b.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined && rb === undefined) return -1;
      if (ra === undefined && rb !== undefined) return 1;
      return 0;
    });
  }, [libraryCatalog, treeFilter, query]);

  // Live domain & child counts across the Real-Datasheet Library
  const treeCounts = useMemo(() => {
    const map: Record<string, number> = { all: libraryCatalog.length };
    for (const branch of PICK_DOMAIN_TREE) {
      map[branch.filterId] = libraryCatalog.filter(branch.match).length;
      for (const child of branch.children) {
        map[child.id] = libraryCatalog.filter(child.match).length;
      }
    }
    return map;
  }, [libraryCatalog]);

  // Auto-select newly saved custom part when returning from CatalogDatasheetPage
  useEffect(() => {
    if (!lastSavedUserPartId) return;
    if (libraryCatalog.some((d) => d.id === lastSavedUserPartId)) {
      setSelectedId(lastSavedUserPartId);
      setSelectedVariantId(null);
      setExpandedFormId(null);
    }
    clearLastSavedUserPartId();
  }, [lastSavedUserPartId, libraryCatalog, clearLastSavedUserPartId]);

  // Keep selected device synced to the highlighted first row whenever modal opens or filters change
  useEffect(() => {
    const justOpened = pickModalOpen && !prevPickOpenRef.current;
    prevPickOpenRef.current = pickModalOpen;
    if (justOpened && filteredDevices.length > 0 && !lastSavedUserPartId) {
      setSelectedId(filteredDevices[0].id);
      setSelectedVariantId(null);
      return;
    }
    if (filteredDevices.length > 0 && !filteredDevices.some((d) => d.id === selectedId)) {
      setSelectedId(filteredDevices[0].id);
      setSelectedVariantId(null);
    }
  }, [pickModalOpen, filteredDevices, selectedId, lastSavedUserPartId]);

  // Auto-expand & highlight matched commercial MPN when searching by manufacturer/serial number
  useEffect(() => {
    const q = query.trim().toLowerCase();
    if (!q || filteredDevices.length === 0) return;
    for (const dev of filteredDevices) {
      const hit = getCommercialVariants(dev.id).find((v) => v.mpn.toLowerCase().includes(q));
      if (hit) {
        setSelectedId(dev.id);
        setExpandedFormId(dev.id);
        setSelectedVariantId(hit.id);
        return;
      }
    }
  }, [query, filteredDevices]);

  const selectedDevice: CatalogDevice | null = useMemo(
    () =>
      filteredDevices.find((d) => d.id === selectedId) ??
      filteredDevices[0] ??
      libraryCatalog[0] ??
      null,
    [filteredDevices, selectedId, libraryCatalog]
  );

  const selectedSavedPart = selectedDevice ? savedPartsById.get(selectedDevice.id) ?? null : null;

  const selectedVariant: CommercialPartVariant | null = useMemo(
    () =>
      selectedDevice && !selectedSavedPart
        ? findCommercialVariant(selectedDevice.id, selectedVariantId)
        : null,
    [selectedDevice, selectedSavedPart, selectedVariantId]
  );

  const effectiveDisplayValue = useMemo(() => {
    if (!selectedDevice) return '';
    if (selectedSavedPart?.displayValue) return selectedSavedPart.displayValue;
    if (selectedVariant?.displayValue) return selectedVariant.displayValue;
    return selectedDevice.defaultValue;
  }, [selectedDevice, selectedSavedPart, selectedVariant]);

  const effectivePartLabel =
    selectedSavedPart?.name ?? selectedVariant?.mpn ?? selectedDevice?.partNumber ?? '';

  const handleOpenSelectedDatasheet = () => {
    if (!selectedDevice) return;
    if (selectedSavedPart) {
      openCatalogDatasheet(
        selectedSavedPart.baseCatalogId,
        selectedSavedPart.baseVariantId ?? undefined,
        selectedSavedPart.id
      );
      return;
    }
    openCatalogDatasheet(selectedDevice.id, selectedVariant?.id);
  };

  const handlePlaceDevice = (device: CatalogDevice, variant?: CommercialPartVariant | null) => {
    const saved = savedPartsById.get(device.id);
    if (saved) {
      startPlacingDevice(
        saved.baseCatalogId,
        saved.numericValue ?? device.defaultNumericValue ?? null,
        { ...saved.paramsOverrides }
      );
      return;
    }
    const resolvedVariant =
      variant !== undefined
        ? variant
        : device.id === selectedDevice?.id
          ? selectedVariant
          : null;
    if (resolvedVariant) {
      startPlacingDevice(
        device.id,
        resolvedVariant.numericValue ?? device.defaultNumericValue ?? null,
        resolvedVariant.paramsPatch ? { ...resolvedVariant.paramsPatch } : null
      );
      return;
    }
    if (device.parametricPassive) {
      startPlacingDevice(device.id, device.defaultNumericValue ?? device.parametricPassive.presets[0]);
      return;
    }
    startPlacingDevice(device.id);
  };

  // Keyboard navigation inside Pick Devices modal
  useEffect(() => {
    if (!pickModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // While the full-page catalog datasheet overlay is open, never hijack typing/Enter/Arrows underneath
      if (catalogDatasheet) {
        if (e.key === 'Escape') {
          if (document.querySelector('[data-testid="catalog-ds-save-dialog"]')) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          closeCatalogDatasheet();
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setPickModalOpen(false);
        return;
      }
      if (filteredDevices.length === 0) return;
      const idx = filteredDevices.findIndex((d) => d.id === selectedDevice?.id);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = filteredDevices[(idx + 1) % filteredDevices.length];
        setSelectedId(next.id);
        setSelectedVariantId(null);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = filteredDevices[(idx - 1 + filteredDevices.length) % filteredDevices.length];
        setSelectedId(prev.id);
        setSelectedVariantId(null);
      } else if (e.key === 'Enter' && selectedDevice) {
        e.preventDefault();
        handlePlaceDevice(selectedDevice, selectedVariant);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pickModalOpen,
    filteredDevices,
    selectedDevice,
    selectedVariant,
    catalogDatasheet,
    closeCatalogDatasheet,
    setPickModalOpen,
    startPlacingDevice,
  ]);

  if (!pickModalOpen) return null;

  const isSelectedPicked = selectedDevice
    ? pickedDeviceIds.includes(selectedSavedPart ? selectedSavedPart.baseCatalogId : selectedDevice.id)
    : false;
  const canPlaceSelected = Boolean(selectedDevice);

  const handleToggleDomainExpand = (domainId: PickTreeDomainId, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedDomains((prev) => ({ ...prev, [domainId]: !prev[domainId] }));
  };

  const handleSelectDomain = (branch: PickTreeDomainBranch) => {
    setTreeFilter(branch.filterId);
    if (branch.children.length > 0) {
      setExpandedDomains({
        electronics: branch.id === 'electronics',
        power: branch.id === 'power',
        telecom: branch.id === 'telecom',
        logic: branch.id === 'logic',
        iot: branch.id === 'iot',
        bench: branch.id === 'bench',
        'scene-objects': false,
        blackbox: false,
      });
    }
  };

  const handleSelectSubNode = (subId: PickTreeFilterId) => {
    setTreeFilter(subId);
  };

  const handleImportBlackBoxFile = async () => {
    try {
      const parsed = await openBlackBoxFileDialog();
      if (!parsed) return;
      const res = importBlackBoxDefinition(parsed);
      if (!res.ok || !res.saved) {
        setBbxFileFeedback({ kind: 'error', text: res.error || t.bbxImportInvalid });
        return;
      }
      setTreeFilter('domain:blackbox');
      setSelectedId(res.saved.id);
      setBbxFileFeedback({
        kind: 'success',
        text:
          lang === 'fa'
            ? `آی‌سی ${res.saved.partCode} با موفقیت وارد کتابخانه بلک‌باکس شد.`
            : `Imported ${res.saved.partCode} into My Black Boxes.`,
      });
    } catch (err) {
      setBbxFileFeedback({
        kind: 'error',
        text: `${t.bbxImportInvalid}${err instanceof Error ? ` (${err.message})` : ''}`,
      });
    }
  };

  const handleDownloadBlackBox = (catalogId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const def = getBlackBoxDefinition(catalogId);
    if (!def) return;
    downloadBlackBoxFile(def);
    setBbxFileFeedback({
      kind: 'success',
      text:
        lang === 'fa'
          ? `فایل ${def.partCode}.vcbbx.json دانلود شد.`
          : `Downloaded ${def.partCode}.vcbbx.json`,
    });
  };

  return (
    <div
      className="vc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t.pickModalTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) setPickModalOpen(false);
      }}
      data-testid="pick-devices-modal"
    >
      <div className="vc-modal">
        {/* MODAL HEADER */}
        <div className="vc-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
            <div className="vc-brand-mark" style={{ width: 28, height: 28 }}>
              <Cpu size={15} strokeWidth={2.4} />
            </div>
            <h2 className="vc-modal-title">{t.pickModalTitle}</h2>
            <span className="vc-badge vc-badge-accent eng-ltr">
              {libraryCatalog.length} PARTS
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 30, paddingInline: 10, fontSize: 11.2 }}
              onClick={() => void handleImportBlackBoxFile()}
              data-testid="pick-bbx-import-btn"
            >
              <Upload size={13} />
              <span>{t.bbxImportFileBtn}</span>
            </button>
            <button
              type="button"
              className="vc-btn vc-btn-bbx-cta"
              style={{ height: 30, paddingInline: 10, fontSize: 11.2 }}
              onClick={() => openBlackBoxModal()}
              data-testid="pick-open-bbx-packager-btn"
            >
              <PackagePlus size={13} />
              <span>
                {lang === 'fa'
                  ? '+ بسته‌بندی مدار فعلی به بلک‌باکس'
                  : '+ Package Bench as Black Box'}
              </span>
            </button>
            <button
              type="button"
              className="vc-btn vc-btn-icon"
              onClick={() => setPickModalOpen(false)}
              aria-label={t.pickClose}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {bbxFileFeedback && (
          <div
            className={`vc-bbx-feedback-banner ${bbxFileFeedback.kind}`}
            role="status"
            data-testid="pick-bbx-file-feedback"
          >
            <span>{bbxFileFeedback.text}</span>
            <button
              type="button"
              className="vc-btn vc-btn-icon"
              style={{ width: 22, height: 22 }}
              onClick={() => setBbxFileFeedback(null)}
              aria-label="Dismiss"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {/* 3-COLUMN BODY: ACCORDION TREE | SEARCH + COMMERCIAL TABLE | DUAL PREVIEW + PARAMETRIC EDITOR */}
        <div className="vc-modal-body">
          {/* START COLUMN: CLEAN 6-DOMAIN COLLAPSIBLE ACCORDION TREE */}
          <aside className="vc-cat-sidebar vc-scroll" aria-label="Component Library Tree" data-testid="pick-accordion-tree">
            {/* Root: All Devices */}
            <button
              type="button"
              className={`vc-tree-root-btn ${treeFilter === 'all' ? 'active' : ''}`}
              onClick={() => setTreeFilter('all')}
              data-testid="pick-cat-all"
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <Sparkles size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                <span>{t.categories.all}</span>
              </span>
              <span className="vc-cat-count eng-ltr">{treeCounts.all ?? libraryCatalog.length}</span>
            </button>

            <div className="vc-tree-divider" />

            {/* 6 Collapsible Domain Branches (All parts accessible; relevant sub-track branch ordered first & open) */}
            <div className="vc-tree-branches">
              {orderedDomainTree.map((branch) => {
                const isExpanded = expandedDomains[branch.id];
                const isDomainActive = treeFilter === branch.filterId;
                const hasActiveChild = branch.children.some((c) => c.id === treeFilter);
                const count = treeCounts[branch.filterId] ?? 0;
                const hasChildren = branch.children.length > 0;

                return (
                  <div
                    key={branch.id}
                    className={`vc-tree-branch ${isExpanded ? 'expanded' : ''} ${
                      isDomainActive || hasActiveChild ? 'has-active' : ''
                    }`}
                  >
                    <div
                      className={`vc-tree-branch-row ${isDomainActive ? 'active' : ''}`}
                      onClick={() => handleSelectDomain(branch)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectDomain(branch);
                        }
                      }}
                      data-testid={branch.testId}
                    >
                      {hasChildren ? (
                        <button
                          type="button"
                          className="vc-tree-chevron-btn"
                          onClick={(e) => handleToggleDomainExpand(branch.id, e)}
                          aria-label={isExpanded ? 'Collapse' : 'Expand'}
                          aria-expanded={isExpanded}
                          data-testid={`pick-expand-${branch.id}`}
                        >
                          {isExpanded ? (
                            <ChevronDown size={13} />
                          ) : lang === 'fa' ? (
                            <ChevronLeft size={13} />
                          ) : (
                            <ChevronRight size={13} />
                          )}
                        </button>
                      ) : (
                        <span className="vc-tree-chevron-spacer" aria-hidden="true" />
                      )}

                      {renderDomainIcon(branch.icon, branch.accent)}

                      <span className="vc-tree-branch-label">
                        {lang === 'fa' ? branch.labelFa : branch.labelEn}
                      </span>

                      <span className="vc-cat-count eng-ltr">{count}</span>
                    </div>

                    {hasChildren && isExpanded && (
                      <div className="vc-tree-children">
                        {branch.children.map((child) => {
                          const childActive = treeFilter === child.id;
                          const childCount = treeCounts[child.id] ?? 0;
                          return (
                            <button
                              key={child.id}
                              type="button"
                              className={`vc-tree-child-btn ${childActive ? 'active' : ''}`}
                              onClick={() => handleSelectSubNode(child.id)}
                              data-testid={child.testId}
                            >
                              <span className="vc-tree-child-dot" style={{ backgroundColor: branch.accent }} />
                              <span className="vc-tree-child-label">
                                {lang === 'fa' ? child.labelFa : child.labelEn}
                              </span>
                              <span className="vc-cat-count eng-ltr">{childCount}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>

          {/* CENTER COLUMN: CLEAN SEARCH + REAL-DATASHEET COMMERCIAL DEVICE TABLE */}
          <div className="vc-results-pane">
            <div className="vc-search-bar">
              <div className="vc-search-input-wrap">
                <Search size={15} className="vc-search-icon" />
                <input
                  ref={searchInputRef}
                  type="text"
                  className="vc-search-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.pickSearchPlaceholder}
                  data-testid="pick-search-input"
                />
                {query && (
                  <button
                    type="button"
                    className="vc-btn vc-btn-icon"
                    style={{ position: 'absolute', insetInlineEnd: 6, width: 24, height: 24 }}
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            <div className="vc-results-table-wrap vc-scroll">
              {filteredDevices.length === 0 ? (
                <div
                  style={{
                    padding: 32,
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                    fontSize: 13,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <span>
                    {treeFilter === 'domain:blackbox' ? t.bbxEmptyLibrary : t.pickNoResults}
                  </span>
                  {treeFilter === 'domain:blackbox' && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                      <button
                        type="button"
                        className="vc-btn vc-btn-primary"
                        style={{ height: 34, paddingInline: 14 }}
                        onClick={() => openBlackBoxModal()}
                        data-testid="pick-bbx-empty-cta"
                      >
                        <PackagePlus size={14} />
                        <span>
                          {lang === 'fa'
                            ? 'بسته‌بندی مدار فعلی به بلک‌باکس'
                            : 'Package Current Circuit as Black Box'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="vc-btn vc-btn-surface"
                        style={{ height: 34, paddingInline: 14 }}
                        onClick={() => void handleImportBlackBoxFile()}
                        data-testid="pick-bbx-empty-import-btn"
                      >
                        <Upload size={14} />
                        <span>{t.bbxImportFileBtn}</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <table className="vc-table">
                  <thead>
                    <tr>
                      <th style={{ width: '36%' }}>{t.pickColumnPart}</th>
                      <th style={{ width: '18%' }}>{t.pickColumnPackage}</th>
                      <th style={{ width: '46%' }}>{t.pickColumnDescription}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDevices.map((dev) => {
                      const isSel = selectedDevice?.id === dev.id;
                      const isSavedPart = isUserSavedPartId(dev.id);
                      const isPicked = pickedDeviceIds.includes(
                        dev.userSavedBaseCatalogId ?? dev.id
                      );
                      const isBlank = isCustomBlankCatalogId(dev.id);
                      const commercialList =
                        isBlank || isSavedPart ? [] : getCommercialVariants(dev.id);
                      const hasCommercial = commercialList.length > 0;
                      const isRowExpanded = hasCommercial && expandedFormId === dev.id;

                      return (
                        <React.Fragment key={dev.id}>
                          <tr
                            className={`${isSel ? 'selected' : ''} ${isBlank ? 'vc-row-custom-blank' : ''} ${isRowExpanded ? 'vc-row-mpn-open' : ''}`.trim()}
                            onClick={() => {
                              const switchingRow = selectedId !== dev.id;
                              setSelectedId(dev.id);
                              if (switchingRow) {
                                setSelectedVariantId(null);
                              }
                              if (hasCommercial) {
                                setExpandedFormId((cur) =>
                                  cur === dev.id && !switchingRow ? null : dev.id
                                );
                              } else {
                                setExpandedFormId(null);
                              }
                            }}
                            onDoubleClick={() => handlePlaceDevice(dev)}
                            data-testid={`pick-row-${dev.id}`}
                          >
                            <td>
                              <div className="vc-part-cell">
                                <div className="vc-part-primary">
                                  {hasCommercial && (
                                    <span
                                      className="vc-part-expand-chevron"
                                      aria-hidden="true"
                                      data-testid={`pick-mpn-chevron-${dev.id}`}
                                    >
                                      {isRowExpanded ? (
                                        <ChevronDown size={13} />
                                      ) : lang === 'fa' ? (
                                        <ChevronLeft size={13} />
                                      ) : (
                                        <ChevronRight size={13} />
                                      )}
                                    </span>
                                  )}
                                  <span>
                                    <MathText text={getCatalogShortName(dev, lang)} />
                                  </span>
                                  {isSavedPart && (
                                    <span
                                      className="vc-saved-part-pill"
                                      data-testid={`pick-saved-badge-${dev.id}`}
                                    >
                                      {lang === 'fa' ? 'ذخیره‌شده' : 'Saved'}
                                    </span>
                                  )}
                                  {hasCommercial && (
                                    <span className="vc-mpn-count-pill eng-ltr">
                                      {commercialList.length}
                                    </span>
                                  )}
                                  {isPicked && (
                                    <Check
                                      size={12}
                                      style={{ color: 'var(--emerald)', flexShrink: 0 }}
                                    />
                                  )}
                                </div>
                              </div>
                            </td>
                            <td>
                              <span
                                className="eng-ltr"
                                style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}
                              >
                                {dev.packageName}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                                <div className="vc-table-desc">
                                  <MathText
                                    text={
                                      lang === 'fa'
                                        ? dev.engineeringPointFa ?? dev.descriptionFa
                                        : dev.engineeringPointEn ?? dev.descriptionEn
                                    }
                                  />
                                </div>
                                {isBlackBoxCatalogId(dev.id) && (
                                  <button
                                    type="button"
                                    className="vc-btn vc-btn-surface"
                                    style={{ height: 24, paddingInline: 7, fontSize: 10, flexShrink: 0 }}
                                    onClick={(e) => handleDownloadBlackBox(dev.id, e)}
                                    title={t.bbxExportFileBtn}
                                    data-testid={`pick-bbx-row-download-${dev.id}`}
                                  >
                                    <Download size={11} />
                                    <span className="eng-ltr">.vcbbx</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>

                          {/* EXPANDED 5 FAMOUS COMMERCIAL MANUFACTURER SERIAL NUMBERS (NAME ONLY — ZERO EXTRA PROSE) */}
                          {isRowExpanded && (
                            <tr
                              className="vc-mpn-drawer-row"
                              data-testid={`pick-mpn-list-${dev.id}`}
                            >
                              <td colSpan={3} className="vc-mpn-drawer-cell">
                                <div className="vc-mpn-list" dir="ltr">
                                  {commercialList.map((variant) => {
                                    const isVarSel =
                                      isSel && selectedVariantId === variant.id;
                                    return (
                                      <button
                                        key={variant.id}
                                        type="button"
                                        className={`vc-mpn-item ${isVarSel ? 'selected' : ''}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedId(dev.id);
                                          setSelectedVariantId(variant.id);
                                        }}
                                        onDoubleClick={(e) => {
                                          e.stopPropagation();
                                          handlePlaceDevice(dev, variant);
                                        }}
                                        data-testid={`pick-mpn-item-${variant.id}`}
                                      >
                                        <span className="vc-mpn-name eng-ltr">{variant.mpn}</span>
                                        {isVarSel && (
                                          <Check
                                            size={12}
                                            style={{ color: 'var(--accent)', flexShrink: 0 }}
                                          />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* END COLUMN: CLEAN DUAL PREVIEW PANEL (IEEE 2D SCHEMATIC + 2D/3D PHYSICAL PREVIEW ONLY) */}
          <aside className="vc-preview-col vc-scroll" aria-label="Component Previews">
            {selectedDevice && (
              <>
                {/* 1. IEEE 2D Schematic Symbol Card */}
                <div className="vc-preview-box">
                  <div className="vc-preview-box-header">
                    <span>{t.pickSchematicPreview}</span>
                    <span className="vc-badge vc-badge-accent eng-ltr">
                      {effectiveDisplayValue}
                    </span>
                  </div>
                  <div className="vc-preview-stage">
                    <SchematicSymbol
                      symbolId={selectedDevice.schematicSymbolId}
                      valueLabel={effectiveDisplayValue}
                      partLabel={effectivePartLabel}
                      ledColor={selectedDevice.defaultParams15.ledColor}
                    />
                  </div>
                </div>

                {/* 2. Physical Pinout 2D / Interactive 3D GLB Card */}
                <div className="vc-preview-box" style={{ position: 'relative' }}>
                  <div className="vc-preview-box-header">
                    <span className="vc-preview-box-title">{t.pickPhysicalPreview}</span>
                    <div className="vc-seg" dir="ltr" style={{ flexShrink: 0 }}>
                      <button
                        type="button"
                        className={`vc-seg-btn ${previewMode === '2d' ? 'active' : ''}`}
                        onClick={() => setPreviewMode('2d')}
                        data-testid="pick-preview-2d-btn"
                      >
                        2D
                      </button>
                      <button
                        type="button"
                        className={`vc-seg-btn ${previewMode === '3d' ? 'active' : ''}`}
                        onClick={() => setPreviewMode('3d')}
                        data-testid="pick-preview-3d-btn"
                      >
                        3D
                      </button>
                    </div>
                  </div>
                  <div className="vc-preview-stage">
                    {previewMode === '2d' ? (
                      <PhysicalPreview
                        device={selectedDevice}
                        overrideOhms={
                          selectedDevice.category === 'resistors'
                            ? typeof selectedSavedPart?.numericValue === 'number'
                              ? selectedSavedPart.numericValue
                              : typeof selectedVariant?.numericValue === 'number'
                                ? selectedVariant.numericValue
                                : undefined
                            : undefined
                        }
                        overrideBandCount={
                          selectedDevice.category === 'resistors' &&
                          Boolean(selectedDevice.assetContract.colorBandMeshName)
                            ? selectedDevice.defaultBandCount
                            : undefined
                        }
                      />
                    ) : (
                      <Model3DPreviewCanvas
                        catalogId={selectedSavedPart ? selectedSavedPart.baseCatalogId : selectedDevice.id}
                        partNumber={effectivePartLabel}
                        theme={theme}
                      />
                    )}
                  </div>
                </div>
              </>
            )}
          </aside>
        </div>

        {/* MODAL FOOTER */}
        <div className="vc-modal-footer">
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{t.pickKeyboardHint}</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {selectedDevice && isBlackBoxCatalogId(selectedDevice.id) && (
              <>
                <button
                  type="button"
                  className="vc-btn vc-btn-surface"
                  onClick={() => handleDownloadBlackBox(selectedDevice.id)}
                  data-testid="pick-bbx-download-btn"
                >
                  <Download size={13} />
                  <span>{t.bbxExportFileBtn}</span>
                </button>
                <button
                  type="button"
                  className="vc-btn vc-btn-danger"
                  onClick={() => {
                    deleteBlackBoxDefinition(selectedDevice.id);
                  }}
                  data-testid="pick-bbx-delete-btn"
                >
                  <Trash2 size={13} />
                  <span>{t.bbxDeleteBtn}</span>
                </button>
              </>
            )}
            {selectedSavedPart && (
              <button
                type="button"
                className="vc-btn vc-btn-danger"
                onClick={() => deleteUserCustomPart(selectedSavedPart.id)}
                data-testid="pick-saved-part-delete-btn"
              >
                <Trash2 size={13} />
                <span>{lang === 'fa' ? 'حذف قطعه ذخیره‌شده' : 'Delete Saved Part'}</span>
              </button>
            )}
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              disabled={!selectedDevice}
              onClick={handleOpenSelectedDatasheet}
              data-testid="pick-open-full-datasheet-btn"
            >
              <FileText size={14} />
              <span>{t.dsFullPageBadge}</span>
            </button>
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              disabled={!selectedDevice || isSelectedPicked}
              onClick={() =>
                selectedDevice &&
                addPickedDevice(selectedSavedPart ? selectedSavedPart.baseCatalogId : selectedDevice.id)
              }
              data-testid="pick-add-list-btn"
            >
              <Plus size={14} />
              <span>{t.pickAddToList}</span>
            </button>
            <button
              type="button"
              className="vc-btn vc-btn-primary"
              disabled={!canPlaceSelected}
              onClick={() => selectedDevice && handlePlaceDevice(selectedDevice, selectedVariant)}
              data-testid="pick-place-now-btn"
            >
              <Check size={14} />
              <span>{t.pickAndPlaceNow}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
