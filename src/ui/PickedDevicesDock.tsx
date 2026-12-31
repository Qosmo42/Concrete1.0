/**
 * CircuitLoft — Phase 38 CST-Styled 2-Tab Picked Devices & Lightweight Circuit Tree Dock
 *
 * Tab 1 (Default — `Picked` / `قطعات انتخاب‌شده`):
 *   Preserves picked-parts list, category accent bars, schematic thumbs, and collapsible Quick Starters.
 * Tab 2 (`Circuit Tree` / `درخت مدار`):
 *   Lightweight, electronics-only hierarchical navigator with live `<Filter>` search across:
 *   Breadboards, Components (with burnout dot + double-click macro zoom), Instruments (click to Focus-Lock),
 *   Wires, and Electrical Nets (with live MNA node voltages). Zero EM/Mesh/Farfield clutter.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Cable,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cpu,
  FolderTree,
  Gauge,
  Layers,
  Monitor,
  Plus,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { NetMembership } from '../core/netlist';
import { getCatalogDevice, isIotCategory, type DeviceCategory } from '../core/catalog';
import { WIRE_COLORS } from '../core/types';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import { SchematicSymbol } from './SchematicSymbols';

type DockTab = 'picked' | 'tree';
type TreeBranchKey = 'modules' | 'components' | 'instruments' | 'wires' | 'nets';

function getCategoryAccent(cat: DeviceCategory): string {
  if (cat === 'logic') return '#a78bfa';
  if (cat === 'scene-objects') return '#ec4899';
  if (isIotCategory(cat)) return '#10b981';
  if (cat === 'instruments') return '#34d399';
  if (cat === 'structure') return '#94a3b8';
  if (cat === 'diodes' || cat === 'transistors') return '#f59e0b';
  return '#38bdf8';
}

function formatNodeVoltage(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '—';
  if (Math.abs(v) < 0.005) return '0.00 V';
  if (Math.abs(v) < 1) return `${(v * 1000).toFixed(0)} mV`;
  return `${v.toFixed(2)} V`;
}

/** Isolated leaf that subscribes to live MNA node voltages ONLY while Circuit Tree -> Nets is open */
const CircuitTreeNetsList: React.FC<{
  nets: NetMembership[];
  emptyText: string;
}> = React.memo(({ nets, emptyText }) => {
  const nodeVoltagesV = useStudioStore((s) => s.simResult.nodeVoltagesV);
  const setSelection = useStudioStore((s) => s.setSelection);

  if (nets.length === 0) {
    return <div className="vc-tree-empty">{emptyText}</div>;
  }

  return (
    <>
      {nets.map((net) => {
        const v = nodeVoltagesV[net.netId];
        return (
          <button
            key={net.netId}
            type="button"
            className="vc-tree-item"
            onClick={() => {
              if (net.pinRefs[0]) {
                setSelection({ kind: 'component', id: net.pinRefs[0].componentId });
              } else if (net.wireIds[0]) {
                setSelection({ kind: 'wire', id: net.wireIds[0] });
              }
            }}
            data-testid={`tree-net-${net.netId}`}
          >
            <span className="vc-tree-item-title eng-ltr">{net.netId}</span>
            <span className="vc-tree-net-v eng-ltr">{formatNodeVoltage(v)}</span>
          </button>
        );
      })}
    </>
  );
});

