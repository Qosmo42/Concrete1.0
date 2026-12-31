/**
 * CircuitLoft — Phase 45 Complete CST-Style Floating Right-Click Context Menu
 *
 * Tailored per entity type (`component`, `wire`, `module`, `instrument`, `scene-object`),
 * featuring inline quick controls (switches, 4-bit DIP, LED/7-Seg/wire/scene-object colors,
 * breadboard power rails), live `<kbd>` shortcut badges, automatic RTL/LTR viewport clamping,
 * and strictly zero backdrop blur.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Box,
  Cable,
  Check,
  ClipboardPaste,
  Code2,
  Compass,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  Fan,
  FileText,
  Home,
  Layers,
  LayoutGrid,
  Maximize2,
  Monitor,
  MousePointer2,
  Move,
  Orbit,
  Pin,
  Radio,
  RotateCw,
  Sun,
  SunDim,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Unlink,
  Wrench,
  ZoomIn,
} from 'lucide-react';
import { getCatalogDevice, getDefaultParams15, SCENE_OBJECT_SPECS } from '../core/catalog';
import {
  computeCompanionFanPose,
  isCoolingPadCatalogId,
} from '../core/thermalCoolingPhysics';
import {
  SEVEN_SEG_COLORS,
  SEVEN_SEG_COLOR_HEX,
  type LedColorId,
  type SevenSegColorId,
} from '../core/contracts';
import { WIRE_COLORS } from '../core/types';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';

const MENU_EDGE_MARGIN = 8;

const LED_SWATCHES: Array<{ id: LedColorId; hex: string }> = [
  { id: 'red', hex: '#ef4444' },
  { id: 'green', hex: '#22c55e' },
  { id: 'blue', hex: '#3b82f6' },
  { id: 'yellow', hex: '#facc15' },
  { id: 'white', hex: '#f8fafc' },
];

const SCENE_OBJECT_SWATCHES = [
  '#38bdf8',
  '#f59e0b',
  '#ec4899',
  '#22c55e',
  '#94a3b8',
  '#ef4444',
  '#a855f7',
  '#f8fafc',
];

const LIGHT_COLOR_SWATCHES: Array<{ hex: string; labelFa: string; labelEn: string }> = [
  { hex: '#ffb347', labelFa: 'گرم', labelEn: 'Warm' },
  { hex: '#e0f2fe', labelFa: 'سفید', labelEn: 'White' },
  { hex: '#f87171', labelFa: 'قرمز', labelEn: 'Red' },
  { hex: '#60a5fa', labelFa: 'آبی', labelEn: 'Blue' },
];

/** Thin outer gate: ZERO subscriptions to sceneObjects/components/wires/simResult when menu is closed! */
export const ComponentContextMenu: React.FC = React.memo(() => {
  const contextMenu = useStudioStore((s) => s.contextMenu);
  if (!contextMenu) return null;
  return <ComponentContextMenuBody contextMenu={contextMenu} />;
});

