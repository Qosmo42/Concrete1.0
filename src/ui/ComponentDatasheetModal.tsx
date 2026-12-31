/**
 * CircuitLoft — Phase 45 Unified Lazy Component Settings, Controls, Datasheet & Pinout Modal
 *
 * Strictly code-split into the lazy `'datasheet-modal'` chunk (`React.lazy` in `App.tsx`).
 * Replaces the legacy Inspector sidebar completely (opened via double-click on 3D part,
 * right-click menu, or shortcut `I` / `Enter` / `N`):
 *  - Tab 1 (`datasheet`): Complete Interactive Component Controls (Resistors + clickable 4/5-band
 *    color rings, Capacitors/Inductors/Transformers, Potentiometer wiper, Switches/SPDT/4-Bit DIP,
 *    LED/7-Seg colors, LDR/NTC/DHT22/HC-SR04/PIR/Soil/RFID/LCD/OLED/Servo/Relay/Buzzer/Motor/RGB/
 *    CMOS Logic/Black-Box IC, Arduino/ESP32 USB+Firmware+C++ IDE), Physical Preview, Live MNA
 *    Electrical Telemetry, Engineering Specs, MathText Summary, and 15-Factor Editable Parameters.
 *  - Tab 2 (`pinout`): Searchable & filterable 5-column Pinout & Circuit Nets table with live MNA voltages.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Binary,
  Box,
  CheckCircle2,
  Code2,
  Cpu,
  Download,
  FileText,
  Flame,
  Move,
  Package,
  Pin,
  Plug,
  RotateCcw,
  RotateCw,
  Search,
  Sliders,
  Sun,
  Thermometer,
  ToggleLeft,
  ToggleRight,
  Unlink,
  Wrench,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  BLACKBOX_ACCENT_HEX,
  downloadBlackBoxFile,
  getBlackBoxDefinition,
  isBlackBoxCatalogId,
} from '../core/blackbox';
import { makeHoleKey } from '../core/breadboardGeometry';
import {
  getCatalogDevice,
  getDefaultParams15,
  getFamilyDatasheetFields,
  isComponentDatasheetEdited,
  isCustomBlankCatalogId,
  isIotCategory,
} from '../core/catalog';
import {
  formatEngineeringValue,
  formatResistance,
  parseEngineeringValue,
  parseResistanceInput,
} from '../core/colorCodes';
import { getSchematicPinWorldPos } from '../core/schematic';
import {
  PARAM15_FIELDS,
  SEVEN_SEG_COLORS,
  SEVEN_SEG_COLOR_HEX,
  type LedColorId,
  type NumericParam15Key,
  type Param15GroupId,
  type SevenSegColorId,
} from '../core/contracts';
import type { McuProgramMode } from '../core/simulation';
import {
  COMP_ENDPOINT_BOARD_ID,
  parseComponentPinEndpoint,
  type AcWaveformType,
  type PlacedComponent,
} from '../core/types';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import { MathText } from './MathText';
import { CatalogDatasheetPage } from './datasheet/CatalogDatasheetPage';
import {
  DatasheetHeroPanel,
  DatasheetParamTable,
  DatasheetPinTable,
  DatasheetSpecsTable,
  ensureRatingsInDatasheetFields,
} from './datasheet/DatasheetParts';

type ParamFilterId = 'all' | Param15GroupId;
type PinFilterId = 'all' | 'connected' | 'unconnected';

const LED_COLORS: Array<{ id: LedColorId; hex: string }> = [
  { id: 'red', hex: '#ef4444' },
  { id: 'green', hex: '#22c55e' },
  { id: 'blue', hex: '#3b82f6' },
  { id: 'yellow', hex: '#facc15' },
  { id: 'white', hex: '#f8fafc' },
];
const MCU_PROGRAM_ORDER: readonly McuProgramMode[] = [
  'blink',
  'pwm-servo',
  'sensor-display',
  'motion-alarm',
  'ultrasonic-lcd',
  'soil-irrigation',
  'rfid-lock',
  'ultrasonic-alarm',
  'weather-lcd',
  'custom-code',
  'manual',
];

function computeLdrResistanceOhms(lux: number): number {
  const safeLux = Math.max(0.5, Math.min(2000, lux));
  return 10_000 * Math.pow(10 / safeLux, 0.7);
}

function computeNtcResistanceOhms(tempC: number): number {
  const tK = tempC + 273.15;
  return 10_000 * Math.exp(3950 * (1 / tK - 1 / 298.15));
}

function formatVoltage(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '—';
  if (Math.abs(v) < 0.0005) return '0.00 V';
  if (Math.abs(v) < 1) return `${(v * 1000).toFixed(1)} mV`;
  return `${v.toFixed(2)} V`;
}

function formatCurrent(amps: number | undefined): string {
  if (amps === undefined || !Number.isFinite(amps)) return '—';
  const abs = Math.abs(amps);
  if (abs < 1e-6) return '0.00 mA';
  if (abs < 1e-3) return `${(amps * 1e6).toFixed(1)} µA`;
  if (abs < 1) return `${(amps * 1000).toFixed(2)} mA`;
  return `${amps.toFixed(3)} A`;
}

function formatPower(watts: number | undefined): string {
  if (watts === undefined || !Number.isFinite(watts)) return '—';
  const abs = Math.abs(watts);
  if (abs < 1e-6) return '0.00 mW';
  if (abs < 1e-3) return `${(watts * 1e6).toFixed(1)} µW`;
  if (abs < 1) return `${(watts * 1000).toFixed(2)} mW`;
  return `${watts.toFixed(3)} W`;
}

export const ComponentDatasheetModal: React.FC = () => {
  const datasheetModal = useStudioStore((s) => s.datasheetModal);
  const catalogDatasheet = useStudioStore((s) => s.catalogDatasheet);
  const lang = useStudioStore((s) => s.lang);
  const theme = useStudioStore((s) => s.theme);
  const components = useStudioStore((s) => s.components);
  const wires = useStudioStore((s) => s.wires);
  const netlist = useStudioStore((s) => s.netlist);
  const simResult = useStudioStore((s) => s.simResult);
  const psu = useStudioStore((s) => s.psu);
  const acSource = useStudioStore((s) => s.acSource);
  const multimeter = useStudioStore((s) => s.multimeter);
  const rigol = useStudioStore((s) => s.rigol);
  const schematicDoc = useStudioStore((s) => s.schematicDoc);
  const schematicSim = useStudioStore((s) => s.schematicSim);

  const setDatasheetModalTab = useStudioStore((s) => s.setDatasheetModalTab);
  const closeDatasheetModal = useStudioStore((s) => s.closeDatasheetModal);
  const rawUpdateComponentValue = useStudioStore((s) => s.updateComponentValue);
  const rawUpdateComponentParam15 = useStudioStore((s) => s.updateComponentParam15);
  const rawResetComponentDatasheet = useStudioStore((s) => s.resetComponentDatasheet);
  const rawClearComponentParam15Key = useStudioStore((s) => s.clearComponentParam15Key);
  const rawSetCustomComponentPolarity = useStudioStore((s) => s.setCustomComponentPolarity);
  const rawSetPotentiometerWiper = useStudioStore((s) => s.setPotentiometerWiper);
  const rawToggleSwitchState = useStudioStore((s) => s.toggleSwitchState);
  const rawSetLedColor = useStudioStore((s) => s.setLedColor);
  const rawSetSevenSegColor = useStudioStore((s) => s.setSevenSegColor);
  const rawUpdateIotConfig = useStudioStore((s) => s.updateIotConfig);
  const triggerIotPulse = useStudioStore((s) => s.triggerIotPulse);
  const addSceneObject = useStudioStore((s) => s.addSceneObject);
  const repairComponent = useStudioStore((s) => s.repairComponent);
  const rawRotateComponent = useStudioStore((s) => s.rotateComponent);
  const issueCameraCommand = useStudioStore((s) => s.issueCameraCommand);
  const startMovingComponent = useStudioStore((s) => s.startMovingComponent);
  const openCodeEditor = useStudioStore((s) => s.openCodeEditor);
  const updateSchematicNodeValue = useStudioStore((s) => s.updateSchematicNodeValue);
  const updateSchematicNodeProps = useStudioStore((s) => s.updateSchematicNodeProps);
  const rotateSchematicNode = useStudioStore((s) => s.rotateSchematicNode);

  const [valueInput, setValueInput] = useState('');
  const [valueError, setValueError] = useState(false);
  const [editingHeaderValue, setEditingHeaderValue] = useState(false);
  const [srcVoltageDraft, setSrcVoltageDraft] = useState('');
  const [srcFreqDraft, setSrcFreqDraft] = useState('');
  const [paramFilter, setParamFilter] = useState<ParamFilterId>('all');
  const [resetTick, setResetTick] = useState(0);
  const [pinSearch, setPinSearch] = useState('');
  const [pinFilter, setPinFilter] = useState<PinFilterId>('all');
  const sliderHistoryPushedRef = useRef(false);
  const headerValueInputRef = useRef<HTMLInputElement | null>(null);

  const schNode = useMemo(
    () =>
      datasheetModal?.schematicNodeId
        ? schematicDoc.nodes.find((n) => n.id === datasheetModal.schematicNodeId) ?? null
        : null,
    [schematicDoc.nodes, datasheetModal?.schematicNodeId]
  );

  const isSchematicTarget = Boolean(schNode);
  const isVirtualSourceNode = Boolean(
    schNode && (schNode.sourceKind === 'dc-psu' || schNode.sourceKind === 'ac-source')
  );

  // Close on Escape in EVERY workspace mode (3D, 2D Schematic, PCB, Learning)
  useEffect(() => {
    if (!datasheetModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeDatasheetModal();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [datasheetModal, closeDatasheetModal]);

  const comp: PlacedComponent | null = useMemo(() => {
    if (!datasheetModal) return null;
    if (schNode) {
      if (schNode.sourceKind === 'dc-psu' || schNode.sourceKind === 'ac-source') return null;
      const dev = getCatalogDevice(schNode.catalogId);
      if (!dev) return null;
      const baseP15 = getDefaultParams15(schNode.catalogId);
      const mergedP15 = schNode.params15 ? { ...baseP15, ...schNode.params15 } : { ...baseP15 };
      if (schNode.numericValue !== undefined && schNode.numericValue > 0 && !schNode.datasheetEdited) {
        mergedP15.nominalValue = schNode.numericValue;
      }
      if (schNode.wiperPosition !== undefined) mergedP15.wiperPosition = schNode.wiperPosition;
      if (schNode.switchClosed !== undefined) mergedP15.switchClosed = schNode.switchClosed;
      if (schNode.ledColor) mergedP15.ledColor = schNode.ledColor;
      return {
        id: schNode.id,
        catalogId: schNode.catalogId,
        designator: schNode.designator,
        value: schNode.value,
        numericValue: schNode.numericValue,
        rotationDeg: schNode.rotationDeg,
        pins: [],
        params15: mergedP15,
        blankEnteredKeys: schNode.blankEnteredKeys,
        datasheetEdited: schNode.datasheetEdited,
        iotConfig: schNode.iotConfig,
        burnedOut: Boolean(schematicSim?.burnedByNode?.[schNode.id]),
      };
    }
    return components.find((c) => c.id === datasheetModal.componentId) ?? null;
  }, [components, datasheetModal, schNode, schematicSim?.burnedByNode]);

  // Mode-aware mutation wrappers: transparently target 2D SchematicSymbolNode OR 3D PlacedComponent
  const updateComponentValue = (id: string, rawInput: string) => {
    if (schNode) {
      return updateSchematicNodeValue(schNode.id, rawInput);
    }
    return rawUpdateComponentValue(id, rawInput);
  };

  const updateComponentParam15 = (
    id: string,
    key: NumericParam15Key,
    val: number,
    options?: { skipHistory?: boolean }
  ) => {
    if (schNode) {
      const base = schNode.params15 ?? getDefaultParams15(schNode.catalogId);
      const nextP15 = { ...base, [key]: val };
      const prevBlank = schNode.blankEnteredKeys ?? [];
      const nextBlank = prevBlank.includes(key) ? prevBlank : [...prevBlank, key];
      const dev = getCatalogDevice(schNode.catalogId);
      const patch: Partial<typeof schNode> = {
        params15: nextP15,
        blankEnteredKeys: isCustomBlankCatalogId(schNode.catalogId) ? nextBlank : schNode.blankEnteredKeys,
        datasheetEdited: true,
      };
      if (key === 'nominalValue' && val > 0) {
        patch.numericValue = val;
        if (dev?.category === 'resistors' || schNode.catalogId.startsWith('pot-')) {
          patch.value = formatResistance(val);
        } else if (schNode.catalogId === 'battery-9v-6f22' || schNode.catalogId === 'battery-box-dc') {
          patch.voltageV = val;
          patch.value = `${Number(val.toFixed(2))} V`;
        } else if (dev?.unit) {
          patch.value = formatEngineeringValue(val, dev.unit);
        }
      } else if (key === 'zenerVoltageV' && schNode.catalogId === 'diode-zener-5v1') {
        patch.value = `${Number(val.toFixed(2))} V`;
      }
      updateSchematicNodeProps(schNode.id, patch);
      return;
    }
    rawUpdateComponentParam15(id, key, val, options);
  };

  const resetComponentDatasheet = (id: string) => {
    if (schNode) {
      const dev = getCatalogDevice(schNode.catalogId);
      const factory = getDefaultParams15(schNode.catalogId);
      updateSchematicNodeProps(schNode.id, {
        params15: { ...factory },
        datasheetEdited: false,
        blankEnteredKeys: [],
        value: dev?.defaultValue ?? schNode.value,
        numericValue: dev?.defaultNumericValue,
      });
      return;
    }
    rawResetComponentDatasheet(id);
  };

  const clearComponentParam15Key = (id: string, key: NumericParam15Key) => {
    if (schNode) {
      const factory = getDefaultParams15(schNode.catalogId);
      const base = schNode.params15 ?? factory;
      updateSchematicNodeProps(schNode.id, {
        params15: { ...base, [key]: factory[key] },
        blankEnteredKeys: (schNode.blankEnteredKeys ?? []).filter((k) => k !== key),
      });
      return;
    }
    rawClearComponentParam15Key(id, key);
  };

  const setCustomComponentPolarity = (id: string, polarity: 'npn' | 'pnp' | 'nch' | 'pch') => {
    if (schNode) {
      const base = schNode.params15 ?? getDefaultParams15(schNode.catalogId);
      if (polarity === 'npn' || polarity === 'pnp') {
        updateSchematicNodeProps(schNode.id, {
          value: `Q? (${polarity.toUpperCase()})`,
          params15: { ...base, bjtPolarity: polarity },
          datasheetEdited: true,
        });
      } else {
        updateSchematicNodeProps(schNode.id, {
          value: `M? (${polarity === 'nch' ? 'N-Ch' : 'P-Ch'})`,
          params15: { ...base, mosfetChannel: polarity },
          datasheetEdited: true,
        });
      }
      return;
    }
    rawSetCustomComponentPolarity(id, polarity);
  };

  const setPotentiometerWiper = (id: string, wiper01: number) => {
    if (schNode) {
      const clamped = Math.max(0, Math.min(1, wiper01));
      const base = schNode.params15 ?? getDefaultParams15(schNode.catalogId);
      const patch: Partial<typeof schNode> = {
        wiperPosition: clamped,
        params15: { ...base, wiperPosition: clamped },
      };
      if (schNode.catalogId === 'cap-trimmer-rf') {
        const cMinPf = (base.trimmerMinCapF ?? 5e-12) * 1e12;
        const cMaxPf = (base.trimmerMaxCapF ?? 50e-12) * 1e12;
        const cNowPf = cMinPf + clamped * (cMaxPf - cMinPf);
        patch.value = `${cNowPf.toFixed(1)} pF`;
        patch.numericValue = cNowPf * 1e-12;
      }
      updateSchematicNodeProps(schNode.id, patch);
      return;
    }
    rawSetPotentiometerWiper(id, wiper01);
  };

  const toggleSwitchState = (id: string) => {
    if (schNode) {
      const base = schNode.params15 ?? getDefaultParams15(schNode.catalogId);
      const nextClosed = !(schNode.switchClosed ?? base.switchClosed ?? false);
      updateSchematicNodeProps(schNode.id, {
        switchClosed: nextClosed,
        params15: { ...base, switchClosed: nextClosed },
      });
      return;
    }
    rawToggleSwitchState(id);
  };

  const setLedColor = (id: string, color: LedColorId) => {
    if (schNode) {
      const base = schNode.params15 ?? getDefaultParams15(schNode.catalogId);
      updateSchematicNodeProps(schNode.id, {
        ledColor: color,
        params15: { ...base, ledColor: color },
      });
      return;
    }
    rawSetLedColor(id, color);
  };

  const setSevenSegColor = (id: string, color: SevenSegColorId) => {
    if (schNode) {
      updateSchematicNodeProps(schNode.id, {
        iotConfig: { ...(schNode.iotConfig ?? {}), sevenSegColor: color },
      });
      return;
    }
    rawSetSevenSegColor(id, color);
  };

  const updateIotConfig = (id: string, patch: Record<string, string | number | boolean | boolean[] | undefined>) => {
    if (schNode) {
      updateSchematicNodeProps(schNode.id, {
        iotConfig: { ...(schNode.iotConfig ?? {}), ...patch } as PlacedComponent['iotConfig'],
      });
      return;
    }
    rawUpdateIotConfig(id, patch as NonNullable<PlacedComponent['iotConfig']>);
  };

  const rotateComponent = (id: string, deltaDeg: 90 | -90 = 90) => {
    if (schNode) {
      rotateSchematicNode(schNode.id, deltaDeg);
      return;
    }
    rawRotateComponent(id, deltaDeg);
  };

  // Reset drafts & filters when switching to a different component/node or value updates externally
  useEffect(() => {
    if (comp) {
      setValueInput(comp.value);
      setValueError(false);
    }
  }, [comp?.id, comp?.value]);

  useEffect(() => {
    if (editingHeaderValue) {
      window.setTimeout(() => {
        headerValueInputRef.current?.focus();
        headerValueInputRef.current?.select();
      }, 10);
    }
  }, [editingHeaderValue]);

  useEffect(() => {
    if (schNode && isVirtualSourceNode) {
      setSrcVoltageDraft(String(schNode.voltageV ?? schNode.numericValue ?? (schNode.sourceKind === 'ac-source' ? 5 : 5)));
      setSrcFreqDraft(String(schNode.freqHz ?? 1000));
    }
  }, [schNode?.id, schNode?.voltageV, schNode?.freqHz, isVirtualSourceNode]);

  useEffect(() => {
    setResetTick((n) => n + 1);
    setPinSearch('');
    setPinFilter('all');
    setParamFilter('all');
    setEditingHeaderValue(false);
  }, [comp?.id, schNode?.id]);

  // Build normalized pinout rows with live net, connected peer labels & MNA voltage metadata (works in BOTH 3D & 2D Schematic!)
  const pinRows = useMemo(() => {
    if (!comp) return [];
    const device = getCatalogDevice(comp.catalogId);
    if (!device) return [];

    if (schNode) {
      const schWires = schematicDoc.wires;
      return device.pins.map((spec) => {
        const pinKey = `${schNode.id}:${spec.id}`;
        const pinPos = getSchematicPinWorldPos(schNode, spec.id);
        const connectedWires = schWires.filter((w) => {
          if (
            (w.fromNodeId === schNode.id && w.fromPinId === spec.id) ||
            (w.toNodeId === schNode.id && w.toPinId === spec.id)
          ) {
            return true;
          }
          if (pinPos && Array.isArray(w.points) && w.points.length >= 2) {
            const p0 = w.points[0];
            const pN = w.points[w.points.length - 1];
            if (Math.hypot(p0[0] - pinPos.x, p0[1] - pinPos.y) <= 6) return true;
            if (Math.hypot(pN[0] - pinPos.x, pN[1] - pinPos.y) <= 6) return true;
          }
          return false;
        });
        const hasWire = connectedWires.length > 0;
        const simNetId =
          schematicSim?.netNamesByPin?.[pinKey] ?? schematicSim?.pinNetIds?.[pinKey] ?? null;
        const isSimFloat = Boolean(schematicSim?.floatingPinKeys?.[pinKey]);
        const wireNetLabel = connectedWires.find((w) => w.netName)?.netName ?? (hasWire ? 'NET_WIRE' : null);
        const netId = simNetId ?? wireNetLabel;
        const isConnected = hasWire || Boolean(simNetId && !isSimFloat);
        const voltageV = isSimFloat ? undefined : schematicSim?.nodeVoltagesByPin?.[pinKey];
        const peers: string[] = [];
        for (const w of connectedWires) {
          if (w.fromNodeId === schNode.id && w.toNodeId && w.toNodeId !== schNode.id) {
            const other = schematicDoc.nodes.find((n) => n.id === w.toNodeId);
            if (other) peers.push(`${other.designator}.${w.toPinId ?? '?'}`);
          } else if (w.toNodeId === schNode.id && w.fromNodeId && w.fromNodeId !== schNode.id) {
            const other = schematicDoc.nodes.find((n) => n.id === w.fromNodeId);
            if (other) peers.push(`${other.designator}.${w.fromPinId ?? '?'}`);
          }
        }
        return {
          pinId: spec.id,
          shortLabel: spec.shortLabel,
          name: spec.name,
          direction: spec.direction,
          polarity: spec.polarity ?? 'neutral',
          holeDisplay: '2D PIN',
          netId,
          connectedPeers: peers,
          isConnected,
          voltageV,
        };
      });
    }

    // Collect ALL 3D instrument leads (MATRIX PSU, APS-500X AC, ROLLS MU118 DMM, RIGOL CH1-4)
    // mapped by both exact holeKey and resolved netId so pins connected to instruments ALWAYS show as connected!
    const instLeadsByNet = new Map<string, string[]>();
    const instLeadsByHole = new Map<string, string[]>();
    const registerLead = (
      target: { boardId: string; holeId: string } | null | undefined,
      label: string
    ) => {
      if (!target || !target.boardId || !target.holeId) return;
      const key = makeHoleKey(target.boardId, target.holeId);
      const listH = instLeadsByHole.get(key) ?? [];
      if (!listH.includes(label)) listH.push(label);
      instLeadsByHole.set(key, listH);
      const nId = netlist.holeToNet[key];
      if (nId) {
        const listN = instLeadsByNet.get(nId) ?? [];
        if (!listN.includes(label)) listN.push(label);
        instLeadsByNet.set(nId, listN);
      }
    };
    registerLead(psu.posTarget, 'PSU CH1+');
    registerLead(psu.negTarget, 'PSU CH1−');
    registerLead(psu.ch2PosTarget, 'PSU CH2+');
    registerLead(psu.ch2NegTarget, 'PSU CH2−');
    registerLead(acSource.hotTarget, 'AC L');
    registerLead(acSource.neutralTarget, 'AC N');
    registerLead(multimeter.redTarget, 'DMM RED');
    registerLead(multimeter.blackTarget, 'DMM COM');
    for (const ch of [1, 2, 3, 4] as const) {
      const pt = rigol.channels[ch]?.probeTarget;
      if (pt && pt.kind === 'hole') {
        registerLead({ boardId: pt.boardId, holeId: pt.holeId }, `RIGOL CH${ch}`);
      }
    }

    const pinSource =
      comp.pins.length > 0
        ? comp.pins
        : device.pins.map((p) => ({ pinId: p.id, boardId: '', holeId: '' }));

    return pinSource.map((pin) => {
      const spec = device.pins.find((p) => p.id === pin.pinId);
      const socketParsed =
        pin.boardId === COMP_ENDPOINT_BOARD_ID
          ? parseComponentPinEndpoint({ boardId: pin.boardId, holeId: pin.holeId })
          : null;
      const holeDisplay = socketParsed ? 'SOCKET' : pin.holeId || '—';

      const hKey =
        pin.boardId && pin.holeId ? makeHoleKey(pin.boardId, pin.holeId) : '';
      const netId = hKey ? netlist.holeToNet[hKey] ?? null : null;
      const netMember = netId ? netlist.netMembers[netId] : undefined;

      // Direct wire touch check (handles component-pin endpoints & strips even on single-pin nets)
      const directWireCount = wires.filter((w) => {
        const sk = makeHoleKey(w.start.boardId, w.start.holeId);
        const ek = makeHoleKey(w.end.boardId, w.end.holeId);
        if (hKey && (sk === hKey || ek === hKey)) return true;
        if (netId && (netlist.holeToNet[sk] === netId || netlist.holeToNet[ek] === netId)) return true;
        return false;
      }).length;

      const leadLabels = new Set<string>([
        ...(netId ? instLeadsByNet.get(netId) ?? [] : []),
        ...(hKey ? instLeadsByHole.get(hKey) ?? [] : []),
      ]);

      const otherPinLabels = (netMember?.pinRefs ?? [])
        .filter((p) => !(p.componentId === comp.id && p.pinId === pin.pinId))
        .map((p) => `${p.designator}.${p.pinId}`);

      const wireCount = Math.max(netMember?.wireIds.length ?? 0, directWireCount);
      const probeCount = Math.max(netMember?.probeRefs.length ?? 0, leadLabels.size);
      const otherPinCount = otherPinLabels.length;
      const isNamedPowerNet = Boolean(
        netId && /^(GND|VCC|5V|3V3|PSU|AC)/i.test(netId)
      );
      const isConnected = Boolean(
        otherPinCount > 0 || wireCount > 0 || probeCount > 0 || isNamedPowerNet
      );
      const voltageV = netId ? simResult.nodeVoltagesV[netId] : undefined;
      const connectedPeers = [
        ...Array.from(leadLabels),
        ...otherPinLabels.slice(0, 3),
      ];

      return {
        pinId: pin.pinId,
        shortLabel: spec?.shortLabel ?? pin.pinId,
        name: spec?.name ?? pin.pinId,
        direction: spec?.direction ?? 'passive',
        polarity: spec?.polarity ?? 'neutral',
        holeDisplay,
        netId: netId ?? (connectedPeers.length > 0 ? connectedPeers[0] : null),
        connectedPeers,
        isConnected,
        voltageV,
      };
    });
  }, [
    comp,
    wires,
    netlist,
    simResult.nodeVoltagesV,
    psu.posTarget,
    psu.negTarget,
    psu.ch2PosTarget,
    psu.ch2NegTarget,
    acSource.hotTarget,
    acSource.neutralTarget,
    multimeter.redTarget,
    multimeter.blackTarget,
    rigol.channels,
    schNode,
    schematicDoc.wires,
    schematicDoc.nodes,
    schematicSim,
  ]);

  const connectedCount = useMemo(
    () => pinRows.filter((r) => r.isConnected).length,
    [pinRows]
  );

  const filteredPinRows = useMemo(() => {
    const q = pinSearch.trim().toLowerCase();
    return pinRows.filter((row) => {
      if (pinFilter === 'connected' && !row.isConnected) return false;
      if (pinFilter === 'unconnected' && row.isConnected) return false;
      if (!q) return true;
      return (
        row.pinId.toLowerCase().includes(q) ||
        row.name.toLowerCase().includes(q) ||
        row.shortLabel.toLowerCase().includes(q) ||
        row.holeDisplay.toLowerCase().includes(q) ||
        (row.netId?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [pinRows, pinSearch, pinFilter]);

  if (catalogDatasheet) {
    return <CatalogDatasheetPage />;
  }

  // Dedicated full-page datasheet modal for 2D virtual power/signal sources (DC PSU & AC Function Source)
  if (datasheetModal && isVirtualSourceNode && schNode) {
    const tSrc = getTranslations(lang);
    const isFaSrc = lang === 'fa';
    const isAc = schNode.sourceKind === 'ac-source';
    const curV = schNode.voltageV ?? schNode.numericValue ?? 5;
    const curFreq = schNode.freqHz ?? 1000;
    const curWave: AcWaveformType = schNode.waveform ?? 'sine';
    const dcPresets = [1.5, 3.3, 5, 9, 12, 15, 24];
    const acVPresets = [1, 5, 10, 12, 24, 220];
    const acFPresets = [
      { hz: 50, lbl: '50 Hz' },
      { hz: 100, lbl: '100 Hz' },
      { hz: 1000, lbl: '1 kHz' },
      { hz: 10000, lbl: '10 kHz' },
      { hz: 100000, lbl: '100 kHz' },
    ];
    const srcPins = isAc
      ? [
          { id: '+', lbl: '~+' },
          { id: '-', lbl: '~-' },
        ]
      : [
          { id: '+', lbl: '+' },
          { id: '-', lbl: '-' },
        ];

    const commitSrcV = (raw: string) => {
      const parsed = Number(raw.replace(/[^\d.-]/g, ''));
      const maxV = isAc ? 300 : 30;
      const minV = isAc ? 0.1 : 0;
      if (Number.isFinite(parsed) && parsed >= minV && parsed <= maxV) {
        updateSchematicNodeProps(schNode.id, { voltageV: parsed, numericValue: parsed });
        setSrcVoltageDraft(String(parsed));
      } else {
        setSrcVoltageDraft(String(curV));
      }
    };

    const commitSrcF = (raw: string) => {
      const parsed = Number(raw.replace(/[^\d.]/g, ''));
      if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 10_000_000) {
        updateSchematicNodeProps(schNode.id, { freqHz: parsed });
        setSrcFreqDraft(String(parsed));
      } else {
        setSrcFreqDraft(String(curFreq));
      }
    };

    return (
      <div
        className="vc-modal-backdrop vc-ds-fullpage-backdrop"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) closeDatasheetModal();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${schNode.designator} ${isAc ? 'AC Source' : 'DC Source'}`}
          className="vc-datasheet-modal vc-ds-fullpage"
          style={{ maxWidth: 680 }}
          data-testid="datasheet-modal"
          data-schematic-source-modal="true"
        >
          <header className="vc-ds-header">
            <div className="vc-ds-header-top">
              <div className="vc-ds-identity">
                <span className="vc-ds-desig eng-ltr">{schNode.designator}</span>
                <div className="vc-ds-title-block">
                  <div className="vc-ds-title-row">
                    <span className="vc-ds-part eng-ltr">
                      {isAc ? 'APS-500X AC SOURCE' : 'MATRIX DC PSU'}
                    </span>
                    <span className="vc-ds-pkg eng-ltr">2D CIRCUIT SOURCE</span>
                  </div>
                  <div className="vc-ds-subtitle">
                    <span>
                      {isAc
                        ? isFaSrc
                          ? 'منبع سیگنال و تغذیه متناوب (AC Function Generator)'
                          : 'AC Power & Function Signal Generator'
                        : isFaSrc
                          ? 'منبع تغذیه مستقیم آزمایشگاهی قابل‌تنظیم (DC Power Supply)'
                          : 'Adjustable Bench DC Power Supply'}
                    </span>
                    <span className="vc-ds-val-chip eng-ltr">{schNode.value}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="vc-ds-close-btn"
                onClick={closeDatasheetModal}
                aria-label={tSrc.pickClose}
                data-testid="datasheet-modal-close"
              >
                <X size={16} />
              </button>
            </div>
          </header>

          <div className="vc-ds-body vc-scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <section className="vc-ds-card">
              <div className="vc-ds-card-head">
                <span className="vc-ds-card-title">
                  <Sliders size={13} style={{ color: 'var(--accent)' }} />
                  <span>
                    {isAc
                      ? isFaSrc
                        ? 'تنظیمات ولتاژ، فرکانس و شکل موج AC'
                        : 'AC Voltage, Frequency & Waveform'
                      : isFaSrc
                        ? 'تنظیم ولتاژ خروجی DC'
                        : 'DC Output Voltage Control'}
                  </span>
                </span>
                <span className="vc-badge vc-badge-accent eng-ltr">{schNode.value}</span>
              </div>

              <div className="vc-field" style={{ gap: 6 }}>
                <label className="vc-field-label" htmlFor="ds-src-voltage-input">
                  <span>{isAc ? (isFaSrc ? 'ولتاژ موثر (Vrms)' : 'RMS Voltage (Vrms)') : isFaSrc ? 'ولتاژ خروجی (V)' : 'Output Voltage (V)'}</span>
                  <span className="eng-ltr" style={{ color: 'var(--accent)', fontWeight: 800 }}>
                    {curV.toFixed(2)} {isAc ? 'Vrms' : 'V'}
                  </span>
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="ds-src-voltage-input"
                    type="number"
                    min={isAc ? 0.1 : 0}
                    max={isAc ? 300 : 30}
                    step={0.1}
                    className="vc-input eng-ltr"
                    style={{ flex: 1, height: 32, fontSize: 13 }}
                    value={srcVoltageDraft}
                    onChange={(e) => setSrcVoltageDraft(e.target.value)}
                    onBlur={() => commitSrcV(srcVoltageDraft)}
                    onKeyDown={(e) => e.key === 'Enter' && commitSrcV(srcVoltageDraft)}
                    data-testid="ds-source-voltage-input"
                  />
                  <button
                    type="button"
                    className="vc-btn vc-btn-primary"
                    style={{ height: 32, paddingInline: 14 }}
                    onClick={() => commitSrcV(srcVoltageDraft)}
                  >
                    {isFaSrc ? 'اعمال' : 'Apply'}
                  </button>
                </div>
                <div className="vc-chip-row" dir="ltr" style={{ marginTop: 4 }}>
                  {(isAc ? acVPresets : dcPresets).map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={`vc-chip eng-ltr ${Math.abs(curV - v) < 0.05 ? 'active' : ''}`}
                      onClick={() => commitSrcV(String(v))}
                    >
                      {v} {isAc ? 'Vrms' : 'V'}
                    </button>
                  ))}
                </div>
              </div>

              {isAc && (
                <>
                  <div className="vc-field" style={{ gap: 6, marginTop: 10 }}>
                    <label className="vc-field-label" htmlFor="ds-src-freq-input">
                      <span>{isFaSrc ? 'فرکانس (Hz)' : 'Frequency (Hz)'}</span>
                      <span className="eng-ltr" style={{ color: 'var(--emerald)', fontWeight: 800 }}>
                        {curFreq >= 1000 ? `${curFreq / 1000} kHz` : `${curFreq} Hz`}
                      </span>
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        id="ds-src-freq-input"
                        type="number"
                        min={10}
                        max={10_000_000}
                        className="vc-input eng-ltr"
                        style={{ flex: 1, height: 32, fontSize: 13 }}
                        value={srcFreqDraft}
                        onChange={(e) => setSrcFreqDraft(e.target.value)}
                        onBlur={() => commitSrcF(srcFreqDraft)}
                        onKeyDown={(e) => e.key === 'Enter' && commitSrcF(srcFreqDraft)}
                        data-testid="ds-source-freq-input"
                      />
                      <button
                        type="button"
                        className="vc-btn vc-btn-primary"
                        style={{ height: 32, paddingInline: 14 }}
                        onClick={() => commitSrcF(srcFreqDraft)}
                      >
                        {isFaSrc ? 'اعمال' : 'Apply'}
                      </button>
                    </div>
                    <div className="vc-chip-row" dir="ltr" style={{ marginTop: 4 }}>
                      {acFPresets.map((fp) => (
                        <button
                          key={fp.hz}
                          type="button"
                          className={`vc-chip eng-ltr ${curFreq === fp.hz ? 'active' : ''}`}
                          onClick={() => commitSrcF(String(fp.hz))}
                        >
                          {fp.lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="vc-field" style={{ gap: 6, marginTop: 10 }}>
                    <span className="vc-field-label">
                      {isFaSrc ? 'شکل موج (Waveform)' : 'Waveform'}
                    </span>
                    <div className="vc-seg" dir="ltr">
                      {(['sine', 'square', 'triangle'] as const).map((wf) => (
                        <button
                          key={wf}
                          type="button"
                          className={`vc-seg-btn ${curWave === wf ? 'active' : ''}`}
                          style={{ flex: 1, justifyContent: 'center' }}
                          onClick={() => updateSchematicNodeProps(schNode.id, { waveform: wf })}
                        >
                          {wf.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </section>

            {/* Terminal Voltages Readout */}
            <section className="vc-ds-card">
              <div className="vc-ds-card-head">
                <span className="vc-ds-card-title">
                  <Pin size={13} style={{ color: 'var(--accent)' }} />
                  <span>{isFaSrc ? 'ترمینال‌ها و گره‌های متصل' : 'Source Terminals & Connected Nets'}</span>
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                {srcPins.map((p) => {
                  const pKey = `${schNode.id}:${p.id}`;
                  const netName = schematicSim?.netNamesByPin?.[pKey] ?? '—';
                  const v = schematicSim?.nodeVoltagesByPin?.[pKey];
                  return (
                    <div key={p.id} className="vc-ds-telem-cell">
                      <span className="vc-ds-telem-lbl eng-ltr">
                        Pin {p.lbl} ({netName})
                      </span>
                      <span className="vc-ds-telem-val eng-ltr">{formatVoltage(v)}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <footer className="vc-ds-footer">
            <div className="vc-ds-footer-actions">
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 30, fontSize: 11.5 }}
                onClick={() => rotateSchematicNode(schNode.id, 90)}
              >
                <RotateCw size={13} />
                <span>{tSrc.ctxRotate90}</span>
              </button>
            </div>
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 30, fontSize: 11.5, paddingInline: 14 }}
              onClick={closeDatasheetModal}
            >
              <span>{tSrc.pickClose}</span>
              <span className="vc-ctx-kbd eng-ltr">Esc</span>
            </button>
          </footer>
        </div>
      </div>
    );
  }

  if (!datasheetModal || !comp) return null;
  const device = getCatalogDevice(comp.catalogId);
  if (!device) return null;

  const t = getTranslations(lang);
  const activeTab = datasheetModal.tab;
  const factoryParams = getDefaultParams15(comp.catalogId);
  const params15 = comp.params15 ?? factoryParams;
  const familyFields = getFamilyDatasheetFields(device);
  const isCustomBlank = isCustomBlankCatalogId(comp.catalogId);
  const isEdited = !isCustomBlank && isComponentDatasheetEdited(comp, factoryParams, familyFields);
  const hasColorBands = Boolean(device.assetContract.colorBandMeshName);
  const isBattery9v = comp.catalogId === 'battery-9v-6f22';
  const isBatteryBox = comp.catalogId === 'battery-box-dc';
  const isBlankBjt = comp.catalogId === 'bjt-custom-blank';
  const isBlankMosfet = comp.catalogId === 'mosfet-custom-blank';
  const isHeaderValueEditable = Boolean(
    (device.valueEditable && !isCustomBlank) || isBattery9v || isBatteryBox
  );
  const telem = schNode
    ? schematicSim
      ? (() => {
          const p0 = device.pins[0]?.id;
          const p1 = device.pins[1]?.id;
          const v0 = p0 ? schematicSim.nodeVoltagesByPin[`${schNode.id}:${p0}`] : undefined;
          const v1 = p1 ? schematicSim.nodeVoltagesByPin[`${schNode.id}:${p1}`] : undefined;
          const vDrop =
            typeof v0 === 'number' && typeof v1 === 'number' ? v0 - v1 : (v0 ?? 0);
          return {
            voltageV: vDrop,
            currentA: schematicSim.componentCurrentsA[schNode.id] ?? 0,
            powerW: schematicSim.componentPowerW[schNode.id] ?? 0,
            tempC: 25,
            burnedOut: Boolean(schematicSim.burnedByNode?.[schNode.id]),
            burnReason: null,
            ledBrightness: schematicSim.ledBrightnessByNode[schNode.id] ?? 0,
          };
        })()
      : undefined
    : simResult.components[comp.id];
  const isBurned = Boolean(comp.burnedOut || telem?.burnedOut);
  const burnReason = comp.burnReason ?? telem?.burnReason ?? null;
  const isShorted = !isSchematicTarget && netlist.shortedComponentIds.includes(comp.id);

  const isResistor = device.category === 'resistors';
  const isLed = device.schematicSymbolId === 'led';
  const isPot = device.schematicSymbolId === 'potentiometer' || device.schematicSymbolId === 'pot-trimpot';
  const isTrimmerCap = comp.catalogId === 'cap-trimmer-rf';
  const isCrystal = comp.catalogId === 'xtal-16mhz';
  const isSwitch = device.schematicSymbolId === 'switch-tactile';
  const isSpdt = comp.catalogId === 'sw-slide-spdt';
  const isDip4 = comp.catalogId === 'sw-dip-4';
  const isLdr = comp.catalogId === 'sensor-ldr-gl5528';
  const isNtc = comp.catalogId === 'sensor-ntc-mf52';
  const isSevenSeg =
    comp.catalogId === 'display-7seg-5161as' || comp.catalogId === 'display-7seg-bcd4';
  const isRgbLed = comp.catalogId === 'led-rgb-5mm';
  const isDcMotor =
    comp.catalogId === 'motor-dc-fa130' ||
    comp.catalogId === 'motor-dc-tt-gearbox' ||
    comp.catalogId === 'motor-stepper-28byj48' ||
    comp.catalogId === 'motor-bldc-fan-12v' ||
    comp.catalogId === 'fan-mini-2010-5v' ||
    comp.catalogId === 'fan-mini-3010-5v';
  const isIot = isIotCategory(device.category);
  const hasLegacyIotCard = isIot && !isLdr && !isNtc && !isSevenSeg && !isDcMotor;
  const isMcu = comp.catalogId === 'arduino-uno-r3' || comp.catalogId === 'esp32-devkit-v1';
  const isBbx = isBlackBoxCatalogId(comp.catalogId);

  const iotTel = simResult.iotTelemetry?.[comp.id];
  const iotCfg = comp.iotConfig ?? {};
  const sevenSegState = simResult.sevenSegStates?.[comp.id];
  const rgbState = simResult.rgbLedStates?.[comp.id];
  const motorState = simResult.motorStates?.[comp.id];
  const icLogicState = simResult.icLogicStates?.[comp.id];

  const bandCount: 4 | 5 = comp.bandCount ?? device.defaultBandCount ?? 4;
  const parsedLive = isResistor
    ? parseResistanceInput(valueInput)
    : parseEngineeringValue(valueInput, device.unit);
  const liveValid = parsedLive !== null && parsedLive > 0;
  const effectiveOhms = isResistor
    ? liveValid && parsedLive
      ? parsedLive
      : comp.numericValue ?? device.defaultNumericValue ?? 1000
    : 0;

  const commitValue = (raw?: string) => {
    const targetVal = raw ?? valueInput;
    const res = updateComponentValue(comp.id, targetVal);
    if (res.valid && res.formatted) {
      setValueInput(res.formatted);
      setValueError(false);
      setEditingHeaderValue(false);
    } else {
      setValueError(true);
    }
  };

  // Purely non-value hardware interactive controls (switches, wipers, IoT sensors, LED/7-Seg colors, MCU/BlackBox).
  // The old top-left "تنظیمات و مقدار قطعه" value box is permanently removed in BOTH 2D and 3D!
  const hasHardwareControls = Boolean(
    isBlankBjt ||
      isBlankMosfet ||
      isPot ||
      isTrimmerCap ||
      isCrystal ||
      isSwitch ||
      isSpdt ||
      isDip4 ||
      isLdr ||
      isNtc ||
      isSevenSeg ||
      isRgbLed ||
      isDcMotor ||
      icLogicState ||
      isLed ||
      hasLegacyIotCard ||
      isBbx
  );

  const baseVisibleParamFields = familyFields
    ? familyFields
    : paramFilter === 'all'
      ? PARAM15_FIELDS
      : PARAM15_FIELDS.filter((f) => f.group === paramFilter);

  const visibleParamFields = ensureRatingsInDatasheetFields(
    baseVisibleParamFields,
    factoryParams,
    familyFields ? 'all' : paramFilter
  );

  const handleResetField = (key: NumericParam15Key) => {
    if (isCustomBlank) {
      clearComponentParam15Key(comp.id, key);
      return;
    }
    const factoryVal = (factoryParams as unknown as Record<string, unknown>)[key];
    if (typeof factoryVal === 'number' && Number.isFinite(factoryVal)) {
      updateComponentParam15(comp.id, key, factoryVal);
    }
  };

  const handleResetParams = () => {
    resetComponentDatasheet(comp.id);
    setResetTick((n) => n + 1);
  };

  const paramFilterTabs: Array<{ id: ParamFilterId; label: string }> = [
    { id: 'all', label: t.dsParamAll },
    { id: 'electrical', label: t.param15Tabs.electrical },
    { id: 'parasitics', label: t.param15Tabs.parasitics },
    { id: 'thermal', label: t.param15Tabs.thermal },
    { id: 'noise', label: t.param15Tabs.noise },
  ];

  const tempC = telem?.tempC ?? 25;
  const tempRatio = Math.min(1, Math.max(0, (tempC - 25) / Math.max(25, params15.maxTempC - 25)));

  return (
    <div
      className="vc-modal-backdrop vc-ds-fullpage-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          closeDatasheetModal();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${comp.designator} ${device.partNumber}`}
        className="vc-datasheet-modal vc-ds-fullpage"
        data-testid="datasheet-modal"
      >
        {/* ==================== CST STEEL-BLUE HEADER ==================== */}
        <header className="vc-ds-header">
          <div className="vc-ds-header-top">
            <div className="vc-ds-identity">
              <span className="vc-ds-desig eng-ltr">{comp.designator}</span>
              <div className="vc-ds-title-block">
                <div className="vc-ds-title-row">
                  <span className="vc-ds-part eng-ltr">{device.partNumber}</span>
                  <span className="vc-ds-pkg eng-ltr">{device.packageName}</span>
                  {isEdited && (
                    <span className="vc-ds-edited-pill" data-testid="ds-edited-badge">
                      {t.dsEditedBadge}
                    </span>
                  )}
                  {isCustomBlank && (
                    <span className="vc-ds-blank-pill" data-testid="ds-blank-badge">
                      {t.dsBlankBadge}
                    </span>
                  )}
                  {isBurned && (
                    <span className="vc-ds-burn-pill">
                      <Flame size={11} />
                      <span>{t.inspectorHealthBurned}</span>
                    </span>
                  )}
                </div>
                <div className="vc-ds-subtitle">
                  <MathText text={lang === 'fa' ? device.nameFa : device.nameEn} />
                  {comp.value &&
                    (isHeaderValueEditable ? (
                      editingHeaderValue ? (
                        <input
                          ref={headerValueInputRef}
                          type="text"
                          className={`vc-ds-header-val-input eng-ltr ${valueError ? 'invalid' : ''}`}
                          value={valueInput}
                          onChange={(e) => {
                            setValueInput(e.target.value);
                            setValueError(false);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitValue();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              setValueInput(comp.value);
                              setValueError(false);
                              setEditingHeaderValue(false);
                            }
                          }}
                          onBlur={() => {
                            if (valueInput.trim() && valueInput.trim() !== comp.value) {
                              commitValue();
                            } else {
                              setEditingHeaderValue(false);
                            }
                          }}
                          aria-label={t.inspectorValue}
                          data-testid="ds-header-value-input"
                        />
                      ) : (
                        <button
                          type="button"
                          className="vc-ds-val-chip vc-ds-val-chip-editable eng-ltr"
                          onClick={() => {
                            setValueInput(comp.value);
                            setValueError(false);
                            setEditingHeaderValue(true);
                          }}
                          title={lang === 'fa' ? 'برای ویرایش مقدار کلیک کنید' : 'Click to edit value'}
                          data-testid="ds-header-value-btn"
                        >
                          {comp.value}
                        </button>
                      )
                    ) : (
                      <span className="vc-ds-val-chip eng-ltr">{comp.value}</span>
                    ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="vc-ds-close-btn"
              onClick={closeDatasheetModal}
              aria-label={t.pickClose}
              title={`${t.pickClose} (Esc)`}
              data-testid="datasheet-modal-close"
            >
              <X size={16} />
            </button>
          </div>

          {/* Fused 2-Tab Navigation Bar */}
          <div className="vc-ds-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'datasheet'}
              className={`vc-ds-tab ${activeTab === 'datasheet' ? 'active' : ''}`}
              onClick={() => setDatasheetModalTab('datasheet')}
              data-testid="datasheet-tab-datasheet"
            >
              <FileText size={14} />
              <span>{t.dsTabDatasheet}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pinout'}
              className={`vc-ds-tab ${activeTab === 'pinout' ? 'active' : ''}`}
              onClick={() => setDatasheetModalTab('pinout')}
              data-testid="datasheet-tab-pinout"
            >
              <Pin size={14} />
              <span>{t.dsTabPinout}</span>
              <span className="vc-ds-tab-badge eng-ltr">
                {connectedCount}/{pinRows.length}
              </span>
            </button>
          </div>
        </header>

        {/* ==================== MODAL BODY ==================== */}
        <div className="vc-ds-body vc-scroll">
          {activeTab === 'datasheet' ? (
            <div className="vc-ds-grid vc-ds-grid-full no-controls">
              {/* START COLUMN: Large 2D/3D Package + IEEE Schematic + Live Electrical Telemetry */}
              <div className="vc-ds-col-left">
                <DatasheetHeroPanel
                  device={device}
                  theme={theme}
                  t={t}
                  valueLabel={comp.value}
                  overrideOhms={isResistor ? effectiveOhms : comp.numericValue}
                  overrideBandCount={isResistor && hasColorBands ? bandCount : undefined}
                  ledColor={params15.ledColor}
                />

                {/* Live Electrical Telemetry Card */}
                <section className="vc-ds-card vc-ds-telem-card" data-testid="ds-live-telemetry">
                  <div className="vc-ds-card-head">
                    <span className="vc-ds-card-title">
                      <Activity size={13} style={{ color: 'var(--accent)' }} />
                      <span>{t.dsLiveTelemetryTitle}</span>
                    </span>
                    {isBurned ? (
                      <span className="vc-badge vc-badge-danger" style={{ fontSize: 10 }}>
                        <Flame size={10} />
                        <span>{t.dsStatusBurned}</span>
                      </span>
                    ) : isShorted ? (
                      <span className="vc-badge vc-badge-danger" style={{ fontSize: 10 }}>
                        <AlertTriangle size={10} />
                        <span>{t.dsStatusShort}</span>
                      </span>
                    ) : (
                      <span className="vc-badge vc-badge-emerald" style={{ fontSize: 10 }}>
                        <CheckCircle2 size={10} />
                        <span>{t.dsStatusSafe}</span>
                      </span>
                    )}
                  </div>

                  <div className="vc-ds-telem-grid">
                    <div className="vc-ds-telem-cell">
                      <span className="vc-ds-telem-lbl">{t.dsTelemetryVoltage}</span>
                      <span className="vc-ds-telem-val eng-ltr">
                        {formatVoltage(telem?.voltageV)}
                      </span>
                    </div>
                    <div className="vc-ds-telem-cell">
                      <span className="vc-ds-telem-lbl">{t.dsTelemetryCurrent}</span>
                      <span className="vc-ds-telem-val eng-ltr">
                        {formatCurrent(telem?.currentA)}
                      </span>
                    </div>
                    <div className="vc-ds-telem-cell">
                      <span className="vc-ds-telem-lbl">{t.dsTelemetryPower}</span>
                      <span className="vc-ds-telem-val eng-ltr">
                        {formatPower(telem?.powerW)}
                      </span>
                    </div>
                    <div className="vc-ds-telem-cell">
                      <span className="vc-ds-telem-lbl">
                        <Thermometer size={11} style={{ verticalAlign: -1, marginInlineEnd: 3 }} />
                        {t.dsTelemetryTemp}
                      </span>
                      <span
                        className="vc-ds-telem-val eng-ltr"
                        style={{
                          color:
                            isBurned || tempRatio > 0.8
                              ? 'var(--danger)'
                              : tempRatio > 0.45
                                ? 'var(--amber)'
                                : 'var(--emerald)',
                        }}
                      >
                        {tempC.toFixed(1)} °C
                      </span>
                    </div>
                  </div>

                  {isBurned && (
                    <div className="vc-ds-burn-box">
                      <div className="vc-ds-burn-reason">
                        <Flame size={13} />
                        <span>
                          {burnReason ? t.burnReasons[burnReason] : t.inspectorHealthBurned}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="vc-btn vc-btn-danger"
                        style={{ height: 28, fontSize: 11.5, paddingInline: 10 }}
                        onClick={() => repairComponent(comp.id)}
                        data-testid="ds-repair-btn"
                      >
                        <Wrench size={12} />
                        <span>{t.inspectorRepairPart}</span>
                      </button>
                    </div>
                  )}
                </section>

                {/* Compact Non-Value Hardware Controls ONLY (switches, wipers, IoT sensors, LED/7-Seg colors, BlackBox/MCU) */}
                {hasHardwareControls && (
                  <section className="vc-ds-card vc-ds-hw-controls-card" data-testid="ds-hardware-controls">
                    {/* Custom Blank BJT: Switchable NPN / PNP */}
                    {isBlankBjt && (() => {
                      const mode = params15.bjtPolarity === 'pnp' ? 'pnp' : 'npn';
                      return (
                        <div className="vc-field" data-testid="ds-blank-bjt-polarity">
                          <div className="vc-field-label">
                            <span>{t.dsPolarityLabel}</span>
                            <span className="vc-badge vc-badge-accent eng-ltr">{mode.toUpperCase()}</span>
                          </div>
                          <div className="vc-seg" style={{ width: '100%' }} dir="ltr">
                            <button
                              type="button"
                              className={`vc-seg-btn ${mode === 'npn' ? 'active' : ''}`}
                              style={{ flex: 1, justifyContent: 'center' }}
                              onClick={() => setCustomComponentPolarity(comp.id, 'npn')}
                              data-testid="ds-bjt-polarity-npn"
                            >
                              NPN
                            </button>
                            <button
                              type="button"
                              className={`vc-seg-btn ${mode === 'pnp' ? 'active' : ''}`}
                              style={{ flex: 1, justifyContent: 'center' }}
                              onClick={() => setCustomComponentPolarity(comp.id, 'pnp')}
                              data-testid="ds-bjt-polarity-pnp"
                            >
                              PNP
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Custom Blank MOSFET: Switchable N-Channel / P-Channel */}
                    {isBlankMosfet && (() => {
                      const mode = params15.mosfetChannel === 'pch' ? 'pch' : 'nch';
                      return (
                        <div className="vc-field" data-testid="ds-blank-mosfet-channel">
                          <div className="vc-field-label">
                            <span>{t.dsPolarityLabel}</span>
                            <span className="vc-badge vc-badge-accent eng-ltr">
                              {mode === 'pch' ? 'P-CH' : 'N-CH'}
                            </span>
                          </div>
                          <div className="vc-seg" style={{ width: '100%' }} dir="ltr">
                            <button
                              type="button"
                              className={`vc-seg-btn ${mode === 'nch' ? 'active' : ''}`}
                              style={{ flex: 1, justifyContent: 'center' }}
                              onClick={() => setCustomComponentPolarity(comp.id, 'nch')}
                              data-testid="ds-mosfet-polarity-nch"
                            >
                              N-Channel
                            </button>
                            <button
                              type="button"
                              className={`vc-seg-btn ${mode === 'pch' ? 'active' : ''}`}
                              style={{ flex: 1, justifyContent: 'center' }}
                              onClick={() => setCustomComponentPolarity(comp.id, 'pch')}
                              data-testid="ds-mosfet-polarity-pch"
                            >
                              P-Channel
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Potentiometer Wiper Slider */}
                    {isPot && (
                      <div className="vc-field">
                        <div className="vc-field-label">
                          <span>{t.inspectorWiper}</span>
                          <span className="eng-ltr" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                            {Math.round((params15.wiperPosition ?? 0.5) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round((params15.wiperPosition ?? 0.5) * 100)}
                          onChange={(e) => setPotentiometerWiper(comp.id, Number(e.target.value) / 100)}
                          style={{ width: '100%', accentColor: 'var(--accent)', cursor: 'pointer' }}
                          data-testid="inspector-wiper-slider"
                        />
                        <div
                          className="eng-ltr"
                          style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)' }}
                        >
                          <span>R1-W: {formatResistance((params15.nominalValue || 10_000) * (params15.wiperPosition ?? 0.5))}</span>
                          <span>RW-3: {formatResistance((params15.nominalValue || 10_000) * (1 - (params15.wiperPosition ?? 0.5)))}</span>
                        </div>
                      </div>
                    )}

                    {/* Phase 52: Live RF Trimmer Capacitor (5-50 pF) Rotary Slider */}
                    {isTrimmerCap && (() => {
                      const cMinPf = ((params15.trimmerMinCapF ?? 5e-12) * 1e12);
                      const cMaxPf = ((params15.trimmerMaxCapF ?? 50e-12) * 1e12);
                      const w = params15.wiperPosition ?? 0.5;
                      const cCurPf = cMinPf + w * (cMaxPf - cMinPf);
                      return (
                        <div className="vc-field">
                          <div className="vc-field-label">
                            <span>{lang === 'fa' ? 'تنظیم خازن تریمر RF' : 'RF Trimmer Rotor Tuning'}</span>
                            <span className="eng-ltr" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                              {cCurPf.toFixed(1)} pF ({Math.round(w * 100)}%)
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round(w * 100)}
                            onChange={(e) => setPotentiometerWiper(comp.id, Number(e.target.value) / 100)}
                            style={{ width: '100%', accentColor: 'var(--accent)', cursor: 'pointer' }}
                            data-testid="inspector-trimmer-cap-slider"
                          />
                          <div
                            className="eng-ltr"
                            style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)' }}
                          >
                            <span>Min: {cMinPf.toFixed(0)} pF</span>
                            <span>Max: {cMaxPf.toFixed(0)} pF</span>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Phase 52: Quartz Crystal Frequency Selector (32.768 kHz / 4 MHz / 16 MHz) */}
                    {isCrystal && (
                      <div className="vc-field">
                        <div className="vc-field-label">
                          <span>{lang === 'fa' ? 'فرکانس تشدید کریستال کوارتز' : 'Quartz Crystal Frequency'}</span>
                          <span className="eng-ltr" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                            {comp.value}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {[
                            { label: '32.768 kHz', hz: 32_768 },
                            { label: '4 MHz', hz: 4_000_000 },
                            { label: '16 MHz', hz: 16_000_000 },
                          ].map((preset) => {
                            const active = Math.abs((comp.numericValue ?? params15.nominalValue) - preset.hz) < 100;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                className={`vc-btn ${active ? 'vc-btn-primary' : 'vc-btn-ghost'}`}
                                style={{ fontSize: 11, padding: '4px 10px' }}
                                onClick={() => {
                                  updateComponentValue(comp.id, preset.label);
                                  updateComponentParam15(comp.id, 'nominalValue', preset.hz);
                                }}
                              >
                                <span className="eng-ltr">{preset.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Tactile Switch */}
                    {isSwitch && (
                      <div className="vc-field">
                        <div className="vc-field-label">{t.inspectorSwitchToggle}</div>
                        <button
                          type="button"
                          className={`vc-btn ${params15.switchClosed ? 'vc-btn-active' : 'vc-btn-surface'}`}
                          style={{ width: '100%' }}
                          onClick={() => toggleSwitchState(comp.id)}
                          data-testid="inspector-switch-toggle"
                        >
                          {params15.switchClosed ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                          <span>{params15.switchClosed ? t.inspectorSwitchClosed : t.inspectorSwitchOpen}</span>
                        </button>
                      </div>
                    )}

                    {/* SPDT Slide Switch */}
                    {isSpdt && (
                      <div className="vc-field" data-testid="inspector-spdt-controls">
                        <div className="vc-field-label">
                          <span>{lang === 'fa' ? 'وضعیت کلید کشویی SPDT' : 'SPDT Slide Position'}</span>
                          <span className="vc-badge vc-badge-accent eng-ltr">
                            {params15.switchClosed ? 'POS 2 (2–COM)' : 'POS 1 (1–COM)'}
                          </span>
                        </div>
                        <div className="vc-seg" style={{ width: '100%' }}>
                          <button
                            type="button"
                            className={`vc-seg-btn ${!params15.switchClosed ? 'active' : ''}`}
                            style={{ flex: 1, justifyContent: 'center' }}
                            onClick={() => {
                              if (params15.switchClosed) toggleSwitchState(comp.id);
                            }}
                            data-testid="inspector-spdt-pos1"
                          >
                            <span className="eng-ltr">POS 1 (1↔COM)</span>
                          </button>
                          <button
                            type="button"
                            className={`vc-seg-btn ${params15.switchClosed ? 'active' : ''}`}
                            style={{ flex: 1, justifyContent: 'center' }}
                            onClick={() => {
                              if (!params15.switchClosed) toggleSwitchState(comp.id);
                            }}
                            data-testid="inspector-spdt-pos2"
                          >
                            <span className="eng-ltr">POS 2 (2↔COM)</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 4-Bit DIP Switch */}
                    {isDip4 && (() => {
                      const rawDip = iotCfg.dipStates;
                      const dipStates: [boolean, boolean, boolean, boolean] =
                        Array.isArray(rawDip) && rawDip.length === 4
                          ? [Boolean(rawDip[0]), Boolean(rawDip[1]), Boolean(rawDip[2]), Boolean(rawDip[3])]
                          : [false, false, false, false];
                      const decValue =
                        (dipStates[0] ? 1 : 0) +
                        (dipStates[1] ? 2 : 0) +
                        (dipStates[2] ? 4 : 0) +
                        (dipStates[3] ? 8 : 0);
                      const binStr = [dipStates[3], dipStates[2], dipStates[1], dipStates[0]]
                        .map((b) => (b ? '1' : '0'))
                        .join('');
                      const toggleBit = (idx: number) => {
                        const next: [boolean, boolean, boolean, boolean] = [...dipStates];
                        next[idx] = !next[idx];
                        updateIotConfig(comp.id, { dipStates: next });
                      };
                      return (
                        <div className="vc-p14-card" data-testid="inspector-dip4-controls">
                          <div className="vc-field-label">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <Binary size={13} style={{ color: '#a78bfa' }} />
                              {lang === 'fa' ? 'دیپ‌سوئیچ ۴ بیتی (BCD / باینری)' : '4-Bit DIP Switch'}
                            </span>
                            <span className="vc-badge vc-badge-accent eng-ltr" data-testid="inspector-dip4-readout">
                              {binStr}₂ = {decValue}
                            </span>
                          </div>
                          <div className="vc-dip4-grid" dir="ltr">
                            {dipStates.map((on, idx) => (
                              <button
                                key={idx}
                                type="button"
                                className={`vc-dip4-btn ${on ? 'on' : ''}`}
                                onClick={() => toggleBit(idx)}
                                data-testid={`inspector-dip4-sw${idx + 1}`}
                              >
                                <span className="vc-dip4-num">SW{idx + 1}</span>
                                <span className="vc-dip4-track">
                                  <span className="vc-dip4-knob" />
                                </span>
                                <span className="vc-dip4-state">{on ? 'ON' : 'OFF'}</span>
                              </button>
                            ))}
                          </div>
                          <div style={{ display: 'flex', gap: 5 }}>
                            <button
                              type="button"
                              className="vc-chip eng-ltr"
                              style={{ flex: 1, justifyContent: 'center' }}
                              onClick={() => updateIotConfig(comp.id, { dipStates: [false, false, false, false] })}
                            >
                              0000 (0)
                            </button>
                            <button
                              type="button"
                              className="vc-chip eng-ltr"
                              style={{ flex: 1, justifyContent: 'center' }}
                              onClick={() => updateIotConfig(comp.id, { dipStates: [true, true, true, true] })}
                            >
                              1111 (15)
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {/* LED Color Swatches */}
                    {isLed && (
                      <div className="vc-field">
                        <div className="vc-field-label">{t.inspectorLedColor}</div>
                        <div className="vc-swatch-row" style={{ gap: 8 }}>
                          {LED_COLORS.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              className={`vc-swatch ${(params15.ledColor ?? 'red') === c.id ? 'active' : ''}`}
                              style={{ width: 22, height: 22, backgroundColor: c.hex }}
                              onClick={() => setLedColor(comp.id, c.id)}
                              title={c.id.toUpperCase()}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* GL5528 LDR Slider */}
                    {isLdr && (() => {
                      const opticalLux = simResult.components[comp.id]?.effectiveLightLux;
                      const manualLux =
                        typeof params15.lightLux === 'number'
                          ? params15.lightLux
                          : typeof iotCfg.lightLux === 'number'
                            ? iotCfg.lightLux
                            : 100;
                      const displayedLux =
                        typeof opticalLux === 'number' ? opticalLux : manualLux;
                      const liveR = computeLdrResistanceOhms(displayedLux);
                      const setLux = (val: number, skipHistory = false) => {
                        const clamped = Math.max(1, Math.min(1000, Math.round(val)));
                        updateComponentParam15(comp.id, 'lightLux', clamped, { skipHistory });
                        updateIotConfig(comp.id, { lightLux: clamped });
                      };
                      return (
                        <div className="vc-p14-card" data-testid="inspector-ldr-controls">
                          <div className="vc-field-label">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <Sun size={13} style={{ color: '#f59e0b' }} />
                              {typeof opticalLux === 'number'
                                ? lang === 'fa'
                                  ? 'نور دریافتی ۳بعدی (LDR)'
                                  : 'Live 3D Optical Light (LDR)'
                                : lang === 'fa'
                                  ? 'شدت نور محیط (LDR)'
                                  : 'Ambient Light (LDR)'}
                            </span>
                            <span className="vc-badge vc-badge-accent eng-ltr">
                              {Math.round(displayedLux)} lux
                            </span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={1000}
                            step={1}
                            value={Math.round(manualLux)}
                            onPointerDown={() => {
                              sliderHistoryPushedRef.current = false;
                            }}
                            onPointerUp={() => {
                              sliderHistoryPushedRef.current = false;
                            }}
                            onChange={(e) => {
                              const skip = sliderHistoryPushedRef.current;
                              sliderHistoryPushedRef.current = true;
                              setLux(Number(e.target.value), skip);
                            }}
                            className="vc-learn-range"
                            data-testid="inspector-ldr-slider"
                          />
                          <div className="vc-pin-row">
                            <span style={{ fontSize: 10.8, color: 'var(--text-secondary)' }}>
                              {lang === 'fa' ? 'مقاومت لحظه‌ای CdS' : 'Live CdS Resistance'}
                            </span>
                            <span className="vc-badge vc-badge-emerald eng-ltr" data-testid="inspector-ldr-ohms">
                              {formatResistance(liveR)}
                            </span>
                          </div>
                          <div className="vc-chip-row">
                            {[
                              { v: 5, l: lang === 'fa' ? 'تاریک (5)' : 'Dark (5)' },
                              { v: 100, l: lang === 'fa' ? 'اتاق (100)' : 'Room (100)' },
                              { v: 800, l: lang === 'fa' ? 'روشن (800)' : 'Bright (800)' },
                            ].map((p) => (
                              <button key={p.v} type="button" className="vc-chip" onClick={() => setLux(p.v)}>
                                {p.l}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* MF52-103 NTC Slider */}
                    {isNtc && (() => {
                      const ambTemp =
                        typeof params15.ambientTempC === 'number'
                          ? params15.ambientTempC
                          : typeof iotCfg.ambientTempC === 'number'
                            ? iotCfg.ambientTempC
                            : 25;
                      const liveR = computeNtcResistanceOhms(ambTemp);
                      const setTemp = (val: number, skipHistory = false) => {
                        const clamped = Math.max(-10, Math.min(100, Math.round(val)));
                        updateComponentParam15(comp.id, 'ambientTempC', clamped, { skipHistory });
                        updateIotConfig(comp.id, { ambientTempC: clamped });
                      };
                      return (
                        <div className="vc-p14-card" data-testid="inspector-ntc-controls">
                          <div className="vc-field-label">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <Thermometer size={13} style={{ color: '#ef4444' }} />
                              {lang === 'fa' ? 'دمای محیط (NTC B=3950K)' : 'Temperature (NTC)'}
                            </span>
                            <span className="vc-badge vc-badge-accent eng-ltr">{Math.round(ambTemp)} °C</span>
                          </div>
                          <input
                            type="range"
                            min={-10}
                            max={100}
                            step={1}
                            value={Math.round(ambTemp)}
                            onPointerDown={() => {
                              sliderHistoryPushedRef.current = false;
                            }}
                            onPointerUp={() => {
                              sliderHistoryPushedRef.current = false;
                            }}
                            onChange={(e) => {
                              const skip = sliderHistoryPushedRef.current;
                              sliderHistoryPushedRef.current = true;
                              setTemp(Number(e.target.value), skip);
                            }}
                            className="vc-learn-range"
                            data-testid="inspector-ntc-slider"
                          />
                          <div className="vc-pin-row">
                            <span style={{ fontSize: 10.8, color: 'var(--text-secondary)' }}>
                              {lang === 'fa' ? 'مقاومت لحظه‌ای NTC' : 'Live NTC Resistance'}
                            </span>
                            <span className="vc-badge vc-badge-emerald eng-ltr" data-testid="inspector-ntc-ohms">
                              {formatResistance(liveR)}
                            </span>
                          </div>
                          <div className="vc-chip-row">
                            {[{ v: 5, l: '5 °C' }, { v: 25, l: '25 °C' }, { v: 65, l: '65 °C' }].map((p) => (
                              <button key={p.v} type="button" className="vc-chip eng-ltr" onClick={() => setTemp(p.v)}>
                                {p.l}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* 7-Segment Live Output & 6-Color Picker */}
                    {isSevenSeg && (() => {
                      const activeSegColor = (
                        sevenSegState?.ledColor ?? params15.sevenSegColor ?? 'red'
                      ) as SevenSegColorId;
                      const segHex = SEVEN_SEG_COLOR_HEX[activeSegColor] ?? '#ff2b2b';
                      const seg = sevenSegState ?? {
                        a: 0, b: 0, c: 0, d: 0, e: 0, f: 0, g: 0, dp: 0,
                        digitChar: ' ', ledColor: activeSegColor,
                      };
                      const segStroke = (v: number) => (v > 0.15 ? segHex : 'rgba(148,163,184,0.18)');
                      return (
                        <div className="vc-p14-card" data-testid="inspector-7seg-live">
                          <div className="vc-field-label">
                            <span>{lang === 'fa' ? 'نمایشگر سون‌سگمنت زنده' : 'Live 7-Segment Output'}</span>
                            <span className="vc-badge eng-ltr" style={{ fontWeight: 800, color: segHex, borderColor: `${segHex}88` }}>
                              {seg.digitChar.trim() ? `DIGIT: ${seg.digitChar}` : 'OFF'}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <svg
                              viewBox="0 0 64 88"
                              width="50"
                              height="68"
                              direction="ltr"
                              className="eng-ltr"
                              style={{ background: '#090d14', borderRadius: 6, border: '1px solid var(--border-subtle)', flexShrink: 0 }}
                            >
                              <path d="M 16 12 L 42 12" stroke={segStroke(seg.a)} strokeWidth="5.5" strokeLinecap="round" />
                              <path d="M 46 16 L 46 40" stroke={segStroke(seg.b)} strokeWidth="5.5" strokeLinecap="round" />
                              <path d="M 46 48 L 46 72" stroke={segStroke(seg.c)} strokeWidth="5.5" strokeLinecap="round" />
                              <path d="M 16 76 L 42 76" stroke={segStroke(seg.d)} strokeWidth="5.5" strokeLinecap="round" />
                              <path d="M 12 48 L 12 72" stroke={segStroke(seg.e)} strokeWidth="5.5" strokeLinecap="round" />
                              <path d="M 12 16 L 12 40" stroke={segStroke(seg.f)} strokeWidth="5.5" strokeLinecap="round" />
                              <path d="M 16 44 L 42 44" stroke={segStroke(seg.g)} strokeWidth="5.5" strokeLinecap="round" />
                              <circle cx="55" cy="76" r="3.4" fill={segStroke(seg.dp)} />
                            </svg>
                            <div className="vc-field" style={{ gap: 6, flex: 1 }}>
                              <div className="vc-field-label">
                                <span>{lang === 'fa' ? 'رنگ نور سگمنت‌ها' : 'Segment LED Color'}</span>
                                <span className="eng-ltr" style={{ fontSize: 10, color: segHex, fontWeight: 700 }}>
                                  {activeSegColor.toUpperCase()}
                                </span>
                              </div>
                              <div className="vc-swatch-row" style={{ gap: 8 }}>
                                {SEVEN_SEG_COLORS.map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    className={`vc-swatch ${activeSegColor === c ? 'active' : ''}`}
                                    style={{ width: 22, height: 22, backgroundColor: SEVEN_SEG_COLOR_HEX[c] }}
                                    onClick={() => setSevenSegColor(comp.id, c)}
                                    title={c.toUpperCase()}
                                    data-testid={`inspector-7seg-color-${c}`}
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* RGB LED Live Mixer */}
                    {isRgbLed && (() => {
                      const st = rgbState ?? { r: 0, g: 0, b: 0, hexColor: '#1e293b' };
                      return (
                        <div className="vc-p14-card" data-testid="inspector-rgb-live">
                          <div className="vc-field-label">
                            <span>{lang === 'fa' ? 'شدت کانال‌های زنده RGB' : 'Live RGB Channels'}</span>
                            <span className="eng-ltr" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, fontWeight: 700 }}>
                              <span style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: st.hexColor, border: '1px solid var(--border-strong)' }} />
                              {st.hexColor.toUpperCase()}
                            </span>
                          </div>
                          {([
                            { label: 'R', val: st.r, color: '#ef4444' },
                            { label: 'G', val: st.g, color: '#22c55e' },
                            { label: 'B', val: st.b, color: '#3b82f6' },
                          ] as const).map((ch) => (
                            <div key={ch.label} className="vc-rgb-bar-row" dir="ltr">
                              <span style={{ width: 14, fontWeight: 800, fontSize: 10.5, color: ch.color }}>{ch.label}</span>
                              <div className="vc-rgb-bar-track">
                                <div className="vc-rgb-bar-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, ch.val)) * 100)}%`, backgroundColor: ch.color }} />
                              </div>
                              <span style={{ width: 34, textAlign: 'right', fontSize: 10, color: 'var(--text-muted)' }}>
                                {Math.round(Math.max(0, Math.min(1, ch.val)) * 100)}%
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })()}

                    {/* Live Motor / Gearbox / Stepper / BLDC Fan Telemetry */}
                    {isDcMotor && (() => {
                      const st = motorState ?? { voltageV: 0, currentA: 0, rpm: 0, direction: 0 as const, shaftAngleRad: 0 };
                      const isStepper = comp.catalogId === 'motor-stepper-28byj48';
                      const dirLabel = st.stalled
                        ? (lang === 'fa' ? 'زیر آستانه' : 'BELOW START')
                        : st.direction > 0
                          ? 'CW ↻'
                          : st.direction < 0
                            ? 'CCW ↺'
                            : 'STOP';
                      return (
                        <div className="vc-p14-card" data-testid="inspector-motor-live">
                          <div className="vc-field-label">
                            <span>
                              {isStepper
                                ? lang === 'fa' ? 'تله‌متری زنده استپر موتور' : 'Live Stepper Telemetry'
                                : comp.catalogId === 'motor-bldc-fan-12v' ||
                                    comp.catalogId === 'fan-mini-2010-5v' ||
                                    comp.catalogId === 'fan-mini-3010-5v'
                                  ? lang === 'fa' ? 'تله‌متری زنده فن BLDC' : 'Live BLDC Fan State'
                                  : lang === 'fa' ? 'تله‌متری زنده موتور DC' : 'Live DC Motor State'}
                            </span>
                            <span className={`vc-badge eng-ltr ${st.direction !== 0 ? 'vc-badge-emerald' : ''}`} style={{ fontWeight: 800 }}>
                              {dirLabel}
                            </span>
                          </div>
                          {isStepper ? (
                            <>
                              <div className="vc-pin-row">
                                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                                  {lang === 'fa' ? 'پله / زاویه شفت' : 'Steps / Shaft Angle'}
                                </span>
                                <span className="vc-badge vc-badge-accent eng-ltr" style={{ fontWeight: 800 }}>
                                  {st.stepperStepCount ?? 0} steps · {(st.stepperAngleDeg ?? 0).toFixed(1)}°
                                </span>
                              </div>
                              <div className="vc-pin-row">
                                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                                  {lang === 'fa' ? 'فازهای فعال (IN1..IN4)' : 'Active Phases (IN1..IN4)'}
                                </span>
                                <span className="vc-badge eng-ltr" style={{ fontWeight: 800 }}>
                                  {((st.stepperPhaseMask ?? 0) >>> 0).toString(2).padStart(4, '0')}
                                </span>
                              </div>
                            </>
                          ) : (
                            <div className="vc-pin-row">
                              <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{lang === 'fa' ? 'سرعت شفت' : 'Shaft Speed'}</span>
                              <span className="vc-badge vc-badge-accent eng-ltr" style={{ fontWeight: 800 }}>
                                {Math.round(Math.abs(st.rpm)).toLocaleString()} RPM
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* CMOS Logic IC Live Pin State */}
                    {icLogicState && (
                      <div className="vc-p14-card" data-testid="inspector-ic-logic-live">
                        <div className="vc-field-label">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Binary size={13} style={{ color: '#a78bfa' }} />
                            {lang === 'fa' ? 'وضعیت منطقی CMOS زنده' : 'Live CMOS Logic'}
                          </span>
                          <span className={`vc-badge eng-ltr ${icLogicState.powered ? 'vc-badge-emerald' : 'vc-badge-danger'}`}>
                            {icLogicState.powered ? `VCC ${icLogicState.vccV.toFixed(1)}V` : 'NO VCC'}
                          </span>
                        </div>
                        {(icLogicState.counterValue !== undefined || icLogicState.decodedDigit) && (
                          <div className="vc-pin-row">
                            <span style={{ fontSize: 10.8, color: 'var(--text-secondary)' }}>{lang === 'fa' ? 'مقدار شمارنده / رقم' : 'Counter / Digit'}</span>
                            <span className="vc-badge vc-badge-accent eng-ltr" style={{ fontWeight: 800 }}>
                              {icLogicState.decodedDigit ?? icLogicState.counterValue}
                            </span>
                          </div>
                        )}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }} dir="ltr">
                          {Object.entries(icLogicState.pinStates).slice(0, 12).map(([pin, lvl]) => (
                            <span key={pin} className={`vc-badge eng-ltr ${lvl === 'H' ? 'vc-badge-emerald' : ''}`} style={{ fontSize: 9.2 }}>
                              {pin}:{lvl}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Embedded & IoT Controls (Arduino / ESP32 / DHT22 / HC-SR04 / PIR / Soil / RFID / LCD / OLED / Servo / Relay / Buzzer) */}
                    {hasLegacyIotCard && (
                      <div className="vc-iot-card" data-testid="inspector-iot-controls">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 800, color: 'var(--emerald)' }}>
                            <Cpu size={13} />
                            <span>{t.categories[device.category]}</span>
                          </span>
                          <span className={`vc-badge ${iotTel?.powered ? 'vc-badge-emerald' : ''}`} style={{ fontSize: 10 }} data-testid="iot-status-badge">
                            {iotTel ? (lang === 'fa' ? iotTel.statusTextFa : iotTel.statusTextEn) : 'IDLE'}
                          </span>
                        </div>

                        {/* Arduino Uno & ESP32 */}
                        {isMcu && (() => {
                          const isUno = comp.catalogId === 'arduino-uno-r3';
                          const usbOn = iotCfg.usbPowered !== false;
                          const powerSrc = iotTel?.powerSource ?? (usbOn ? 'usb' : 'none');
                          const supplyV = iotTel?.supplyVoltageV;
                          const powerLabel =
                            powerSrc === 'usb'
                              ? t.mcuPowerUsb
                              : powerSrc === 'vin'
                                ? `${t.mcuPowerVin}${supplyV ? ` (${supplyV.toFixed(1)}V)` : ''}`
                                : powerSrc === '5v'
                                  ? t.mcuPower5v
                                  : powerSrc === '3v3'
                                    ? t.mcuPower3v3
                                    : t.mcuPowerNone;
                          const powerBadgeClass =
                            powerSrc === 'usb' ? 'vc-badge-emerald' : powerSrc === 'none' ? 'vc-badge-danger' : 'vc-badge-accent';
                          const program = String(iotCfg.program ?? 'blink') as McuProgramMode;
                          const manualPins = isUno
                            ? ['D13', 'D9', 'D8', 'D7', 'D4', 'D2']
                            : ['D2', 'D4', 'D5', 'D13', 'D18', 'D19'];
                          return (
                            <>
                              <div className="vc-pin-row">
                                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{t.mcuPowerSourceLabel}</span>
                                <span className={`vc-badge ${powerBadgeClass}`} style={{ fontSize: 10.2, fontWeight: 700 }} data-testid="mcu-power-source-badge">
                                  {powerLabel}
                                </span>
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 6 }}>
                                <button
                                  type="button"
                                  className={`vc-btn ${usbOn ? 'vc-btn-active' : 'vc-btn-surface'}`}
                                  style={{ height: 29, justifyContent: 'space-between', paddingInline: 9, fontSize: 10.8 }}
                                  onClick={() => updateIotConfig(comp.id, { usbPowered: !usbOn })}
                                  data-testid="mcu-usb-toggle-btn"
                                >
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                    {usbOn ? <Plug size={13} /> : <Unlink size={13} />}
                                    <span>{usbOn ? t.mcuUsbDisconnectBtn : t.mcuUsbConnectBtn}</span>
                                  </span>
                                  <span className="eng-ltr" style={{ fontWeight: 800 }}>{usbOn ? 'ON' : 'OFF'}</span>
                                </button>
                                <button
                                  type="button"
                                  className="vc-btn vc-btn-surface"
                                  style={{ height: 29, paddingInline: 9, fontSize: 11 }}
                                  onClick={() => triggerIotPulse(comp.id, 'reset')}
                                  data-testid="iot-reset-btn"
                                >
                                  <RotateCcw size={13} />
                                  <span>{t.iotResetBtn}</span>
                                </button>
                              </div>
                              <button
                                type="button"
                                className="vc-btn vc-btn-primary"
                                style={{ width: '100%', height: 31, justifyContent: 'center', fontSize: 11.5 }}
                                onClick={() => {
                                  closeDatasheetModal();
                                  openCodeEditor(comp.id);
                                }}
                                data-testid="inspector-open-code-btn"
                              >
                                <Code2 size={14} />
                                <span>{t.inspectorOpenCodeBtn}</span>
                              </button>
                              <div className="vc-field" style={{ gap: 4 }}>
                                <label className="vc-field-label" htmlFor="iot-program-select">{t.iotProgram}</label>
                                <select
                                  id="iot-program-select"
                                  className="vc-input"
                                  style={{ height: 29, fontSize: 11.5 }}
                                  value={program}
                                  onChange={(e) => updateIotConfig(comp.id, { program: e.target.value })}
                                  data-testid="iot-program-select"
                                >
                                  {MCU_PROGRAM_ORDER.map((mode) => (
                                    <option key={mode} value={mode}>{t.iotPrograms[mode]}</option>
                                  ))}
                                </select>
                              </div>
                              {program === 'manual' && (
                                <div className="vc-field" style={{ gap: 4 }}>
                                  <div className="vc-field-label">{t.iotManualGpio}</div>
                                  <div className="vc-iot-gpio-grid">
                                    {manualPins.map((pin) => {
                                      const key = `pin_${pin}`;
                                      const high = Boolean(iotCfg[key]);
                                      return (
                                        <button
                                          key={pin}
                                          type="button"
                                          className={`vc-btn eng-ltr ${high ? 'vc-btn-active' : 'vc-btn-surface'}`}
                                          style={{ height: 26, fontSize: 10.5, justifyContent: 'space-between', paddingInline: 7 }}
                                          onClick={() => updateIotConfig(comp.id, { [key]: !high })}
                                          data-testid={`iot-gpio-${pin}`}
                                        >
                                          <span>{pin}</span>
                                          <strong>{high ? 'HI' : 'LO'}</strong>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </>
                          );
                        })()}

                        {/* DHT22 */}
                        {comp.catalogId === 'sensor-dht22' && (() => {
                          const dTemp = typeof iotCfg.temperatureC === 'number' ? iotCfg.temperatureC : 24.5;
                          const humPct = typeof iotCfg.humidityPct === 'number' ? iotCfg.humidityPct : 48;
                          return (
                            <>
                              <div className="vc-field" style={{ gap: 3 }}>
                                <div className="vc-field-label">
                                  <span>{t.iotTempC}</span>
                                  <span className="eng-ltr" style={{ color: 'var(--accent)', fontWeight: 700 }}>{dTemp.toFixed(1)} °C</span>
                                </div>
                                <input type="range" min={-20} max={80} step={0.5} value={dTemp} onChange={(e) => updateIotConfig(comp.id, { temperatureC: Number(e.target.value) })} className="vc-learn-range" data-testid="iot-dht-temp-slider" />
                              </div>
                              <div className="vc-field" style={{ gap: 3 }}>
                                <div className="vc-field-label">
                                  <span>{t.iotHumidityPct}</span>
                                  <span className="eng-ltr" style={{ color: 'var(--accent)', fontWeight: 700 }}>{Math.round(humPct)}%</span>
                                </div>
                                <input type="range" min={0} max={100} step={1} value={humPct} onChange={(e) => updateIotConfig(comp.id, { humidityPct: Number(e.target.value) })} className="vc-learn-range" data-testid="iot-dht-hum-slider" />
                              </div>
                            </>
                          );
                        })()}

                        {/* HC-SR04 Ultrasonic */}
                        {comp.catalogId === 'sensor-hcsr04' && (() => {
                          const liveDist = iotTel?.distanceCm;
                          const hasTarget = typeof liveDist === 'number' && Number.isFinite(liveDist);
                          return (
                            <>
                              <div className="vc-pin-row" data-testid="inspector-hcsr04-readout">
                                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{t.iotDistanceCm}</span>
                                <span
                                  className={`vc-badge ${hasTarget || lang !== 'fa' ? 'eng-ltr' : ''} ${hasTarget ? 'vc-badge-emerald' : ''}`}
                                  style={{ fontWeight: 800 }}
                                >
                                  {hasTarget
                                    ? `${liveDist.toFixed(1)} cm${iotTel?.echoPulseUs ? ` (${Math.round(iotTel.echoPulseUs)} µs)` : ''}`
                                    : lang === 'fa'
                                      ? 'مسیر باز (بدون مانع)'
                                      : 'NO TARGET / CLEAR'}
                                </span>
                              </div>
                              {!hasTarget && (
                                <button
                                  type="button"
                                  className="vc-btn vc-btn-surface"
                                  style={{ width: '100%', height: 29, justifyContent: 'center', fontSize: 11 }}
                                  onClick={() => addSceneObject('obj-cube', { x: 0, z: 0.16 })}
                                  data-testid="hcsr04-add-target-btn"
                                >
                                  <Box size={13} style={{ color: '#ec4899' }} />
                                  <span>{lang === 'fa' ? 'افزودن مکعب هدف جلوی سنسور' : 'Add Cube Target on Bench'}</span>
                                </button>
                              )}
                            </>
                          );
                        })()}

                        {/* PIR HC-SR501 */}
                        {comp.catalogId === 'sensor-pir-hcsr501' && (() => {
                          const motion = Boolean(iotCfg.motionDetected);
                          return (
                            <button
                              type="button"
                              className={`vc-btn ${motion ? 'vc-btn-danger' : 'vc-btn-surface'}`}
                              style={{ width: '100%', height: 31, justifyContent: 'space-between', paddingInline: 10 }}
                              onClick={() => updateIotConfig(comp.id, { motionDetected: !motion })}
                              data-testid="iot-pir-motion-toggle"
                            >
                              <span>{t.iotMotionToggle}</span>
                              <span className="eng-ltr" style={{ fontWeight: 800 }}>{motion ? 'HIGH 3.3V' : 'LOW 0V'}</span>
                            </button>
                          );
                        })()}

                        {/* Soil Moisture */}
                        {comp.catalogId === 'sensor-soil-moisture' && (() => {
                          const moisture = typeof iotCfg.moisturePct === 'number' ? iotCfg.moisturePct : 42;
                          const thresh = typeof iotCfg.thresholdPct === 'number' ? iotCfg.thresholdPct : 50;
                          return (
                            <>
                              <div className="vc-field" style={{ gap: 3 }}>
                                <div className="vc-field-label">
                                  <span>{t.iotMoisturePct}</span>
                                  <span className="eng-ltr" style={{ color: 'var(--accent)', fontWeight: 700 }}>{Math.round(moisture)}%</span>
                                </div>
                                <input type="range" min={0} max={100} step={1} value={moisture} onChange={(e) => updateIotConfig(comp.id, { moisturePct: Number(e.target.value) })} className="vc-learn-range" data-testid="iot-soil-moisture-slider" />
                              </div>
                              <div className="vc-field" style={{ gap: 3 }}>
                                <div className="vc-field-label">
                                  <span>{t.iotThresholdPct}</span>
                                  <span className="eng-ltr" style={{ color: 'var(--emerald)', fontWeight: 700 }}>{Math.round(thresh)}%</span>
                                </div>
                                <input type="range" min={0} max={100} step={1} value={thresh} onChange={(e) => updateIotConfig(comp.id, { thresholdPct: Number(e.target.value) })} className="vc-learn-range" data-testid="iot-soil-threshold-slider" />
                              </div>
                            </>
                          );
                        })()}

                        {/* RFID RC522 */}
                        {comp.catalogId === 'rfid-rc522' && (() => {
                          const cardState = String(iotCfg.cardPresent ?? 'none');
                          return (
                            <div className="vc-seg" style={{ width: '100%', flexWrap: 'wrap', gap: 3 }}>
                              {[
                                { id: 'none', label: t.iotRfidNone },
                                { id: 'authorized', label: t.iotRfidAuth },
                                { id: 'unknown', label: t.iotRfidUnknown },
                              ].map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  className={`vc-seg-btn ${cardState === opt.id ? 'active' : ''}`}
                                  style={{ flex: '1 1 auto', justifyContent: 'center', fontSize: 10.5 }}
                                  onClick={() => updateIotConfig(comp.id, { cardPresent: opt.id })}
                                  data-testid={`iot-rfid-${opt.id}`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          );
                        })()}

                        {/* LCD 16x4 & OLED 0.96" */}
                        {(comp.catalogId === 'lcd-16x4-green' || comp.catalogId === 'oled-096-i2c') && (() => {
                          const isLcd = comp.catalogId === 'lcd-16x4-green';
                          const blOn = iotCfg.backlightOn !== false;
                          const autoSync = iotCfg.autoDisplayConnected !== false;
                          const lineKeys = isLcd
                            ? (['customLine1', 'customLine2', 'customLine3', 'customLine4'] as const)
                            : (['customLine1', 'customLine2', 'customLine3'] as const);
                          return (
                            <>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                                <button
                                  type="button"
                                  className={`vc-btn ${blOn ? 'vc-btn-active' : 'vc-btn-surface'}`}
                                  style={{ height: 29, justifyContent: 'space-between', paddingInline: 9, fontSize: 11 }}
                                  onClick={() => updateIotConfig(comp.id, { backlightOn: !blOn })}
                                  data-testid="iot-display-backlight-toggle"
                                >
                                  <span>{t.iotBacklight}</span>
                                  <span className="eng-ltr" style={{ fontWeight: 800 }}>{blOn ? 'ON' : 'OFF'}</span>
                                </button>
                                <button
                                  type="button"
                                  className={`vc-btn ${autoSync ? 'vc-btn-active' : 'vc-btn-surface'}`}
                                  style={{ height: 29, justifyContent: 'space-between', paddingInline: 9, fontSize: 11 }}
                                  onClick={() => updateIotConfig(comp.id, { autoDisplayConnected: !autoSync })}
                                  data-testid="iot-display-autosync-toggle"
                                >
                                  <span>{t.iotAutoSync}</span>
                                  <span className="eng-ltr" style={{ fontWeight: 800 }}>{autoSync ? 'ON' : 'OFF'}</span>
                                </button>
                              </div>
                              {!autoSync && (
                                <div className="vc-field" style={{ gap: 4 }}>
                                  <div className="vc-field-label">{t.iotCustomLines}</div>
                                  {lineKeys.map((k, idx) => (
                                    <input
                                      key={k}
                                      type="text"
                                      maxLength={isLcd ? 16 : 20}
                                      className="vc-iot-line-input eng-ltr"
                                      value={String(iotCfg[k] ?? '')}
                                      placeholder={`Line ${idx + 1}`}
                                      onChange={(e) => updateIotConfig(comp.id, { [k]: e.target.value })}
                                      data-testid={`iot-display-line-${idx + 1}`}
                                    />
                                  ))}
                                </div>
                              )}
                            </>
                          );
                        })()}

                        {/* Actuators: SG90 Servo, Relay 1CH, Buzzer 5V */}
                        {(comp.catalogId === 'actuator-servo-sg90' ||
                          comp.catalogId === 'module-relay-1ch' ||
                          comp.catalogId === 'actuator-buzzer-5v') && (() => {
                          const manualTest = Boolean(iotCfg.manualTest);
                          const manualAngle = typeof iotCfg.manualAngleDeg === 'number' ? iotCfg.manualAngleDeg : 90;
                          const liveAngle = iotTel?.servoAngleDeg ?? manualAngle;
                          return (
                            <>
                              <div className="vc-pin-row">
                                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                                  {comp.catalogId === 'actuator-servo-sg90'
                                    ? t.iotServoAngle
                                    : comp.catalogId === 'module-relay-1ch'
                                      ? 'Relay Contact'
                                      : 'Buzzer Tone'}
                                </span>
                                <span className={`vc-badge eng-ltr ${iotTel?.relayClosed || iotTel?.buzzerActive || comp.catalogId === 'actuator-servo-sg90' ? 'vc-badge-emerald' : ''}`}>
                                  {comp.catalogId === 'actuator-servo-sg90'
                                    ? `${Math.round(liveAngle)}°`
                                    : comp.catalogId === 'module-relay-1ch'
                                      ? iotTel?.relayClosed ? 'COM↔NO (CLOSED)' : 'COM↔NC (IDLE)'
                                      : iotTel?.buzzerActive ? `ON (${Math.round(iotTel.buzzerFreqHz ?? 2400)} Hz)` : 'OFF'}
                                </span>
                              </div>
                              <button
                                type="button"
                                className={`vc-btn ${manualTest ? 'vc-btn-active' : 'vc-btn-surface'}`}
                                style={{ width: '100%', height: 29, justifyContent: 'space-between', paddingInline: 9, fontSize: 11 }}
                                onClick={() => updateIotConfig(comp.id, { manualTest: !manualTest })}
                                data-testid="iot-actuator-test-toggle"
                              >
                                <span>{t.iotManualTest}</span>
                                <span className="eng-ltr" style={{ fontWeight: 800 }}>{manualTest ? 'ON' : 'OFF'}</span>
                              </button>
                              {comp.catalogId === 'actuator-servo-sg90' && manualTest && (
                                <div className="vc-field" style={{ gap: 3 }}>
                                  <div className="vc-field-label">
                                    <span>{t.iotServoAngle}</span>
                                    <span className="eng-ltr" style={{ color: 'var(--accent)', fontWeight: 700 }}>{Math.round(manualAngle)}°</span>
                                  </div>
                                  <input type="range" min={0} max={180} step={1} value={manualAngle} onChange={(e) => updateIotConfig(comp.id, { manualAngleDeg: Number(e.target.value) })} className="vc-learn-range" data-testid="iot-servo-angle-slider" />
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}

                    {/* Custom Black-Box DIP IC Live Card + .vcbbx.json Export */}
                    {isBbx && (() => {
                      const bbxDef = getBlackBoxDefinition(comp.catalogId);
                      if (!bbxDef) return null;
                      const bbxState = simResult.blackboxStates?.[comp.id];
                      const accentHex = BLACKBOX_ACCENT_HEX[bbxDef.accent];
                      const powered = Boolean(bbxState?.powered);
                      const activePins = bbxDef.pins.filter((p) => !p.id.startsWith('NC'));
                      const inIds = activePins.filter((p) => p.dir === 'in').map((p) => p.id);
                      const outIds = activePins.filter((p) => p.dir === 'out').map((p) => p.id);
                      const levels = bbxState?.pinLevels ?? {};
                      return (
                        <div className="vc-bbx-inspector-card" style={{ borderColor: `${accentHex}70` }} data-testid="bbx-inspector-panel">
                          <div className="vc-bbx-insp-head">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                              <Package size={14} style={{ color: accentHex, flexShrink: 0 }} />
                              <strong className="eng-ltr" style={{ fontSize: 12, color: accentHex }}>{bbxDef.partCode}</strong>
                              <span className="vc-badge eng-ltr" style={{ fontSize: 9.5 }}>{bbxDef.packageKind.toUpperCase()}</span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                              <span className={`vc-badge ${powered ? 'vc-badge-emerald' : ''}`} style={{ fontSize: 9.8, fontWeight: 800 }}>
                                {powered ? (lang === 'fa' ? 'فعال' : 'LIVE') : (lang === 'fa' ? 'خاموش' : 'OFF')}
                              </span>
                              <button
                                type="button"
                                className="vc-btn vc-btn-surface"
                                style={{ height: 22, paddingInline: 7, fontSize: 10 }}
                                onClick={() => downloadBlackBoxFile(bbxDef)}
                                title={t.bbxExportFileBtn}
                              >
                                <Download size={11} />
                                <span className="eng-ltr">.vcbbx</span>
                              </button>
                            </div>
                          </div>
                          <div className="vc-bbx-pin-badges" dir="ltr">
                            {activePins.map((p) => {
                              const hi = Boolean(levels[p.id]);
                              return (
                                <span key={p.id} className={`vc-bbx-pin-chip ${hi ? 'high' : ''}`}>
                                  {p.label}:{hi ? 'H' : 'L'}
                                </span>
                              );
                            })}
                          </div>
                          {bbxDef.behaviorKind === 'truth-table' && bbxDef.truthTable && bbxDef.truthTable.length > 0 && (
                            <div className="vc-bbx-mini-table-wrap vc-scroll" dir="ltr">
                              <table className="vc-pspice-table eng-ltr">
                                <thead>
                                  <tr>
                                    {inIds.map((id) => <th key={id}>{id}</th>)}
                                    {outIds.map((id) => <th key={id} style={{ color: '#34d399' }}>{id}</th>)}
                                  </tr>
                                </thead>
                                <tbody>
                                  {bbxDef.truthTable.slice(0, 12).map((row, rIdx) => (
                                    <tr key={rIdx}>
                                      {inIds.map((id) => <td key={id}>{row.inputs[id] ?? 0}</td>)}
                                      {outIds.map((id) => (
                                        <td key={id} style={{ fontWeight: 800, color: row.outputs[id] ? '#34d399' : '#94a3b8' }}>
                                          {row.outputs[id] ?? 0}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </section>
                )}
              </div>

              {/* CENTER COLUMN: Full Datasheet Document (Overview, Ratings, Editable Electrical Table, Specs, Pins) */}
              <div className="vc-ds-col-center">
                <section className="vc-ds-card vc-ds-overview-card">
                  <div className="vc-ds-card-head">
                    <span className="vc-ds-card-title">
                      <FileText size={13} style={{ color: 'var(--accent)' }} />
                      <span>{t.dsSummaryTitle}</span>
                    </span>
                    {(device.applicationTagFa || device.applicationTagEn) && (
                      <span className="vc-badge vc-badge-accent" style={{ fontSize: 10 }}>
                        {lang === 'fa'
                          ? device.applicationTagFa ?? device.applicationTagEn
                          : device.applicationTagEn ?? device.applicationTagFa}
                      </span>
                    )}
                  </div>
                  <p className="vc-ds-summary-text">
                    <MathText
                      text={
                        lang === 'fa'
                          ? device.datasheetSummaryFa
                          : device.datasheetSummaryEn
                      }
                    />
                  </p>
                  <p className="vc-ds-summary-sub">
                    <MathText text={lang === 'fa' ? device.descriptionFa : device.descriptionEn} />
                  </p>
                </section>

                <section className="vc-ds-card vc-ds-params-card" data-testid="ds-params-section">
                  <div className="vc-ds-card-head">
                    <span className="vc-ds-card-title">
                      <Sliders size={13} style={{ color: 'var(--accent)' }} />
                      <span>{t.dsElecTableTitle}</span>
                      {isEdited && (
                        <span className="vc-ds-edited-pill" style={{ fontSize: 9.5 }}>
                          {t.dsEditedBadge}
                        </span>
                      )}
                      {isCustomBlank && (
                        <span className="vc-ds-blank-pill" style={{ fontSize: 9.5 }}>
                          {t.dsBlankBadge}
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      className="vc-btn vc-btn-surface"
                      style={{ height: 26, fontSize: 11, paddingInline: 10 }}
                      onClick={handleResetParams}
                      data-testid="ds-reset-params-btn"
                    >
                      <RotateCcw size={12} />
                      <span>{familyFields && !isCustomBlank ? t.dsResetFactory : t.dsResetDefaults}</span>
                    </button>
                  </div>

                  {familyFields && (
                    <div className={`vc-ds-param-hint ${isCustomBlank ? 'blank' : 'factory'}`}>
                      {isCustomBlank ? t.dsBlankHint : t.dsFactorySessionHint}
                    </div>
                  )}

                  {!familyFields && (
                    <div className="vc-ds-filter-pills" role="tablist">
                      {paramFilterTabs.map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={paramFilter === tab.id}
                          className={`vc-ds-pill ${paramFilter === tab.id ? 'active' : ''}`}
                          onClick={() => setParamFilter(tab.id)}
                          data-testid={`ds-param-filter-${tab.id}`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <DatasheetParamTable
                    lang={lang}
                    t={t}
                    fields={visibleParamFields}
                    values={params15}
                    factory={factoryParams}
                    isBlank={isCustomBlank}
                    enteredKeys={comp.blankEnteredKeys}
                    onCommit={(key, value) => updateComponentParam15(comp.id, key, value)}
                    onClear={(key) => clearComponentParam15Key(comp.id, key)}
                    onResetField={handleResetField}
                    resetSignal={`${comp.id}:${resetTick}`}
                  />
                </section>

                <DatasheetSpecsTable device={device} t={t} />
                <DatasheetPinTable device={device} t={t} />
              </div>
            </div>
          ) : (
            /* ==================== TAB 2: PINOUT & CIRCUIT NETS ==================== */
            <div className="vc-ds-pinout-pane">
              <div className="vc-ds-pinout-toolbar">
                <div className="vc-ds-search-wrap">
                  <Search size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  <input
                    type="text"
                    className="vc-ds-search-input"
                    placeholder={t.dsPinSearchPlaceholder}
                    value={pinSearch}
                    onChange={(e) => setPinSearch(e.target.value)}
                    data-testid="ds-pinout-search"
                  />
                  {pinSearch && (
                    <button
                      type="button"
                      className="vc-ds-search-clear"
                      onClick={() => setPinSearch('')}
                      aria-label="Clear search"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                <div className="vc-ds-filter-pills">
                  <button
                    type="button"
                    className={`vc-ds-pill ${pinFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setPinFilter('all')}
                    data-testid="ds-pinout-filter-all"
                  >
                    {t.dsPinFilterAll} ({pinRows.length})
                  </button>
                  <button
                    type="button"
                    className={`vc-ds-pill ${pinFilter === 'connected' ? 'active' : ''}`}
                    onClick={() => setPinFilter('connected')}
                    data-testid="ds-pinout-filter-connected"
                  >
                    {t.dsPinFilterConnected} ({connectedCount})
                  </button>
                  <button
                    type="button"
                    className={`vc-ds-pill ${pinFilter === 'unconnected' ? 'active' : ''}`}
                    onClick={() => setPinFilter('unconnected')}
                    data-testid="ds-pinout-filter-unconnected"
                  >
                    {t.dsPinFilterUnconnected} ({pinRows.length - connectedCount})
                  </button>
                </div>

                <span className="vc-badge" style={{ fontSize: 10.5, flexShrink: 0 }}>
                  {t.dsRotationLabel}:{' '}
                  <span className="eng-ltr-inline">{comp.rotationDeg}°</span>
                </span>
              </div>

              <div className="vc-ds-table-wrap">
                <table className="vc-ds-pinout-table" data-testid="ds-pinout-table">
                  <thead>
                    <tr>
                      <th>{t.dsColPinId}</th>
                      <th>{t.dsColFunction}</th>
                      <th>{t.dsColHoleSocket}</th>
                      <th>{t.dsColNet}</th>
                      <th>{t.dsColLiveVoltage}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPinRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="vc-ds-empty-row">
                          {t.dsPinNoMatch}
                        </td>
                      </tr>
                    ) : (
                      filteredPinRows.map((row) => (
                        <tr
                          key={row.pinId}
                          className={row.isConnected ? 'connected' : 'unconnected'}
                        >
                          <td>
                            <span className="vc-ds-pin-id eng-ltr">{row.pinId}</span>
                          </td>
                          <td>
                            <span className="vc-ds-pin-fn">{row.name}</span>
                            {row.polarity !== 'neutral' && (
                              <span
                                className={`vc-ds-pol-dot ${row.polarity}`}
                                title={row.polarity}
                              >
                                {row.polarity === 'positive' ? '+' : '−'}
                              </span>
                            )}
                          </td>
                          <td>
                            <span
                              className={`vc-ds-hole-chip eng-ltr ${
                                row.holeDisplay === 'SOCKET' ? 'socket' : ''
                              }`}
                            >
                              {row.holeDisplay}
                            </span>
                          </td>
                          <td>
                            {row.netId ? (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                <span
                                  className={`vc-ds-net-chip eng-ltr ${
                                    row.isConnected ? 'linked' : 'local'
                                  }`}
                                >
                                  {row.netId}
                                </span>
                                {row.connectedPeers && row.connectedPeers.length > 0 && (
                                  <span
                                    className="vc-badge vc-badge-emerald eng-ltr"
                                    style={{ fontSize: 9.5, padding: '1px 6px' }}
                                  >
                                    → {row.connectedPeers.join(', ')}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="vc-ds-unconn">{t.dsPinUnconnected}</span>
                            )}
                          </td>
                          <td>
                            <span
                              className={`vc-ds-volt-val eng-ltr ${
                                row.voltageV !== undefined && Math.abs(row.voltageV) > 0.05
                                  ? 'active'
                                  : ''
                              }`}
                            >
                              {formatVoltage(row.voltageV)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* ==================== MODAL FOOTER ==================== */}
        <footer className="vc-ds-footer">
          <div className="vc-ds-footer-actions">
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 30, fontSize: 11.5 }}
              onClick={() => rotateComponent(comp.id, 90)}
              data-testid="ds-footer-rotate"
            >
              <RotateCw size={13} />
              <span>{t.ctxRotate90}</span>
            </button>
            {!isSchematicTarget && (
              <>
                <button
                  type="button"
                  className="vc-btn vc-btn-surface"
                  style={{ height: 30, fontSize: 11.5 }}
                  onClick={() => {
                    closeDatasheetModal();
                    issueCameraCommand('macro', comp.id);
                  }}
                  data-testid="ds-footer-zoom"
                >
                  <ZoomIn size={13} />
                  <span>{t.ctxMacroZoom}</span>
                </button>
                <button
                  type="button"
                  className="vc-btn vc-btn-surface"
                  style={{ height: 30, fontSize: 11.5 }}
                  onClick={() => {
                    closeDatasheetModal();
                    startMovingComponent(comp.id);
                  }}
                  data-testid="ds-footer-move"
                >
                  <Move size={13} />
                  <span>{t.ctxUnplugMove}</span>
                </button>
              </>
            )}
            {isMcu && (
              <button
                type="button"
                className="vc-btn vc-btn-primary"
                style={{ height: 30, fontSize: 11.5 }}
                onClick={() => {
                  closeDatasheetModal();
                  openCodeEditor(comp.id);
                }}
                data-testid="ds-footer-code"
              >
                <Code2 size={13} />
                <span>{t.ctxOpenCodeIde}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 30, fontSize: 11.5, paddingInline: 14 }}
            onClick={closeDatasheetModal}
            data-testid="ds-footer-close"
          >
            <span>{t.pickClose}</span>
            <span className="vc-ctx-kbd eng-ltr">Esc</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