/** Mounted ONLY when Tab 2 (`Circuit Tree`) is active so the default Picked tab never subscribes to components/netlist/simResult */
const CircuitTreeTab: React.FC = React.memo(() => {
  const [treeFilter, setTreeFilter] = useState('');
  const [expanded, setExpanded] = useState<Record<TreeBranchKey, boolean>>({
    modules: true,
    components: true,
    instruments: true,
    wires: false,
    nets: true,
  });

  const lang = useStudioStore((s) => s.lang);
  const modules = useStudioStore((s) => s.modules);
  const components = useStudioStore((s) => s.components);
  const instruments = useStudioStore((s) => s.instruments);
  const wires = useStudioStore((s) => s.wires);
  const selection = useStudioStore((s) => s.selection);
  const netlist = useStudioStore((s) => s.netlist);

  const setSelection = useStudioStore((s) => s.setSelection);
  const setFocusedInstrument = useStudioStore((s) => s.setFocusedInstrument);
  const issueCameraCommand = useStudioStore((s) => s.issueCameraCommand);
  const openContextMenu = useStudioStore((s) => s.openContextMenu);

  const t = getTranslations(lang);

  const activeNets = useMemo(() => {
    return Object.values(netlist.netMembers)
      .filter((m) => m.pinRefs.length > 0 || m.wireIds.length > 0 || m.probeRefs.length > 0)
      .sort((a, b) => a.netId.localeCompare(b.netId));
  }, [netlist.netMembers]);

  const q = treeFilter.trim().toLowerCase();

  const filteredModules = useMemo(() => {
    if (!q) return modules;
    return modules.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        m.catalogId.toLowerCase().includes(q) ||
        'breadboard mb-102 بردبورد'.includes(q)
    );
  }, [modules, q]);

  const filteredComponents = useMemo(() => {
    if (!q) return components;
    return components.filter((c) => {
      const dev = getCatalogDevice(c.catalogId);
      return (
        c.designator.toLowerCase().includes(q) ||
        (c.value ?? '').toLowerCase().includes(q) ||
        c.catalogId.toLowerCase().includes(q) ||
        (dev?.partNumber.toLowerCase().includes(q) ?? false) ||
        (dev?.nameEn.toLowerCase().includes(q) ?? false) ||
        (dev?.nameFa.toLowerCase().includes(q) ?? false)
      );
    });
  }, [components, q]);

  const filteredInstruments = useMemo(() => {
    if (!q) return instruments;
    return instruments.filter((inst) => {
      const dev = getCatalogDevice(inst.catalogId);
      return (
        inst.catalogId.toLowerCase().includes(q) ||
        (dev?.partNumber.toLowerCase().includes(q) ?? false) ||
        (dev?.nameEn.toLowerCase().includes(q) ?? false) ||
        (dev?.nameFa.toLowerCase().includes(q) ?? false)
      );
    });
  }, [instruments, q]);

  const filteredWires = useMemo(() => {
    if (!q) return wires;
    return wires.filter(
      (w) =>
        w.id.toLowerCase().includes(q) ||
        w.start.holeId.toLowerCase().includes(q) ||
        w.end.holeId.toLowerCase().includes(q) ||
        w.color.toLowerCase().includes(q) ||
        (netlist.wireToNet[w.id]?.toLowerCase().includes(q) ?? false)
    );
  }, [wires, q, netlist.wireToNet]);

  const filteredNets = useMemo(() => {
    if (!q) return activeNets;
    return activeNets.filter(
      (n) =>
        n.netId.toLowerCase().includes(q) ||
        n.pinRefs.some((p) => p.designator.toLowerCase().includes(q))
    );
  }, [activeNets, q]);

  const toggleBranch = (key: TreeBranchKey) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const BranchChevron = lang === 'fa' ? ChevronLeft : ChevronRight;
  const isCircuitCompletelyEmpty =
    !q &&
    modules.length === 0 &&
    components.length === 0 &&
    instruments.length === 0 &&
    wires.length === 0 &&
    activeNets.length === 0;

  return (
    <div className="vc-tree-panel" data-testid="circuit-tree-panel">
      <div className="vc-tree-filter-bar">
        <Search size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
        <input
          type="text"
          className="vc-tree-filter-input"
          placeholder={t.treeFilterPlaceholder}
          value={treeFilter}
          onChange={(e) => setTreeFilter(e.target.value)}
          data-testid="circuit-tree-filter"
        />
        {treeFilter && (
          <button
            type="button"
            className="vc-tree-filter-clear"
            onClick={() => setTreeFilter('')}
            aria-label="Clear filter"
          >
            <X size={11} />
          </button>
        )}
      </div>

      {isCircuitCompletelyEmpty ? (
        <div className="vc-tree-empty-card" data-testid="circuit-tree-empty-state">
          <FolderTree size={18} style={{ color: 'var(--text-muted)' }} />
          <div className="vc-tree-empty-title">
            {lang === 'fa' ? 'هنوز مداری ساخته نشده' : 'No active circuit yet'}
          </div>
          <div className="vc-tree-empty-desc">
            {lang === 'fa'
              ? 'یک بردبورد قرار دهید یا یکی از مدارهای آماده را باز کنید تا قطعات و گره‌های زنده اینجا نمایش داده شوند.'
              : 'Place a breadboard or load a starter circuit to inspect live components, wires, and electrical nets.'}
          </div>
        </div>
      ) : (
      <div className="vc-tree-body vc-scroll">
        {/* Branch 1: Breadboards */}
        <div className="vc-tree-branch">
          <button
            type="button"
            className="vc-tree-branch-head"
            onClick={() => toggleBranch('modules')}
            aria-expanded={expanded.modules}
            data-testid="tree-branch-modules"
          >
            {expanded.modules ? <ChevronDown size={12} /> : <BranchChevron size={12} />}
            <Layers size={12} style={{ color: '#94a3b8' }} />
            <span className="vc-tree-branch-label">{t.treeBreadboards}</span>
            <span className="vc-tree-branch-count eng-ltr">{filteredModules.length}</span>
          </button>
          {expanded.modules && (
            <div className="vc-tree-children">
              {filteredModules.length === 0 ? (
                <div className="vc-tree-empty">{t.treeEmptyBranch}</div>
              ) : (
                filteredModules.map((mod, idx) => {
                  const isSel = selection?.kind === 'module' && selection.id === mod.id;
                  const dev = getCatalogDevice(mod.catalogId);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      className={`vc-tree-item ${isSel ? 'active' : ''}`}
                      onClick={() => {
                        setSelection({ kind: 'module', id: mod.id });
                        issueCameraCommand('macro', mod.id);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          target: { kind: 'module', id: mod.id },
                        });
                      }}
                      data-testid={`tree-mod-${mod.id}`}
                    >
                      <span className="vc-tree-item-title eng-ltr">
                        BB{idx + 1} · {dev?.partNumber ?? mod.catalogId}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Branch 2: Circuit Components */}
        <div className="vc-tree-branch">
          <button
            type="button"
            className="vc-tree-branch-head"
            onClick={() => toggleBranch('components')}
            aria-expanded={expanded.components}
            data-testid="tree-branch-components"
          >
            {expanded.components ? <ChevronDown size={12} /> : <BranchChevron size={12} />}
            <Cpu size={12} style={{ color: '#38bdf8' }} />
            <span className="vc-tree-branch-label">{t.treeComponents}</span>
            <span className="vc-tree-branch-count eng-ltr">{filteredComponents.length}</span>
          </button>
          {expanded.components && (
            <div className="vc-tree-children">
              {filteredComponents.length === 0 ? (
                <div className="vc-tree-empty">{t.treeEmptyBranch}</div>
              ) : (
                filteredComponents.map((comp) => {
                  const isSel = selection?.kind === 'component' && selection.id === comp.id;
                  const dev = getCatalogDevice(comp.catalogId);
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      className={`vc-tree-item ${isSel ? 'active' : ''}`}
                      onClick={() => setSelection({ kind: 'component', id: comp.id })}
                      onDoubleClick={() => {
                        setSelection({ kind: 'component', id: comp.id });
                        issueCameraCommand('macro', comp.id);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          target: { kind: 'component', id: comp.id },
                        });
                      }}
                      title={
                        lang === 'fa'
                          ? 'کلیک: انتخاب • دبل‌کلیک: زوم ماکرو • کلیک راست: منو'
                          : 'Click: Select • Double-click: Macro Zoom • Right-click: Menu'
                      }
                      data-testid={`tree-comp-${comp.designator}`}
                    >
                      <span className="vc-tree-item-title eng-ltr">
                        {comp.designator}
                        {comp.value ? ` · ${comp.value}` : dev ? ` · ${dev.partNumber}` : ''}
                      </span>
                      {comp.burnedOut && (
                        <span
                          className="vc-tree-burn-dot"
                          title={lang === 'fa' ? 'سوخته' : 'Burned Out'}
                          aria-label="Burned Out"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Branch 3: Bench Instruments */}
        <div className="vc-tree-branch">
          <button
            type="button"
            className="vc-tree-branch-head"
            onClick={() => toggleBranch('instruments')}
            aria-expanded={expanded.instruments}
            data-testid="tree-branch-instruments"
          >
            {expanded.instruments ? <ChevronDown size={12} /> : <BranchChevron size={12} />}
            <Monitor size={12} style={{ color: '#34d399' }} />
            <span className="vc-tree-branch-label">{t.treeInstruments}</span>
            <span className="vc-tree-branch-count eng-ltr">{filteredInstruments.length}</span>
          </button>
          {expanded.instruments && (
            <div className="vc-tree-children">
              {filteredInstruments.length === 0 ? (
                <div className="vc-tree-empty">{t.treeEmptyBranch}</div>
              ) : (
                filteredInstruments.map((inst) => {
                  const dev = getCatalogDevice(inst.catalogId);
                  return (
                    <button
                      key={inst.id}
                      type="button"
                      className="vc-tree-item"
                      onClick={() => setFocusedInstrument(inst.id)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          target: { kind: 'instrument', id: inst.id },
                        });
                      }}
                      title={
                        lang === 'fa'
                          ? 'کلیک: فوکوس پنل جلو • کلیک راست: منو'
                          : 'Click: Focus Front Panel • Right-click: Menu'
                      }
                      data-testid={`tree-inst-${inst.catalogId}`}
                    >
                      <span className="vc-tree-item-title eng-ltr">
                        {dev?.partNumber ?? inst.catalogId}
                      </span>
                      <span className="vc-tree-item-meta">
                        {lang === 'fa' ? 'فوکوس' : 'Focus'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Branch 4: Wires */}
        <div className="vc-tree-branch">
          <button
            type="button"
            className="vc-tree-branch-head"
            onClick={() => toggleBranch('wires')}
            aria-expanded={expanded.wires}
            data-testid="tree-branch-wires"
          >
            {expanded.wires ? <ChevronDown size={12} /> : <BranchChevron size={12} />}
            <Cable size={12} style={{ color: '#fbbf24' }} />
            <span className="vc-tree-branch-label">{t.treeWires}</span>
            <span className="vc-tree-branch-count eng-ltr">{filteredWires.length}</span>
          </button>
          {expanded.wires && (
            <div className="vc-tree-children">
              {filteredWires.length === 0 ? (
                <div className="vc-tree-empty">{t.treeEmptyBranch}</div>
              ) : (
                filteredWires.map((w, idx) => {
                  const isSel = selection?.kind === 'wire' && selection.id === w.id;
                  const hex = WIRE_COLORS.find((c) => c.id === w.color)?.hex ?? '#ef4444';
                  return (
                    <button
                      key={w.id}
                      type="button"
                      className={`vc-tree-item ${isSel ? 'active' : ''}`}
                      onClick={() => setSelection({ kind: 'wire', id: w.id })}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          target: { kind: 'wire', id: w.id },
                        });
                      }}
                      data-testid={`tree-wire-${idx}`}
                    >
                      <span
                        className="vc-tree-wire-dot"
                        style={{ backgroundColor: hex }}
                        aria-hidden="true"
                      />
                      <span className="vc-tree-item-title eng-ltr">
                        W{idx + 1}: {w.start.holeId} → {w.end.holeId}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Branch 5: Electrical Nets (with live MNA node voltages isolated inside CircuitTreeNetsList) */}
        <div className="vc-tree-branch">
          <button
            type="button"
            className="vc-tree-branch-head"
            onClick={() => toggleBranch('nets')}
            aria-expanded={expanded.nets}
            data-testid="tree-branch-nets"
          >
            {expanded.nets ? <ChevronDown size={12} /> : <BranchChevron size={12} />}
            <Zap size={12} style={{ color: '#f59e0b' }} />
            <span className="vc-tree-branch-label">{t.treeNets}</span>
            <span className="vc-tree-branch-count eng-ltr">{filteredNets.length}</span>
          </button>
          {expanded.nets && (
            <div className="vc-tree-children">
              <CircuitTreeNetsList nets={filteredNets} emptyText={t.treeEmptyBranch} />
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
});

export const PickedDevicesDock: React.FC = React.memo(() => {
  const [collapsed, setCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 960 : false
  );
  const autoCollapsedByViewportRef = useRef(
    typeof window !== 'undefined' ? window.innerWidth <= 960 : false
  );
  const [dockTab, setDockTab] = useState<DockTab>('picked');

  // Auto-collapse dock when resizing onto narrow/tablet viewports so center HUDs never collide,
  // and restore automatically when returning to desktop width if it was viewport-collapsed.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      if (window.innerWidth <= 960) {
        setCollapsed((prev) => {
          if (!prev) autoCollapsedByViewportRef.current = true;
          return true;
        });
      } else if (autoCollapsedByViewportRef.current) {
        autoCollapsedByViewportRef.current = false;
        setCollapsed(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const lang = useStudioStore((s) => s.lang);
  const pickedDeviceIds = useStudioStore((s) => s.pickedDeviceIds);
  const activeTool = useStudioStore((s) => s.activeTool);
  const placingCatalogId = useStudioStore((s) => s.placingCatalogId);
  const focusedInstrumentId = useStudioStore((s) => s.focusedInstrumentId);
  const activeLabId = useStudioStore((s) => s.activeLabId);
  const totalTreeEntities = useStudioStore(
    (s) => s.modules.length + s.components.length + s.instruments.length + s.wires.length
  );
  const benchHasItems = useStudioStore(
    (s) =>
      s.modules.length > 0 ||
      s.components.length > 0 ||
      s.instruments.length > 0 ||
      s.sceneObjects.length > 0
  );

  const startPlacingDevice = useStudioStore((s) => s.startPlacingDevice);
  const removePickedDevice = useStudioStore((s) => s.removePickedDevice);
  const setPickModalOpen = useStudioStore((s) => s.setPickModalOpen);

  const [startersOpen, setStartersOpen] = useState(!benchHasItems);
  const prevBenchHasItemsRef = useRef(benchHasItems);
  const prevActiveLabIdRef = useRef<string | null>(activeLabId);

  // Auto-collapse Quick Starters once the bench gets populated; auto-open when cleared
  useEffect(() => {
    if (prevBenchHasItemsRef.current !== benchHasItems) {
      setStartersOpen(!benchHasItems);
      prevBenchHasItemsRef.current = benchHasItems;
    }
  }, [benchHasItems]);

  // Auto-collapse sidebar on compact viewports (<= 1400px) when launching a curated Lab
  // so the Lab Task drawer + sidebar never bury the 3D workbench and PSU.
  useEffect(() => {
    const prevLab = prevActiveLabIdRef.current;
    prevActiveLabIdRef.current = activeLabId;
    if (activeLabId && activeLabId !== prevLab && typeof window !== 'undefined' && window.innerWidth <= 1400) {
      setCollapsed(true);
    }
  }, [activeLabId]);

  // Keep Instrument front panels completely unobstructed during Focus-Lock
  if (focusedInstrumentId) return null;

  const t = getTranslations(lang);
  const isRtl = lang === 'fa';

  const starters = [
    { id: 'bb-830', label: t.pickedStarterBb830, code: 'MB-102', icon: <Layers size={14} /> },
    { id: 'bb-core-630', label: t.pickedStarterCore630, code: '630 pts', icon: <Layers size={14} /> },
    { id: 'bb-power-rail', label: t.pickedStarterPowerRail, code: '+/-', icon: <Sparkles size={14} /> },
    { id: 'arduino-uno-r3', label: t.pickedStarterArduino, code: 'UNO R3', icon: <Cpu size={14} style={{ color: '#06b6d4' }} /> },
    { id: 'esp32-devkit-v1', label: t.pickedStarterEsp32, code: 'ESP32', icon: <Cpu size={14} style={{ color: '#38bdf8' }} /> },
    { id: 'inst-matrix-psu', label: t.pickedStarterPsu, code: 'DC PSU', icon: <Zap size={14} style={{ color: '#34d399' }} /> },
    { id: 'inst-aps-500x', label: t.pickedStarterAc, code: 'AC 500X', icon: <Activity size={14} style={{ color: '#38bdf8' }} /> },
    { id: 'inst-rigol-ds1054z', label: t.pickedStarterRigol, code: 'DS1054Z', icon: <Monitor size={14} /> },
    { id: 'inst-rolls-mu118', label: t.pickedStarterDmm, code: 'MU118', icon: <Gauge size={14} style={{ color: '#facc15' }} /> },
  ];

  const CollapseIcon = collapsed
    ? isRtl
      ? ChevronLeft
      : ChevronRight
    : isRtl
      ? ChevronRight
      : ChevronLeft;

  if (collapsed) {
    return (
      <aside className="vc-dock collapsed vc-glass" aria-label={t.pickedDockTitle}>
        <div
          className="vc-dock-header"
          style={{ justifyContent: 'center', borderBottom: 'none', padding: 6 }}
        >
          <button
            type="button"
            className="vc-btn vc-btn-icon"
            onClick={() => {
              autoCollapsedByViewportRef.current = false;
              setCollapsed(false);
            }}
            title={t.pickedDockTitle}
            aria-label={t.pickedDockTitle}
          >
            <CollapseIcon size={16} />
          </button>
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
            paddingBottom: 8,
          }}
        >
          <button
            type="button"
            className="vc-btn vc-btn-icon vc-btn-primary"
            onClick={() => setPickModalOpen(true)}
            title={t.toolPickDevices}
          >
            <Plus size={15} />
          </button>
          <span className="vc-badge eng-ltr">{pickedDeviceIds.length}</span>
        </div>
      </aside>
    );
  }

  return (
    <aside
      className="vc-dock vc-cst-dock vc-glass"
      aria-label={t.pickedDockTitle}
      data-testid="picked-devices-dock"
    >
      {/* CST-Style Panel Header with 2-Tab Switcher (Picked | Circuit Tree) */}
      <div className="vc-dock-header vc-cst-dock-header">
        <div className="vc-dock-tabs" role="tablist" aria-label="Side Panel Mode">
          <button
            type="button"
            role="tab"
            aria-selected={dockTab === 'picked'}
            className={`vc-dock-tab ${dockTab === 'picked' ? 'active' : ''}`}
            onClick={() => setDockTab('picked')}
            data-testid="dock-tab-picked"
          >
            <Cpu size={12} />
            <span>{t.dockTabPicked}</span>
            <span className="vc-dock-tab-count eng-ltr">{pickedDeviceIds.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={dockTab === 'tree'}
            className={`vc-dock-tab ${dockTab === 'tree' ? 'active' : ''}`}
            onClick={() => setDockTab('tree')}
            data-testid="dock-tab-tree"
          >
            <FolderTree size={12} />
            <span>{t.dockTabTree}</span>
            <span className="vc-dock-tab-count eng-ltr">{totalTreeEntities}</span>
          </button>
        </div>

        <button
          type="button"
          className="vc-btn vc-btn-icon"
          style={{ width: 24, height: 24, flexShrink: 0 }}
          onClick={() => {
            autoCollapsedByViewportRef.current = false;
            setCollapsed(true);
          }}
          title="Collapse"
          aria-label="Collapse"
        >
          <CollapseIcon size={14} />
        </button>
      </div>

      {/* ==================== TAB 1: PICKED DEVICES & QUICK STARTERS ==================== */}
      {dockTab === 'picked' ? (
        <>
          <div className="vc-dock-body-wrap">
            <div className="vc-dock-body vc-scroll">
              {pickedDeviceIds.length === 0 ? (
                benchHasItems ? (
                  <div
                    style={{
                      padding: '8px 9px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '11px',
                      lineHeight: 1.5,
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {t.pickedDockEmpty}
                  </div>
                ) : null
              ) : (
              pickedDeviceIds.map((catalogId) => {
                const dev = getCatalogDevice(catalogId);
                if (!dev) return null;
                const isActive = activeTool === 'place' && placingCatalogId === catalogId;
                const accentColor = getCategoryAccent(dev.category);

                return (
                  <div
                    key={catalogId}
                    role="button"
                    tabIndex={0}
                    className={`vc-picked-item ${isActive ? 'active' : ''}`}
                    onClick={() => startPlacingDevice(catalogId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        startPlacingDevice(catalogId);
                      }
                    }}
                    data-testid={`picked-device-${catalogId}`}
                  >
                    <span
                      className="vc-picked-item-accent"
                      style={{ backgroundColor: accentColor }}
                      aria-hidden="true"
                    />
                    <div className="vc-picked-thumb">
                      <SchematicSymbol symbolId={dev.schematicSymbolId} compact />
                    </div>
                    <div className="vc-picked-meta">
                      <span className="vc-picked-code eng-ltr">{dev.partNumber}</span>
                      <span className="vc-picked-name">
                        {lang === 'fa' ? dev.nameFa : dev.nameEn}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="vc-picked-remove"
                      onClick={(e) => {
                        e.stopPropagation();
                        removePickedDevice(catalogId);
                      }}
                      title="Remove"
                      aria-label={`Remove ${dev.partNumber}`}
                    >
                      <X size={13} />
                    </button>
                  </div>
                );
              })
            )}

            {/* Collapsible Quick Starters Accordion */}
            <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 5 }}>
              <button
                type="button"
                className="vc-dock-accordion-btn"
                onClick={() => setStartersOpen((v) => !v)}
                aria-expanded={startersOpen}
                data-testid="quick-starters-toggle"
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Sparkles size={12} style={{ color: 'var(--accent)' }} />
                  <span>{t.pickedQuickStarters}</span>
                </span>
                {startersOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>

              {startersOpen && (
                <div className="vc-starter-grid">
                  {starters.map((s) => {
                    const isActive = activeTool === 'place' && placingCatalogId === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className={`vc-starter-btn ${isActive ? 'vc-btn-active' : ''}`}
                        onClick={() => startPlacingDevice(s.id)}
                        data-testid={`quick-starter-${s.id}`}
                      >
                        <span style={{ color: 'var(--accent)', display: 'inline-flex' }}>
                          {s.icon}
                        </span>
                        <span
                          style={{
                            flex: 1,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {s.label}
                        </span>
                        <span className="vc-badge eng-ltr" style={{ fontSize: 9.5 }}>
                          {s.code}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            </div>
            <div className="vc-dock-scroll-fade" aria-hidden="true" />
          </div>

          <div className="vc-dock-footer">
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ width: '100%' }}
              onClick={() => setPickModalOpen(true)}
            >
              <Plus size={14} />
              <span>{t.pickedOpenLibrary}</span>
            </button>
          </div>
        </>
      ) : (
        /* ==================== TAB 2: LIGHTWEIGHT ELECTRONICS CIRCUIT TREE ==================== */
        <CircuitTreeTab />
      )}
    </aside>
  );
});