const ComponentContextMenuBody: React.FC<{
  contextMenu: NonNullable<ReturnType<typeof useStudioStore.getState>['contextMenu']>;
}> = React.memo(({ contextMenu }) => {
  const lang = useStudioStore((s) => s.lang);
  const showPins = useStudioStore((s) => s.showPins);
  const viewMouseControl = useStudioStore((s) => s.viewMouseControl);
  const viewOrthographic = useStudioStore((s) => s.viewOrthographic);
  const rfWaveView = useStudioStore((s) => s.rfWaveView);
  const workbenchClipboard = useStudioStore((s) => s.workbenchClipboard);
  const components = useStudioStore((s) => s.components);
  const modules = useStudioStore((s) => s.modules);
  const instruments = useStudioStore((s) => s.instruments);
  const wires = useStudioStore((s) => s.wires);
  const sceneObjects = useStudioStore((s) => s.sceneObjects);
  const simResult = useStudioStore((s) => s.simResult);

  const closeContextMenu = useStudioStore((s) => s.closeContextMenu);
  const copySelection = useStudioStore((s) => s.copySelection);
  const pasteClipboard = useStudioStore((s) => s.pasteClipboard);
  const openDatasheetModal = useStudioStore((s) => s.openDatasheetModal);
  const openWireDatasheet = useStudioStore((s) => s.openWireDatasheet);
  const openCodeEditor = useStudioStore((s) => s.openCodeEditor);
  const repairComponent = useStudioStore((s) => s.repairComponent);
  const rotateComponent = useStudioStore((s) => s.rotateComponent);
  const rotateBenchModule = useStudioStore((s) => s.rotateBenchModule);
  const rotateInstrument = useStudioStore((s) => s.rotateInstrument);
  const updateSceneObject = useStudioStore((s) => s.updateSceneObject);
  const issueCameraCommand = useStudioStore((s) => s.issueCameraCommand);
  const setViewMouseControl = useStudioStore((s) => s.setViewMouseControl);
  const toggleViewOrthographic = useStudioStore((s) => s.toggleViewOrthographic);
  const toggleRfWaveView = useStudioStore((s) => s.toggleRfWaveView);
  const startMovingComponent = useStudioStore((s) => s.startMovingComponent);
  const startMovingEntity = useStudioStore((s) => s.startMovingEntity);
  const placeBenchComponent = useStudioStore((s) => s.placeBenchComponent);
  const toggleShowPins = useStudioStore((s) => s.toggleShowPins);
  const toggleSwitchState = useStudioStore((s) => s.toggleSwitchState);
  const updateIotConfig = useStudioStore((s) => s.updateIotConfig);
  const setLedColor = useStudioStore((s) => s.setLedColor);
  const setSevenSegColor = useStudioStore((s) => s.setSevenSegColor);
  const attachPowerRailToModule = useStudioStore((s) => s.attachPowerRailToModule);
  const detachPowerRailsFromModule = useStudioStore((s) => s.detachPowerRailsFromModule);
  const removeComponent = useStudioStore((s) => s.removeComponent);
  const removeBenchModule = useStudioStore((s) => s.removeBenchModule);
  const removeInstrument = useStudioStore((s) => s.removeInstrument);
  const removeWire = useStudioStore((s) => s.removeWire);
  const removeSceneObject = useStudioStore((s) => s.removeSceneObject);
  const setFocusedInstrument = useStudioStore((s) => s.setFocusedInstrument);
  const updateWireColor = useStudioStore((s) => s.updateWireColor);
  const updateWireStyle = useStudioStore((s) => s.updateWireStyle);
  const clearWireWaypoints = useStudioStore((s) => s.clearWireWaypoints);

  const menuRef = useRef<HTMLDivElement | null>(null);
  const sliderHistoryPushedRef = useRef(false);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 8, top: 8 });

  // Clamp floating menu strictly inside the viewport in both RTL & LTR
  useLayoutEffect(() => {
    if (!contextMenu) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const el = menuRef.current;
    const w = el ? el.offsetWidth : 186;
    const h = el ? el.offsetHeight : 240;

    const maxLeft = Math.max(MENU_EDGE_MARGIN, vw - w - MENU_EDGE_MARGIN);
    const maxTop = Math.max(MENU_EDGE_MARGIN, vh - h - MENU_EDGE_MARGIN);
    const clampedLeft = Math.max(MENU_EDGE_MARGIN, Math.min(contextMenu.x, maxLeft));
    const clampedTop = Math.max(MENU_EDGE_MARGIN, Math.min(contextMenu.y, maxTop));
    setPos({ left: clampedLeft, top: clampedTop });
  }, [contextMenu]);

  // Close on outside click, Escape, window resize, or window blur
  useEffect(() => {
    if (!contextMenu) return;

    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeContextMenu();
      }
    };
    const onResizeOrBlur = () => {
      closeContextMenu();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeContextMenu();
      }
    };

    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('resize', onResizeOrBlur);
    window.addEventListener('blur', onResizeOrBlur);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('resize', onResizeOrBlur);
      window.removeEventListener('blur', onResizeOrBlur);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu, closeContextMenu]);

  if (!contextMenu) return null;

  const t = getTranslations(lang);
  const { target } = contextMenu;

  let headerCode = '';
  let headerSub = '';
  let items: React.ReactNode = null;

  if (target.kind === 'component') {
    const comp = components.find((c) => c.id === target.id);
    if (!comp) return null;
    const device = getCatalogDevice(comp.catalogId);
    if (!device) return null;

    const params15 = comp.params15 ?? getDefaultParams15(comp.catalogId);
    const telem = simResult.components[comp.id];
    const isBurned = Boolean(comp.burnedOut || telem?.burnedOut);
    const isMcu = comp.catalogId === 'arduino-uno-r3' || comp.catalogId === 'esp32-devkit-v1';
    const isTactile = device.schematicSymbolId === 'switch-tactile';
    const isSpdt = comp.catalogId === 'sw-slide-spdt';
    const isDip4 = comp.catalogId === 'sw-dip-4';
    const isLed = device.schematicSymbolId === 'led';
    const isSevenSeg =
      comp.catalogId === 'display-7seg-5161as' || comp.catalogId === 'display-7seg-bcd4';

    const rawDip = comp.iotConfig?.dipStates;
    const dipStates: [boolean, boolean, boolean, boolean] =
      Array.isArray(rawDip) && rawDip.length === 4
        ? [Boolean(rawDip[0]), Boolean(rawDip[1]), Boolean(rawDip[2]), Boolean(rawDip[3])]
        : [false, false, false, false];
    const activeSegColor = (params15.sevenSegColor ?? 'red') as SevenSegColorId;

    headerCode = device.partNumber;
    headerSub = '';

    items = (
      <>
        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item vc-ctx-item-primary"
          onClick={() => openDatasheetModal(comp.id, 'datasheet')}
          data-testid="ctx-open-datasheet"
        >
          <FileText size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxOpenDatasheet}</span>
          <kbd className="vc-ctx-kbd eng-ltr">I</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => openDatasheetModal(comp.id, 'pinout')}
          data-testid="ctx-open-pinout"
        >
          <Pin size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxOpenPinout}</span>
          <kbd className="vc-ctx-kbd eng-ltr">N</kbd>
        </button>

        {isMcu && (
          <button
            type="button"
            role="menuitem"
            className="vc-ctx-item"
            onClick={() => {
              closeContextMenu();
              openCodeEditor(comp.id);
            }}
            data-testid="ctx-open-code"
          >
            <Code2 size={13} className="vc-ctx-ico" style={{ color: 'var(--emerald)' }} />
            <span className="vc-ctx-label">{t.ctxOpenCodeIde}</span>
            <kbd className="vc-ctx-kbd eng-ltr">C</kbd>
          </button>
        )}

        {isBurned && (
          <button
            type="button"
            role="menuitem"
            className="vc-ctx-item vc-ctx-item-warn"
            onClick={() => {
              repairComponent(comp.id);
              closeContextMenu();
            }}
            data-testid="ctx-repair"
          >
            <Wrench size={13} className="vc-ctx-ico" />
            <span className="vc-ctx-label">{t.ctxRepairPart}</span>
            <kbd className="vc-ctx-kbd eng-ltr">E</kbd>
          </button>
        )}

        {/* Quick Inline Switch / SPDT / 4-Bit DIP / LED / 7-Segment Controls */}
        {isTactile && (
          <button
            type="button"
            role="menuitem"
            className="vc-ctx-item"
            onClick={() => toggleSwitchState(comp.id)}
            data-testid="ctx-inline-switch-toggle"
          >
            {params15.switchClosed ? (
              <ToggleRight size={14} className="vc-ctx-ico" style={{ color: 'var(--emerald)' }} />
            ) : (
              <ToggleLeft size={14} className="vc-ctx-ico" />
            )}
            <span className="vc-ctx-label">
              {params15.switchClosed ? t.inspectorSwitchClosed : t.inspectorSwitchOpen}
            </span>
          </button>
        )}

        {isSpdt && (
          <div className="vc-ctx-inline-block" data-testid="ctx-inline-spdt">
            <span className="vc-ctx-inline-title">SPDT</span>
            <div className="vc-ctx-seg" dir="ltr">
              <button
                type="button"
                className={`vc-ctx-seg-btn ${!params15.switchClosed ? 'active' : ''}`}
                onClick={() => {
                  if (params15.switchClosed) toggleSwitchState(comp.id);
                }}
              >
                POS 1
              </button>
              <button
                type="button"
                className={`vc-ctx-seg-btn ${params15.switchClosed ? 'active' : ''}`}
                onClick={() => {
                  if (!params15.switchClosed) toggleSwitchState(comp.id);
                }}
              >
                POS 2
              </button>
            </div>
          </div>
        )}

        {isDip4 && (
          <div className="vc-ctx-inline-block" data-testid="ctx-inline-dip4">
            <span className="vc-ctx-inline-title">DIP</span>
            <div className="vc-ctx-dip-row" dir="ltr">
              {dipStates.map((on, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={`vc-ctx-dip-bit ${on ? 'on' : ''}`}
                  onClick={() => {
                    const next: [boolean, boolean, boolean, boolean] = [...dipStates];
                    next[idx] = !next[idx];
                    updateIotConfig(comp.id, { dipStates: next });
                  }}
                  data-testid={`ctx-inline-dip-${idx + 1}`}
                >
                  {idx + 1}:{on ? '1' : '0'}
                </button>
              ))}
            </div>
          </div>
        )}

        {isLed && (
          <div className="vc-ctx-inline-block" data-testid="ctx-inline-led-colors">
            <span className="vc-ctx-inline-title">{t.inspectorLedColor}</span>
            <div className="vc-ctx-swatch-row">
              {LED_SWATCHES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`vc-ctx-swatch ${(params15.ledColor ?? 'red') === c.id ? 'active' : ''}`}
                  style={{ backgroundColor: c.hex }}
                  onClick={() => setLedColor(comp.id, c.id)}
                  title={c.id.toUpperCase()}
                  data-testid={`ctx-inline-led-${c.id}`}
                />
              ))}
            </div>
          </div>
        )}

        {isSevenSeg && (
          <div className="vc-ctx-inline-block" data-testid="ctx-inline-7seg-colors">
            <span className="vc-ctx-inline-title">
              {lang === 'fa' ? 'رنگ سگمنت' : '7-Seg Color'}
            </span>
            <div className="vc-ctx-swatch-row">
              {SEVEN_SEG_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`vc-ctx-swatch ${activeSegColor === c ? 'active' : ''}`}
                  style={{ backgroundColor: SEVEN_SEG_COLOR_HEX[c] }}
                  onClick={() => setSevenSegColor(comp.id, c)}
                  title={c.toUpperCase()}
                  data-testid={`ctx-inline-7seg-${c}`}
                />
              ))}
            </div>
          </div>
        )}

        <div className="vc-ctx-divider" role="separator" />

        {isCoolingPadCatalogId(comp.catalogId) && (
          <button
            type="button"
            role="menuitem"
            className="vc-ctx-item vc-ctx-item-primary"
            onClick={() => {
              const pose = computeCompanionFanPose(comp);
              if (pose) {
                placeBenchComponent(pose.catalogId, pose.x, pose.z, pose.rotationDeg);
              }
              closeContextMenu();
            }}
            data-testid="ctx-attach-fan"
          >
            <Fan size={13} className="vc-ctx-ico" style={{ color: '#38bdf8' }} />
            <span className="vc-ctx-label">
              {comp.catalogId === 'cool-pad-board'
                ? lang === 'fa'
                  ? 'نصب فن ۳۰×۳۰ روی پد'
                  : 'Mount 30mm Fan on Pad'
                : lang === 'fa'
                  ? 'اتصال فن مینی ۲۰×۲۰'
                  : 'Attach 20mm Micro Fan'}
            </span>
          </button>
        )}

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            rotateComponent(comp.id, 90);
            closeContextMenu();
          }}
          data-testid="ctx-rotate"
        >
          <RotateCw size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxRotate90}</span>
          <kbd className="vc-ctx-kbd eng-ltr">R</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            startMovingComponent(comp.id);
            closeContextMenu();
          }}
          data-testid="ctx-move"
        >
          <Move size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxUnplugMove}</span>
          <kbd className="vc-ctx-kbd eng-ltr">M</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            issueCameraCommand('macro', comp.id);
            closeContextMenu();
          }}
          data-testid="ctx-zoom"
        >
          <ZoomIn size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxMacroZoom}</span>
          <kbd className="vc-ctx-kbd eng-ltr">F</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            toggleShowPins();
            closeContextMenu();
          }}
          data-testid="ctx-toggle-pins"
        >
          {showPins ? (
            <Eye size={13} className="vc-ctx-ico" style={{ color: 'var(--accent)' }} />
          ) : (
            <EyeOff size={13} className="vc-ctx-ico" />
          )}
          <span className="vc-ctx-label">
            {t.ctxPinLabels} ({showPins ? t.ctxStateOn : t.ctxStateOff})
          </span>
          <kbd className="vc-ctx-kbd eng-ltr">L</kbd>
        </button>

        <div className="vc-ctx-divider" role="separator" />

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            copySelection({ kind: 'component', id: comp.id });
            closeContextMenu();
          }}
          data-testid="ctx-copy"
        >
          <Copy size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{lang === 'fa' ? 'کپی قطعه' : 'Copy'}</span>
          <kbd className="vc-ctx-kbd eng-ltr">Ctrl+C</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item danger"
          onClick={() => {
            removeComponent(comp.id);
            closeContextMenu();
          }}
          data-testid="ctx-delete"
        >
          <Trash2 size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxDeletePart}</span>
          <kbd className="vc-ctx-kbd eng-ltr">Del</kbd>
        </button>
      </>
    );
  } else if (target.kind === 'module') {
    const mod = modules.find((m) => m.id === target.id);
    if (!mod) return null;
    const device = getCatalogDevice(mod.catalogId);
    const hasAttachedRails = modules.some((m) => m.attachedToId === mod.id);
    const canAttachRails = mod.kind === 'bb-core-630' || mod.kind === 'bb-830';
    headerCode = device?.partNumber ?? mod.catalogId;
    headerSub = mod.label;

    items = (
      <>
        {canAttachRails && (
          <button
            type="button"
            role="menuitem"
            className="vc-ctx-item vc-ctx-item-primary"
            onClick={() => {
              attachPowerRailToModule(mod.id);
              closeContextMenu();
            }}
            data-testid="ctx-attach-rail"
          >
            <Layers size={13} className="vc-ctx-ico" />
            <span className="vc-ctx-label">{t.inspectorAddPowerRail}</span>
          </button>
        )}

        {hasAttachedRails && (
          <button
            type="button"
            role="menuitem"
            className="vc-ctx-item"
            onClick={() => {
              detachPowerRailsFromModule(mod.id);
              closeContextMenu();
            }}
            data-testid="ctx-detach-rails"
          >
            <Unlink size={13} className="vc-ctx-ico" />
            <span className="vc-ctx-label">{t.inspectorDetachRails}</span>
          </button>
        )}

        {(canAttachRails || hasAttachedRails) && <div className="vc-ctx-divider" role="separator" />}

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            rotateBenchModule(mod.id, 90);
            closeContextMenu();
          }}
          data-testid="ctx-rotate"
        >
          <RotateCw size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxRotate90}</span>
          <kbd className="vc-ctx-kbd eng-ltr">R</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            startMovingEntity('module', mod.id);
            closeContextMenu();
          }}
          data-testid="ctx-move"
        >
          <Move size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxMoveElement}</span>
          <kbd className="vc-ctx-kbd eng-ltr">M</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            issueCameraCommand('macro', mod.id);
            closeContextMenu();
          }}
          data-testid="ctx-zoom"
        >
          <ZoomIn size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxMacroZoom}</span>
          <kbd className="vc-ctx-kbd eng-ltr">F</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            issueCameraCommand('top');
            closeContextMenu();
          }}
          data-testid="ctx-top-view"
        >
          <Compass size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxTopView}</span>
        </button>

        <div className="vc-ctx-divider" role="separator" />

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            copySelection({ kind: 'module', id: mod.id });
            closeContextMenu();
          }}
          data-testid="ctx-copy"
        >
          <Copy size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{lang === 'fa' ? 'کپی' : 'Copy'}</span>
          <kbd className="vc-ctx-kbd eng-ltr">Ctrl+C</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item danger"
          onClick={() => {
            removeBenchModule(mod.id);
            closeContextMenu();
          }}
          data-testid="ctx-delete"
        >
          <Trash2 size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.inspectorDelete}</span>
          <kbd className="vc-ctx-kbd eng-ltr">Del</kbd>
        </button>
      </>
    );
  } else if (target.kind === 'instrument') {
    const inst = instruments.find((i) => i.id === target.id);
    if (!inst) return null;
    const device = getCatalogDevice(inst.catalogId);
    headerCode = device?.partNumber ?? inst.catalogId;
    headerSub = inst.label;

    items = (
      <>
        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item vc-ctx-item-primary"
          onClick={() => {
            setFocusedInstrument(inst.id);
            closeContextMenu();
          }}
          data-testid="ctx-focus-panel"
        >
          <Monitor size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxFocusFrontPanel}</span>
          <kbd className="vc-ctx-kbd eng-ltr">F</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            rotateInstrument(inst.id, 90);
            closeContextMenu();
          }}
          data-testid="ctx-rotate"
        >
          <RotateCw size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxRotate90}</span>
          <kbd className="vc-ctx-kbd eng-ltr">R</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            startMovingEntity('instrument', inst.id);
            closeContextMenu();
          }}
          data-testid="ctx-move"
        >
          <Move size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxMoveElement}</span>
          <kbd className="vc-ctx-kbd eng-ltr">M</kbd>
        </button>

        <div className="vc-ctx-divider" role="separator" />

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            copySelection({ kind: 'instrument', id: inst.id });
            closeContextMenu();
          }}
          data-testid="ctx-copy"
        >
          <Copy size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{lang === 'fa' ? 'کپی' : 'Copy'}</span>
          <kbd className="vc-ctx-kbd eng-ltr">Ctrl+C</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item danger"
          onClick={() => {
            removeInstrument(inst.id);
            closeContextMenu();
          }}
          data-testid="ctx-delete"
        >
          <Trash2 size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.inspectorDelete}</span>
          <kbd className="vc-ctx-kbd eng-ltr">Del</kbd>
        </button>
      </>
    );
  } else if (target.kind === 'wire') {
    const wire = wires.find((w) => w.id === target.id);
    if (!wire) return null;
    headerCode = `${wire.start.holeId} → ${wire.end.holeId}`;
    headerSub = wire.style === 'routed' ? t.wireRouted : t.wireArched;

    items = (
      <>
        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item vc-ctx-item-primary"
          onClick={() => {
            openWireDatasheet(wire.id);
          }}
          data-testid="ctx-wire-datasheet"
        >
          <FileText size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">
            {lang === 'fa' ? 'مشخصات و دیتاشیت سیم' : 'Wire Datasheet'}
          </span>
          <kbd className="vc-ctx-kbd eng-ltr">I</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            updateWireStyle(wire.id, wire.style === 'routed' ? 'arched' : 'routed');
            closeContextMenu();
          }}
          data-testid="ctx-toggle-wire-style"
        >
          <Cable size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">
            {wire.style === 'routed' ? t.ctxWireToArched : t.ctxWireToRouted}
          </span>
          <kbd className="vc-ctx-kbd eng-ltr">T</kbd>
        </button>

        <div className="vc-ctx-inline-block" data-testid="ctx-inline-wire-colors">
          <span className="vc-ctx-inline-title">{t.inspectorWireColor}</span>
          <div className="vc-ctx-swatch-row">
            {WIRE_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`vc-ctx-swatch ${wire.color === c.id ? 'active' : ''}`}
                style={{ backgroundColor: c.hex }}
                onClick={() => updateWireColor(wire.id, c.id)}
                title={lang === 'fa' ? c.labelFa : c.labelEn}
                data-testid={`ctx-inline-wire-color-${c.id}`}
              />
            ))}
          </div>
        </div>

        {wire.waypoints.length > 0 && (
          <button
            type="button"
            role="menuitem"
            className="vc-ctx-item"
            onClick={() => {
              clearWireWaypoints(wire.id);
              closeContextMenu();
            }}
            data-testid="ctx-clear-bends"
          >
            <Eraser size={13} className="vc-ctx-ico" />
            <span className="vc-ctx-label">{t.inspectorClearBends}</span>
          </button>
        )}

        <div className="vc-ctx-divider" role="separator" />

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item danger"
          onClick={() => {
            removeWire(wire.id);
            closeContextMenu();
          }}
          data-testid="ctx-delete"
        >
          <Trash2 size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxDeleteWire}</span>
          <kbd className="vc-ctx-kbd eng-ltr">Del</kbd>
        </button>
      </>
    );
  } else if (target.kind === 'scene-object') {
    const obj = sceneObjects.find((o) => o.id === target.id);
    if (!obj) return null;
    const spec = SCENE_OBJECT_SPECS[obj.catalogId];
    const isLight = obj.shape === 'light-candle' || obj.shape === 'light-cursor';
    const isCursorLight = obj.shape === 'light-cursor';
    const lightOn = obj.lightEnabled !== false;
    const lightLux = Math.round(
      obj.lightIntensityLux ?? (isCursorLight ? 900 : 350)
    );
    const lightHex = (
      obj.lightColorHex ?? (isCursorLight ? '#e0f2fe' : '#ffb347')
    ).toLowerCase();
    const followOn = Boolean(obj.lightFollowCursor);

    headerCode = obj.label;
    headerSub = spec ? (lang === 'fa' ? spec.nameFa : spec.nameEn) : obj.shape;

    items = (
      <>
        {isLight ? (
          <>
            <button
              type="button"
              role="menuitem"
              className="vc-ctx-item"
              onClick={() => updateSceneObject(obj.id, { lightEnabled: !lightOn })}
              data-testid="ctx-light-toggle"
            >
              {lightOn ? (
                <Sun size={13} className="vc-ctx-ico" style={{ color: '#fbbf24' }} />
              ) : (
                <SunDim size={13} className="vc-ctx-ico" />
              )}
              <span className="vc-ctx-label">
                {obj.shape === 'light-candle'
                  ? lang === 'fa'
                    ? lightOn
                      ? 'خاموش کردن شمع'
                      : 'روشن کردن مجدد شمع'
                    : lightOn
                      ? 'Extinguish Candle'
                      : 'Relight Candle'
                  : lang === 'fa'
                    ? lightOn
                      ? 'خاموش کردن نور'
                      : 'روشن کردن نور'
                    : lightOn
                      ? 'Turn Light OFF'
                      : 'Turn Light ON'}
              </span>
              <span className="vc-ctx-kbd eng-ltr">{lightOn ? 'ON' : 'OFF'}</span>
            </button>

            {isCursorLight && (
              <button
                type="button"
                role="menuitem"
                className="vc-ctx-item"
                onClick={() => {
                  updateSceneObject(obj.id, { lightFollowCursor: !followOn });
                  closeContextMenu();
                }}
                data-testid="ctx-light-follow-toggle"
              >
                <MousePointer2
                  size={13}
                  className="vc-ctx-ico"
                  style={{ color: followOn ? '#38bdf8' : undefined }}
                />
                <span className="vc-ctx-label">
                  {lang === 'fa'
                    ? `تعقیب ماوس: ${followOn ? 'روشن' : 'خاموش'}`
                    : `Follow Cursor: ${followOn ? 'ON' : 'OFF'}`}
                </span>
                <span className="vc-ctx-kbd eng-ltr">{followOn ? 'ON' : 'PIN'}</span>
              </button>
            )}

            <div className="vc-ctx-inline-block" data-testid="ctx-inline-light-intensity">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                <span className="vc-ctx-inline-title">
                  {lang === 'fa' ? 'شدت نور' : 'Intensity'}
                </span>
                <span className="eng-ltr" style={{ fontSize: 10.5, fontWeight: 700, color: '#fbbf24' }}>
                  {lightLux} lux
                </span>
              </div>
              <input
                type="range"
                min={50}
                max={1000}
                step={10}
                value={lightLux}
                onPointerDown={() => {
                  sliderHistoryPushedRef.current = false;
                }}
                onPointerUp={() => {
                  sliderHistoryPushedRef.current = false;
                }}
                onChange={(e) => {
                  const skipHistory = sliderHistoryPushedRef.current;
                  sliderHistoryPushedRef.current = true;
                  updateSceneObject(obj.id, { lightIntensityLux: Number(e.target.value) }, { skipHistory });
                }}
                style={{ width: '100%', accentColor: '#fbbf24', cursor: 'pointer' }}
                data-testid="ctx-light-intensity-slider"
              />
            </div>

            {isCursorLight && (
              <div className="vc-ctx-inline-block" data-testid="ctx-inline-light-height">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <span className="vc-ctx-inline-title">
                    {lang === 'fa' ? 'ارتفاع از بردبورد' : 'Elevation'}
                  </span>
                  <span className="eng-ltr" style={{ fontSize: 10.5, fontWeight: 700, color: '#38bdf8' }}>
                    {Math.round(obj.y * 1000)} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={22}
                  max={160}
                  step={2}
                  value={Math.round(obj.y * 1000)}
                  onPointerDown={() => {
                    sliderHistoryPushedRef.current = false;
                  }}
                  onPointerUp={() => {
                    sliderHistoryPushedRef.current = false;
                  }}
                  onChange={(e) => {
                    const skipHistory = sliderHistoryPushedRef.current;
                    sliderHistoryPushedRef.current = true;
                    updateSceneObject(obj.id, { y: Number(e.target.value) / 1000 }, { skipHistory });
                  }}
                  style={{ width: '100%', accentColor: '#38bdf8', cursor: 'pointer' }}
                  data-testid="ctx-light-height-slider"
                />
              </div>
            )}

            <div className="vc-ctx-inline-block" data-testid="ctx-inline-light-colors">
              <span className="vc-ctx-inline-title">
                {lang === 'fa' ? 'رنگ نور' : 'Light Tint'}
              </span>
              <div className="vc-ctx-swatch-row">
                {LIGHT_COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    className={`vc-ctx-swatch ${lightHex === sw.hex.toLowerCase() ? 'active' : ''}`}
                    style={{ backgroundColor: sw.hex }}
                    onClick={() => updateSceneObject(obj.id, { lightColorHex: sw.hex })}
                    title={lang === 'fa' ? sw.labelFa : sw.labelEn}
                    data-testid={`ctx-light-color-${sw.hex.slice(1)}`}
                  />
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="vc-ctx-inline-block" data-testid="ctx-inline-obj-colors">
            <span className="vc-ctx-inline-title">
              {lang === 'fa' ? 'رنگ جسم' : 'Color'}
            </span>
            <div className="vc-ctx-swatch-row">
              {SCENE_OBJECT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`vc-ctx-swatch ${obj.colorHex.toLowerCase() === hex.toLowerCase() ? 'active' : ''}`}
                  style={{ backgroundColor: hex }}
                  onClick={() => updateSceneObject(obj.id, { colorHex: hex })}
                  title={hex}
                  data-testid={`ctx-inline-obj-color-${hex.slice(1)}`}
                />
              ))}
            </div>
          </div>
        )}

        <div className="vc-ctx-divider" role="separator" />

        {!isCursorLight && (
          <button
            type="button"
            role="menuitem"
            className="vc-ctx-item"
            onClick={() => {
              updateSceneObject(obj.id, {
                rotationY: (obj.rotationY + Math.PI / 4) % (Math.PI * 2),
              });
              closeContextMenu();
            }}
            data-testid="ctx-rotate"
          >
            <RotateCw size={13} className="vc-ctx-ico" />
            <span className="vc-ctx-label">{t.ctxRotate45}</span>
            <kbd className="vc-ctx-kbd eng-ltr">R</kbd>
          </button>
        )}

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            startMovingEntity('scene-object', obj.id);
            closeContextMenu();
          }}
          data-testid="ctx-move"
        >
          <Move size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxMoveElement}</span>
          <kbd className="vc-ctx-kbd eng-ltr">M</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            issueCameraCommand('macro', obj.id);
            closeContextMenu();
          }}
          data-testid="ctx-zoom"
        >
          <ZoomIn size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.ctxMacroZoom}</span>
          <kbd className="vc-ctx-kbd eng-ltr">F</kbd>
        </button>

        <div className="vc-ctx-divider" role="separator" />

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            copySelection({ kind: 'scene-object', id: obj.id });
            closeContextMenu();
          }}
          data-testid="ctx-copy"
        >
          <Copy size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{lang === 'fa' ? 'کپی' : 'Copy'}</span>
          <kbd className="vc-ctx-kbd eng-ltr">Ctrl+C</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item danger"
          onClick={() => {
            removeSceneObject(obj.id);
            closeContextMenu();
          }}
          data-testid="ctx-delete"
        >
          <Trash2 size={13} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.inspectorDelete}</span>
          <kbd className="vc-ctx-kbd eng-ltr">Del</kbd>
        </button>
      </>
    );
  } else if (target.kind === 'canvas') {
    headerCode = lang === 'fa' ? 'نمای سه‌بعدی' : '3D View';
    headerSub = lang === 'fa' ? 'کنترل ماوس و تغییر نما' : 'Mouse Control & Camera';
    const clipLabel = workbenchClipboard
      ? workbenchClipboard.kind === 'component'
        ? workbenchClipboard.sourceDesignator
        : workbenchClipboard.sourceLabel
      : null;

    items = (
      <>
        {workbenchClipboard && (
          <>
            <button
              type="button"
              role="menuitem"
              className="vc-ctx-item vc-ctx-item-primary"
              onClick={() => {
                pasteClipboard();
                closeContextMenu();
              }}
              data-testid="ctx-paste"
            >
              <ClipboardPaste size={12} className="vc-ctx-ico" />
              <span className="vc-ctx-label">
                {lang === 'fa' ? `چسباندن (${clipLabel})` : `Paste (${clipLabel})`}
              </span>
              <kbd className="vc-ctx-kbd eng-ltr">Ctrl+V</kbd>
            </button>
            <div className="vc-ctx-divider" role="separator" />
          </>
        )}

        <div className="vc-ctx-section-title">{t.viewGrpMouseControl}</div>

        <button
          type="button"
          role="menuitemradio"
          aria-checked={viewMouseControl === 'orbit'}
          className={`vc-ctx-item ${viewMouseControl === 'orbit' ? 'active' : ''}`}
          onClick={() => {
            setViewMouseControl('orbit');
            closeContextMenu();
          }}
          data-testid="ctx-view-orbit"
        >
          <Orbit size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.viewMouseOrbit}</span>
          {viewMouseControl === 'orbit' && <Check size={12} className="vc-ctx-check" />}
        </button>

        <button
          type="button"
          role="menuitemradio"
          aria-checked={viewMouseControl === 'pan'}
          className={`vc-ctx-item ${viewMouseControl === 'pan' ? 'active' : ''}`}
          onClick={() => {
            setViewMouseControl('pan');
            closeContextMenu();
          }}
          data-testid="ctx-view-pan"
        >
          <Move size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.viewMousePan}</span>
          {viewMouseControl === 'pan' && <Check size={12} className="vc-ctx-check" />}
        </button>

        <button
          type="button"
          role="menuitemradio"
          aria-checked={viewMouseControl === 'zoom'}
          className={`vc-ctx-item ${viewMouseControl === 'zoom' ? 'active' : ''}`}
          onClick={() => {
            setViewMouseControl('zoom');
            closeContextMenu();
          }}
          data-testid="ctx-view-zoom"
        >
          <ZoomIn size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.viewMouseZoom}</span>
          {viewMouseControl === 'zoom' && <Check size={12} className="vc-ctx-check" />}
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            setFocusedInstrument(null);
            issueCameraCommand('macro');
            closeContextMenu();
          }}
          data-testid="ctx-view-macro"
        >
          <ZoomIn size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.viewMouseMacro}</span>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            setFocusedInstrument(null);
            issueCameraCommand('fit-bench');
            closeContextMenu();
          }}
          data-testid="ctx-view-fit"
        >
          <Maximize2 size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.viewMouseFit}</span>
        </button>

        <div className="vc-ctx-divider" role="separator" />
        <div className="vc-ctx-section-title">{t.viewGrpChangeView}</div>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            setFocusedInstrument(null);
            issueCameraCommand('home');
            closeContextMenu();
          }}
          data-testid="ctx-view-reset"
        >
          <Home size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.viewResetView}</span>
          <kbd className="vc-ctx-kbd eng-ltr">H</kbd>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            setFocusedInstrument(null);
            issueCameraCommand('top');
            closeContextMenu();
          }}
          data-testid="ctx-view-top"
        >
          <LayoutGrid size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.viewAngleTop}</span>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            setFocusedInstrument(null);
            issueCameraCommand('front');
            closeContextMenu();
          }}
          data-testid="ctx-view-front"
        >
          <Monitor size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.viewAngleFront}</span>
        </button>

        <button
          type="button"
          role="menuitem"
          className="vc-ctx-item"
          onClick={() => {
            setFocusedInstrument(null);
            issueCameraCommand('iso');
            closeContextMenu();
          }}
          data-testid="ctx-view-iso"
        >
          <Box size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.viewAngleIso}</span>
        </button>

        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={viewOrthographic}
          className={`vc-ctx-item ${viewOrthographic ? 'active' : ''}`}
          onClick={() => {
            toggleViewOrthographic();
            closeContextMenu();
          }}
          data-testid="ctx-view-ortho"
        >
          <Eye size={12} className="vc-ctx-ico" />
          <span className="vc-ctx-label">{t.viewOrthographic}</span>
          {viewOrthographic && <Check size={12} className="vc-ctx-check" />}
        </button>

        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={rfWaveView}
          className={`vc-ctx-item ${rfWaveView ? 'active' : ''}`}
          onClick={() => {
            toggleRfWaveView();
            closeContextMenu();
          }}
          data-testid="ctx-view-rf-wave"
        >
          <Radio size={12} className="vc-ctx-ico" style={{ color: '#38bdf8' }} />
          <span className="vc-ctx-label">{lang === 'fa' ? 'دوربین موج' : 'RF Wave Camera'}</span>
          {rfWaveView && <Check size={12} className="vc-ctx-check" />}
        </button>
      </>
    );
  }

  if (!items) return null;

  const isLtrHeader = target.kind !== 'canvas';

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={headerCode}
      className="vc-ctx-menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="component-context-menu"
    >
      <div className="vc-ctx-header">
        <span className={`vc-ctx-header-code ${isLtrHeader ? 'eng-ltr' : ''}`}>{headerCode}</span>
        {headerSub && (
          <span className={`vc-ctx-header-sub ${isLtrHeader ? 'eng-ltr' : ''}`}>{headerSub}</span>
        )}
      </div>
      <div className="vc-ctx-body">{items}</div>
    </div>
  );
});
