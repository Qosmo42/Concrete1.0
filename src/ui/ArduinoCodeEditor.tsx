/**
 * CircuitLoft — Phase 41 Pro Lazy-Loaded Arduino C++ IDE, Live Syntax Highlighting,
 * Board-Aware IntelliSense, Live Hardware Watch, Bidirectional Serial Monitor & SVG Plotter.
 *
 * Strictly code-split into Vite's lazy `'code-editor'` chunk (0 bytes on initial boot).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  Cable,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  Cpu,
  Download,
  Eye,
  Play,
  Plus,
  RefreshCw,
  Replace,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { makeHoleKey } from '../core/breadboardGeometry';
import { getLabById } from '../core/labs';
import {
  ARDUINO_SKETCH_TEMPLATES,
  getDefaultArduinoSketch,
  type SketchBoardType,
} from '../core/simulation/arduinoSketchEngine';
import {
  COMP_ENDPOINT_BOARD_ID,
  makeComponentPinEndpoint,
} from '../core/types';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import {
  formatArduinoCode,
  getArduinoCompletions,
  highlightCppCode,
  type ArduinoCompletionItem,
} from './arduinoIde/cppHighlighter';
import { SerialPlotterCanvas } from './arduinoIde/SerialPlotterCanvas';

type ConsoleTab = 'monitor' | 'plotter';
type LineEndingId = 'nl' | 'cr' | 'crlf' | 'none';

interface HistoryEntry {
  code: string;
  selStart: number;
  selEnd: number;
}

interface PendingOverwrite {
  kind: 'template' | 'reset-lab' | 'import';
  label: string;
  nextCode: string;
  templateId?: string;
}

const LINE_HEIGHT_PX = 18.6;
const EDITOR_PAD_TOP_PX = 10;
const EDITOR_PAD_LEFT_PX = 12;
const MONO_CHAR_WIDTH_PX = 7.22;
const WIDTH_STORAGE_KEY = 'voltcraft_code_ide_width_v1';
const TIMESTAMP_PREFIX_RE = /^\[\d{2}:\d{2}\.\d{3}\]\s*/;
const MAX_HISTORY_DEPTH = 100;

const OPEN_TO_CLOSE: Record<string, string> = {
  '{': '}',
  '(': ')',
  '[': ']',
  '"': '"',
  "'": "'",
};
const CLOSING_CHARS = new Set(['}', ')', ']']);

const LINE_ENDINGS: Record<LineEndingId, string> = {
  nl: '\n',
  cr: '\r',
  crlf: '\r\n',
  none: '',
};

function loadInitialDrawerWidth(): number {
  if (typeof window === 'undefined') return 560;
  try {
    const raw = Number(window.localStorage.getItem(WIDTH_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= 460 && raw <= 920) return raw;
  } catch {
    // Ignore restricted storage
  }
  return 560;
}

function clampDrawerWidth(raw: number): number {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const maxW = Math.max(460, Math.min(920, Math.floor(vw * 0.78)));
  return Math.max(460, Math.min(maxW, Math.round(raw)));
}

function formatLiveVoltage(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '—';
  if (Math.abs(v) < 0.005) return '0.00 V';
  if (Math.abs(v) < 1) return `${(v * 1000).toFixed(0)} mV`;
  return `${v.toFixed(2)} V`;
}

function findMatches(
  text: string,
  query: string,
  caseSensitive: boolean
): Array<{ start: number; end: number }> {
  if (!query) return [];
  const haystack = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const out: Array<{ start: number; end: number }> = [];
  let idx = 0;
  while (idx <= haystack.length - needle.length) {
    const found = haystack.indexOf(needle, idx);
    if (found === -1) break;
    out.push({ start: found, end: found + needle.length });
    idx = found + Math.max(1, needle.length);
    if (out.length >= 500) break;
  }
  return out;
}

export const ArduinoCodeEditor: React.FC = () => {
  const lang = useStudioStore((s) => s.lang);
  const activeLabId = useStudioStore((s) => s.activeLabId);
  const codeEditorOpen = useStudioStore((s) => s.codeEditorOpen);
  const codeEditorTargetId = useStudioStore((s) => s.codeEditorTargetId);
  const components = useStudioStore((s) => s.components);
  const wires = useStudioStore((s) => s.wires);
  const netlist = useStudioStore((s) => s.netlist);
  const simResult = useStudioStore((s) => s.simResult);
  const mcuDraftCode = useStudioStore((s) => s.mcuDraftCode);
  const mcuSerialLogs = useStudioStore((s) => s.mcuSerialLogs);
  const mcuCompileErrors = useStudioStore((s) => s.mcuCompileErrors);

  const closeCodeEditor = useStudioStore((s) => s.closeCodeEditor);
  const setCodeEditorTarget = useStudioStore((s) => s.setCodeEditorTarget);
  const setMcuDraftCode = useStudioStore((s) => s.setMcuDraftCode);
  const verifyArduinoSketch = useStudioStore((s) => s.verifyArduinoSketch);
  const uploadArduinoSketch = useStudioStore((s) => s.uploadArduinoSketch);
  const stopArduinoSketch = useStudioStore((s) => s.stopArduinoSketch);
  const resetMcuSketch = useStudioStore((s) => s.resetMcuSketch);
  const sendMcuSerialInput = useStudioStore((s) => s.sendMcuSerialInput);
  const clearMcuSerial = useStudioStore((s) => s.clearMcuSerial);
  const placeBenchComponent = useStudioStore((s) => s.placeBenchComponent);

  const mcuList = useMemo(
    () =>
      components.filter(
        (c) => c.catalogId === 'arduino-uno-r3' || c.catalogId === 'esp32-devkit-v1'
      ),
    [components]
  );

  const targetMcu = useMemo(() => {
    if (mcuList.length === 0) return null;
    if (codeEditorTargetId) {
      const exact = mcuList.find((m) => m.id === codeEditorTargetId);
      if (exact) return exact;
    }
    return mcuList[0];
  }, [mcuList, codeEditorTargetId]);

  const boardType: SketchBoardType =
    targetMcu?.catalogId === 'esp32-devkit-v1' ? 'esp32' : 'arduino-uno';

  // Drawer layout & toolbar UI state
  const [drawerWidth, setDrawerWidth] = useState<number>(() => loadInitialDrawerWidth());
  const [isResizing, setIsResizing] = useState(false);
  const [draftCode, setDraftCode] = useState<string>(() => getDefaultArduinoSketch());
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('blink-d13');
  const [pendingOverwrite, setPendingOverwrite] = useState<PendingOverwrite | null>(null);
  const [verifiedBadge, setVerifiedBadge] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedSerial, setCopiedSerial] = useState(false);
  const [showExecLine, setShowExecLine] = useState(true);
  const [liveWatchOpen, setLiveWatchOpen] = useState(false);

  // Find & Replace state
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  // IntelliSense Autocomplete popup state
  const [completions, setCompletions] = useState<ArduinoCompletionItem[]>([]);
  const [completionIdx, setCompletionIdx] = useState(0);
  const [completionAnchor, setCompletionAnchor] = useState<{ top: number; left: number }>({
    top: 32,
    left: 20,
  });

  // Bottom Console (Serial Monitor + Plotter) state
  const [serialOpen, setSerialOpen] = useState(true);
  const [consoleTab, setConsoleTab] = useState<ConsoleTab>('monitor');
  const [serialInput, setSerialInput] = useState('');
  const [serialLineEnding, setSerialLineEnding] = useState<LineEndingId>('nl');
  const [showTimestamps, setShowTimestamps] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);

  const lastLoadedTargetIdRef = useRef<string | null>(null);
  const historyMapRef = useRef<Map<string, { stack: HistoryEntry[]; index: number }>>(new Map());
  const verifiedTimerRef = useRef<number | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editorWrapRef = useRef<HTMLDivElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const serialBodyRef = useRef<HTMLDivElement | null>(null);
  const lastScrollRef = useRef<{ top: number; left: number }>({ top: 0, left: 0 });
  const lastAcOpenAtRef = useRef<number>(0);

  const resolveMatchingSketch = useCallback(
    (mcu: (typeof mcuList)[number] | null): string => {
      if (!mcu) return getDefaultArduinoSketch();
      const bType: SketchBoardType =
        mcu.catalogId === 'esp32-devkit-v1' ? 'esp32' : 'arduino-uno';
      let program = String(mcu.iotConfig?.program ?? 'blink');
      if (program === 'custom-code' && activeLabId) {
        const lab = getLabById(activeLabId);
        const presetMcu = lab?.buildPreset().components.find(
          (c) => c.catalogId === mcu.catalogId || c.designator === mcu.designator
        );
        if (presetMcu?.iotConfig?.program) {
          program = String(presetMcu.iotConfig.program);
        }
      }
      return getDefaultArduinoSketch(program, bType);
    },
    [activeLabId]
  );

  // Sync draftCode ONLY when opening or switching target MCU — reading preserved mcuDraftCode first!
  useEffect(() => {
    if (!codeEditorOpen) {
      lastLoadedTargetIdRef.current = null;
      return;
    }
    const tid = targetMcu?.id ?? '__none__';
    if (lastLoadedTargetIdRef.current === tid) return;
    lastLoadedTargetIdRef.current = tid;

    let initialCode = getDefaultArduinoSketch();
    if (targetMcu) {
      const persistedDraft = mcuDraftCode[targetMcu.id];
      const saved = targetMcu.iotConfig?.sketchCode;
      if (typeof persistedDraft === 'string') {
        initialCode = persistedDraft;
      } else if (typeof saved === 'string' && saved.trim().length > 0) {
        initialCode = saved;
      } else {
        initialCode = resolveMatchingSketch(targetMcu);
      }
      if (codeEditorTargetId !== targetMcu.id) {
        setCodeEditorTarget(targetMcu.id);
      }
    }

    setDraftCode(initialCode);
    setPendingOverwrite(null);
    setCompletions([]);
    setVerifiedBadge(false);

    if (!historyMapRef.current.has(tid)) {
      historyMapRef.current.set(tid, {
        stack: [{ code: initialCode, selStart: 0, selEnd: 0 }],
        index: 0,
      });
    }
  }, [
    codeEditorOpen,
    targetMcu,
    codeEditorTargetId,
    mcuDraftCode,
    setCodeEditorTarget,
    resolveMatchingSketch,
  ]);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (verifiedTimerRef.current !== null) {
        window.clearTimeout(verifiedTimerRef.current);
      }
    };
  }, []);

  // Re-clamp drawer width cleanly on window resize (and dismiss fixed popup)
  useEffect(() => {
    const onResize = () => {
      setDrawerWidth((w) => clampDrawerWidth(w));
      setCompletions([]);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const targetHistoryKey = targetMcu?.id ?? '__none__';

  // Central code mutation helper: syncs React state, Zustand mcuDraftCode, and Undo/Redo stack
  const applyCodeEdit = useCallback(
    (nextCode: string, nextSelStart?: number, nextSelEnd?: number, recordHistory = true) => {
      setDraftCode(nextCode);
      setVerifiedBadge(false);
      if (targetMcu) {
        setMcuDraftCode(targetMcu.id, nextCode);
      }

      if (recordHistory) {
        const el = textareaRef.current;
        const selStart = nextSelStart ?? el?.selectionStart ?? 0;
        const selEnd = nextSelEnd ?? nextSelStart ?? el?.selectionEnd ?? selStart;
        const existing = historyMapRef.current.get(targetHistoryKey) ?? {
          stack: [{ code: draftCode, selStart: 0, selEnd: 0 }],
          index: 0,
        };
        const currentTop = existing.stack[existing.index];
        if (!currentTop || currentTop.code !== nextCode) {
          const truncated = existing.stack.slice(0, existing.index + 1);
          truncated.push({ code: nextCode, selStart, selEnd });
          const trimmed =
            truncated.length > MAX_HISTORY_DEPTH
              ? truncated.slice(truncated.length - MAX_HISTORY_DEPTH)
              : truncated;
          historyMapRef.current.set(targetHistoryKey, {
            stack: trimmed,
            index: trimmed.length - 1,
          });
        }
      }

      if (nextSelStart !== undefined) {
        const endPos = nextSelEnd ?? nextSelStart;
        window.requestAnimationFrame(() => {
          const el = textareaRef.current;
          if (el) {
            el.focus();
            el.setSelectionRange(nextSelStart, endPos);
          }
        });
      }
    },
    [draftCode, setMcuDraftCode, targetHistoryKey, targetMcu]
  );

  const handleEditorUndo = useCallback(() => {
    const rec = historyMapRef.current.get(targetHistoryKey);
    if (!rec || rec.index <= 0) return;
    rec.index -= 1;
    const snap = rec.stack[rec.index];
    applyCodeEdit(snap.code, snap.selStart, snap.selEnd, false);
    setCompletions([]);
  }, [applyCodeEdit, targetHistoryKey]);

  const handleEditorRedo = useCallback(() => {
    const rec = historyMapRef.current.get(targetHistoryKey);
    if (!rec || rec.index >= rec.stack.length - 1) return;
    rec.index += 1;
    const snap = rec.stack[rec.index];
    applyCodeEdit(snap.code, snap.selStart, snap.selEnd, false);
    setCompletions([]);
  }, [applyCodeEdit, targetHistoryKey]);

  const uploadedCode =
    targetMcu && typeof targetMcu.iotConfig?.sketchCode === 'string'
      ? targetMcu.iotConfig.sketchCode
      : '';
  const isDirty = Boolean(targetMcu && draftCode !== uploadedCode);

  const serialLines = useMemo(
    () => (targetMcu ? mcuSerialLogs[targetMcu.id] ?? [] : []),
    [targetMcu, mcuSerialLogs]
  );

  const compileError = targetMcu ? mcuCompileErrors[targetMcu.id] ?? null : null;
  const iotTel = targetMcu ? simResult.iotTelemetry?.[targetMcu.id] : undefined;
  const sketchDebug = iotTel?.sketchDebug;
  const isCustomRunning = Boolean(
    targetMcu &&
      targetMcu.iotConfig?.program === 'custom-code' &&
      iotTel?.powered &&
      !compileError
  );

  // Highlighted tokens memoized cleanly per draftCode change
  const highlightedLines = useMemo(() => highlightCppCode(draftCode), [draftCode]);

  // Find matches memoized cleanly
  const findMatchesList = useMemo(
    () => (findOpen ? findMatches(draftCode, findQuery, findCaseSensitive) : []),
    [findOpen, draftCode, findQuery, findCaseSensitive]
  );

  useEffect(() => {
    setActiveMatchIdx(0);
  }, [findQuery, findCaseSensitive]);

  const scrollTextareaToPos = useCallback((text: string, start: number, end: number) => {
    const el = textareaRef.current;
    if (!el) return;
    const lineIdx = text.slice(0, start).split('\n').length - 1;
    const targetTop = Math.max(0, lineIdx * LINE_HEIGHT_PX - el.clientHeight * 0.35);
    el.scrollTop = targetTop;
    if (gutterRef.current) gutterRef.current.scrollTop = el.scrollTop;
    if (preRef.current) {
      preRef.current.scrollTop = el.scrollTop;
      preRef.current.scrollLeft = el.scrollLeft;
    }
    el.setSelectionRange(start, end);
  }, []);

  const jumpToFindMatch = useCallback(
    (delta: number) => {
      if (findMatchesList.length === 0) return;
      const nextIdx =
        (activeMatchIdx + delta + findMatchesList.length) % findMatchesList.length;
      setActiveMatchIdx(nextIdx);
      const m = findMatchesList[nextIdx];
      scrollTextareaToPos(draftCode, m.start, m.end);
    },
    [activeMatchIdx, draftCode, findMatchesList, scrollTextareaToPos]
  );

  const handleReplaceOne = () => {
    if (findMatchesList.length === 0) return;
    const idx = Math.min(activeMatchIdx, findMatchesList.length - 1);
    const m = findMatchesList[idx];
    const nextCode = draftCode.slice(0, m.start) + replaceQuery + draftCode.slice(m.end);
    applyCodeEdit(nextCode, m.start, m.start + replaceQuery.length);
  };

  const handleReplaceAll = () => {
    if (findMatchesList.length === 0) return;
    let out = '';
    let last = 0;
    for (const m of findMatchesList) {
      out += draftCode.slice(last, m.start) + replaceQuery;
      last = m.end;
    }
    out += draftCode.slice(last);
    applyCodeEdit(out, 0, 0);
  };

  // Smart Wiring Mismatch Hint: compares active sketch usedPins against wired MCU pins
  const unwiredPins = useMemo(() => {
    if (!targetMcu || !isCustomRunning || !sketchDebug || sketchDebug.usedPins.length === 0) {
      return [];
    }
    const builtinLedPin = targetMcu.catalogId === 'esp32-devkit-v1' ? 'D2' : 'D13';
    const missing: string[] = [];

    for (const pin of sketchDebug.usedPins) {
      if (pin === builtinLedPin) continue;
      const ep = makeComponentPinEndpoint(targetMcu.id, pin);
      const directWire = wires.some(
        (w) =>
          (w.start.boardId === ep.boardId && w.start.holeId === ep.holeId) ||
          (w.end.boardId === ep.boardId && w.end.holeId === ep.holeId)
      );
      if (directWire) continue;

      const hKey = makeHoleKey(COMP_ENDPOINT_BOARD_ID, ep.holeId);
      const netId = netlist.holeToNet[hKey];
      const member = netId ? netlist.netMembers[netId] : undefined;
      const totalEndpoints = member
        ? member.pinRefs.length + member.wireIds.length + member.probeRefs.length
        : 0;
      if (totalEndpoints > 1) continue;

      missing.push(pin);
    }
    return missing;
  }, [targetMcu, isCustomRunning, sketchDebug, wires, netlist]);

  // Live Hardware Watch pin rows (combining usedPins + sketchDebug.pins + MNA live node voltages)
  const watchPinRows = useMemo(() => {
    if (!targetMcu || !sketchDebug) return [];
    const pinSet = new Set<string>([
      ...sketchDebug.usedPins,
      ...Object.keys(sketchDebug.pins ?? {}),
    ]);
    return Array.from(pinSet)
      .sort()
      .map((pinId) => {
        const st = sketchDebug.pins?.[pinId];
        const ep = makeComponentPinEndpoint(targetMcu.id, pinId);
        const hKey = makeHoleKey(COMP_ENDPOINT_BOARD_ID, ep.holeId);
        const netId = netlist.holeToNet[hKey];
        const liveV = netId ? simResult.nodeVoltagesV[netId] : undefined;

        let modeTag = 'IO';
        if (st?.mode === 'OUTPUT') modeTag = 'OUT';
        else if (st?.mode === 'INPUT') modeTag = 'IN';
        else if (st?.mode === 'INPUT_PULLUP') modeTag = 'PULLUP';

        let stateLabel = '—';
        let stateTone: 'high' | 'low' | 'pwm' | 'adc' = 'low';
        if (st) {
          if (st.servoAngleDeg !== undefined) {
            stateLabel = `SERVO ${Math.round(st.servoAngleDeg)}°`;
            stateTone = 'pwm';
          } else if (st.pwmDuty !== undefined && st.pwmDuty > 0 && st.pwmDuty < 1) {
            stateLabel = `PWM ${Math.round(st.pwmDuty * 100)}%`;
            stateTone = 'pwm';
          } else if (st.adcValue !== undefined && st.mode !== 'OUTPUT') {
            stateLabel = `ADC ${Math.round(st.adcValue)}`;
            stateTone = 'adc';
          } else if (st.digitalHigh) {
            stateLabel = 'HIGH';
            stateTone = 'high';
          } else {
            stateLabel = 'LOW';
            stateTone = 'low';
          }
        }

        return { pinId, modeTag, stateLabel, stateTone, liveV };
      });
  }, [targetMcu, sketchDebug, netlist.holeToNet, simResult.nodeVoltagesV]);

  const watchGlobalEntries = useMemo(
    () => (sketchDebug?.globals ? Object.entries(sketchDebug.globals) : []),
    [sketchDebug]
  );

  // Auto-scroll Serial Monitor cleanly when autoScroll is active
  useEffect(() => {
    if (serialOpen && consoleTab === 'monitor' && autoScroll && serialBodyRef.current) {
      serialBodyRef.current.scrollTop = serialBodyRef.current.scrollHeight;
    }
  }, [serialLines.length, serialOpen, consoleTab, autoScroll]);

  const handleSerialScroll = () => {
    const el = serialBodyRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distFromBottom > 24 && autoScroll) {
      setAutoScroll(false);
    } else if (distFromBottom <= 8 && !autoScroll) {
      setAutoScroll(true);
    }
  };

  const handleJumpSerialBottom = () => {
    setAutoScroll(true);
    if (serialBodyRef.current) {
      serialBodyRef.current.scrollTop = serialBodyRef.current.scrollHeight;
    }
  };

  // Smoothly scroll editor (+ synced pre/gutter) so a 1-based line number is clearly visible
  const scrollEditorToLine = useCallback((lineNum: number) => {
    const applyScroll = () => {
      const el = textareaRef.current;
      if (!el) return;
      const lineTop = Math.max(0, (lineNum - 1) * LINE_HEIGHT_PX);
      const targetTop = Math.max(
        0,
        Math.min(
          Math.max(0, el.scrollHeight - el.clientHeight),
          lineTop - Math.max(LINE_HEIGHT_PX, el.clientHeight * 0.35)
        )
      );
      el.scrollTop = targetTop;
      lastScrollRef.current = { top: el.scrollTop, left: el.scrollLeft };
      if (gutterRef.current) gutterRef.current.scrollTop = el.scrollTop;
      if (preRef.current) {
        preRef.current.scrollTop = el.scrollTop;
        preRef.current.scrollLeft = el.scrollLeft;
      }
    };
    applyScroll();
    // Re-apply on next frame after compile-error banner layout shifts editor height
    window.requestAnimationFrame(applyScroll);
  }, []);

  // Auto-scroll to compile error line whenever compileError updates
  useEffect(() => {
    if (codeEditorOpen && compileError && compileError.line >= 1) {
      scrollEditorToLine(compileError.line);
    }
  }, [codeEditorOpen, compileError?.line, compileError?.messageEn, scrollEditorToLine]);

  // Actions
  const handleVerify = useCallback(() => {
    if (!targetMcu) return;
    const res = verifyArduinoSketch(targetMcu.id, draftCode);
    if (res.ok) {
      setVerifiedBadge(true);
      if (verifiedTimerRef.current !== null) {
        window.clearTimeout(verifiedTimerRef.current);
      }
      verifiedTimerRef.current = window.setTimeout(() => {
        setVerifiedBadge(false);
        verifiedTimerRef.current = null;
      }, 3600);
    } else {
      setVerifiedBadge(false);
      if (res.error && res.error.line >= 1) {
        scrollEditorToLine(res.error.line);
      }
    }
  }, [targetMcu, draftCode, verifyArduinoSketch, scrollEditorToLine]);

  const handleUploadRun = useCallback(() => {
    if (!targetMcu) return;
    setVerifiedBadge(false);
    const res = uploadArduinoSketch(targetMcu.id, draftCode);
    if (!res.ok && res.error && res.error.line >= 1) {
      scrollEditorToLine(res.error.line);
    }
  }, [targetMcu, draftCode, uploadArduinoSketch, scrollEditorToLine]);

  const handleStop = useCallback(() => {
    if (!targetMcu) return;
    stopArduinoSketch(targetMcu.id);
  }, [targetMcu, stopArduinoSketch]);

  const handleResetMcu = useCallback(() => {
    if (!targetMcu) return;
    resetMcuSketch(targetMcu.id);
  }, [targetMcu, resetMcuSketch]);

  const handleFormatCode = useCallback(() => {
    const formatted = formatArduinoCode(draftCode);
    if (formatted !== draftCode) {
      applyCodeEdit(formatted, 0, 0);
    }
  }, [draftCode, applyCodeEdit]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(draftCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // Clipboard blocked in non-secure context
    }
  };

  const handleCopySerial = async () => {
    try {
      const text = serialLines
        .map((line) => (showTimestamps ? line : line.replace(TIMESTAMP_PREFIX_RE, '')))
        .join('\n');
      await navigator.clipboard.writeText(text);
      setCopiedSerial(true);
      window.setTimeout(() => setCopiedSerial(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const handleExportIno = () => {
    const fileName = `${(targetMcu?.designator ?? 'circuitloft_sketch').toLowerCase()}.ino`;
    const blob = new Blob([draftCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const requestOverwrite = (next: PendingOverwrite) => {
    if (next.nextCode === draftCode) {
      if (next.templateId) setSelectedTemplateId(next.templateId);
      return;
    }
    if (isDirty) {
      setPendingOverwrite(next);
    } else {
      if (next.templateId) setSelectedTemplateId(next.templateId);
      applyCodeEdit(next.nextCode, 0, 0);
    }
  };

  const handleConfirmOverwrite = () => {
    if (!pendingOverwrite) return;
    if (pendingOverwrite.templateId) {
      setSelectedTemplateId(pendingOverwrite.templateId);
    }
    applyCodeEdit(pendingOverwrite.nextCode, 0, 0);
    setPendingOverwrite(null);
  };

  const handleTemplateChange = (templateId: string) => {
    const tpl = ARDUINO_SKETCH_TEMPLATES.find((item) => item.id === templateId);
    if (!tpl) return;
    requestOverwrite({
      kind: 'template',
      label: lang === 'fa' ? tpl.titleFa : tpl.titleEn,
      nextCode: tpl.code,
      templateId,
    });
  };

  const handleResetToLabSketch = () => {
    if (!targetMcu) return;
    const labCode = resolveMatchingSketch(targetMcu);
    requestOverwrite({
      kind: 'reset-lab',
      label: lang === 'fa' ? 'کد پیش‌فرض آزمایش فعلی' : 'Current Lab Default Code',
      nextCode: labCode,
    });
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (!content) return;
      requestOverwrite({
        kind: 'import',
        label: file.name,
        nextCode: content.replace(/\r\n/g, '\n'),
      });
    };
    reader.readAsText(file);
  };

  const handleAddArduino = () => {
    const placed = placeBenchComponent('arduino-uno-r3', -0.145, 0.05, 0);
    if (placed) {
      lastLoadedTargetIdRef.current = null;
      setCodeEditorTarget(placed.id);
    }
  };

  const handleSendSerial = () => {
    if (!targetMcu) return;
    const ending = LINE_ENDINGS[serialLineEnding];
    const payload = `${serialInput}${ending}`;
    if (!payload) return;
    sendMcuSerialInput(targetMcu.id, payload);
    setSerialInput('');
    setAutoScroll(true);
  };

  // Compute viewport-fixed IntelliSense popup anchor from caret position (never clipped by wrap)
  const refreshCompletions = useCallback(
    (code: string, cursorPos: number, forceAll = false) => {
      const items = getArduinoCompletions(code, cursorPos, boardType, forceAll);
      setCompletions(items);
      setCompletionIdx(0);
      if (items.length === 0) return;

      const el = textareaRef.current;
      const wrap = editorWrapRef.current;
      if (!el || !wrap) return;

      lastAcOpenAtRef.current = Date.now();
      lastScrollRef.current = { top: el.scrollTop, left: el.scrollLeft };

      const wrapRect = wrap.getBoundingClientRect();
      const before = code.slice(0, cursorPos);
      const lines = before.split('\n');
      const rowIdx = lines.length - 1;
      const colIdx = lines[lines.length - 1].length;

      const rawCaretTop =
        wrapRect.top + EDITOR_PAD_TOP_PX + rowIdx * LINE_HEIGHT_PX - el.scrollTop;
      const caretViewportTop = Math.max(
        wrapRect.top + 4,
        Math.min(rawCaretTop, Math.max(wrapRect.top + 4, wrapRect.bottom - LINE_HEIGHT_PX))
      );
      const caretViewportLeft = Math.max(
        wrapRect.left + 4,
        wrapRect.left + EDITOR_PAD_LEFT_PX + colIdx * MONO_CHAR_WIDTH_PX - el.scrollLeft
      );

      const popupW = 256;
      const popupH = Math.min(items.length, 6) * 27 + 10;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      const clampedLeft = Math.max(8, Math.min(caretViewportLeft, vw - popupW - 8));
      const belowTop = caretViewportTop + LINE_HEIGHT_PX + 2;
      const aboveTop = caretViewportTop - popupH - 4;
      const clampedTop =
        belowTop + popupH <= vh - 8
          ? Math.max(8, belowTop)
          : aboveTop >= 8
            ? aboveTop
            : Math.max(8, Math.min(belowTop, vh - popupH - 8));

      setCompletionAnchor({ top: clampedTop, left: clampedLeft });
    },
    [boardType]
  );

  const applyCompletion = useCallback(
    (item: ArduinoCompletionItem) => {
      const el = textareaRef.current;
      const cursorPos = el?.selectionEnd ?? draftCode.length;
      const nextCode =
        draftCode.slice(0, item.replaceStart) +
        item.insertText +
        draftCode.slice(cursorPos);

      // Place caret inside `()` or `""` when completing a call with empty parens/quotes
      let nextCaret = item.replaceStart + item.insertText.length;
      if (item.insertText.endsWith('()')) {
        nextCaret -= 1;
      } else if (item.insertText.endsWith('("")')) {
        nextCaret -= 2;
      }

      setCompletions([]);
      applyCodeEdit(nextCode, nextCaret, nextCaret);
    },
    [applyCodeEdit, draftCode]
  );

  // Sync scroll across textarea, highlight <pre>, and line-number gutter.
  // Only close IntelliSense on genuine user scroll (ignore Chromium's zero-delta scroll on typing/Ctrl+Space).
  const handleTextareaScroll = () => {
    const el = textareaRef.current;
    if (!el) return;
    const dTop = Math.abs(el.scrollTop - lastScrollRef.current.top);
    const dLeft = Math.abs(el.scrollLeft - lastScrollRef.current.left);
    lastScrollRef.current = { top: el.scrollTop, left: el.scrollLeft };

    if (gutterRef.current) gutterRef.current.scrollTop = el.scrollTop;
    if (preRef.current) {
      preRef.current.scrollTop = el.scrollTop;
      preRef.current.scrollLeft = el.scrollLeft;
    }
    if (
      completions.length > 0 &&
      (dTop > 2 || dLeft > 2) &&
      Date.now() - lastAcOpenAtRef.current > 200
    ) {
      setCompletions([]);
    }
  };

  // Drag handle resize (RTL & LTR aware)
  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = drawerWidth;
    const isRtl = lang === 'fa';
    setIsResizing(true);

    const onMove = (ev: PointerEvent) => {
      const delta = isRtl ? ev.clientX - startX : startX - ev.clientX;
      const next = clampDrawerWidth(startWidth + delta);
      setDrawerWidth(next);
    };

    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDrawerWidth((latest) => {
        try {
          window.localStorage.setItem(WIDTH_STORAGE_KEY, String(latest));
        } catch {
          // Ignore storage failure
        }
        return latest;
      });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Rich IDE Textarea Keyboard Shortcuts & Ergonomics
  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const ctrl = e.ctrlKey || e.metaKey;

    // 1. Ctrl+Enter -> Upload & Run
    if (ctrl && e.key === 'Enter') {
      e.preventDefault();
      setCompletions([]);
      handleUploadRun();
      return;
    }

    // 2. Ctrl+F -> Find & Replace bar
    if (ctrl && e.code === 'KeyF') {
      e.preventDefault();
      e.stopPropagation();
      setFindOpen(true);
      if (end > start && !draftCode.slice(start, end).includes('\n')) {
        setFindQuery(draftCode.slice(start, end));
      }
      window.requestAnimationFrame(() => findInputRef.current?.focus());
      return;
    }

    // 3. Ctrl+Space -> Force IntelliSense
    if (ctrl && e.code === 'Space') {
      e.preventDefault();
      refreshCompletions(draftCode, start, true);
      return;
    }

    // 4. Per-MCU Undo / Redo (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z)
    if (ctrl && e.code === 'KeyZ') {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) handleEditorRedo();
      else handleEditorUndo();
      return;
    }
    if (ctrl && e.code === 'KeyY') {
      e.preventDefault();
      e.stopPropagation();
      handleEditorRedo();
      return;
    }

    // 5. Ctrl+/ -> Toggle `// ` comment on single or multi-line selection
    if (ctrl && (e.key === '/' || e.code === 'Slash')) {
      e.preventDefault();
      const lineStart = draftCode.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const lineEndIdx = draftCode.indexOf('\n', end);
      const lineEnd = lineEndIdx === -1 ? draftCode.length : lineEndIdx;
      const block = draftCode.slice(lineStart, lineEnd);
      const lines = block.split('\n');
      const allCommented = lines.every(
        (ln) => ln.trim().length === 0 || /^\s*\/\//.test(ln)
      );

      const updated = lines.map((ln) => {
        if (ln.trim().length === 0) return ln;
        if (allCommented) {
          return ln.replace(/^(\s*)\/\/\s?/, '$1');
        }
        return ln.replace(/^(\s*)/, '$1// ');
      });
      const joined = updated.join('\n');
      const nextCode = draftCode.slice(0, lineStart) + joined + draftCode.slice(lineEnd);
      applyCodeEdit(nextCode, lineStart, lineStart + joined.length);
      return;
    }

    // 6. Active IntelliSense popup navigation
    if (completions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCompletionIdx((i) => (i + 1) % completions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCompletionIdx((i) => (i - 1 + completions.length) % completions.length);
        return;
      }
      if ((e.key === 'Tab' && !e.shiftKey) || e.key === 'Enter') {
        e.preventDefault();
        const chosen = completions[Math.min(completionIdx, completions.length - 1)];
        if (chosen) applyCompletion(chosen);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setCompletions([]);
        return;
      }
    }

    // 7. Tab / Shift+Tab (single & multi-line indent/unindent)
    if (e.key === 'Tab') {
      e.preventDefault();
      const hasMultiLine = draftCode.slice(start, end).includes('\n');
      if (e.shiftKey || hasMultiLine) {
        const lineStart = draftCode.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
        const lineEndIdx = draftCode.indexOf('\n', end);
        const lineEnd = lineEndIdx === -1 ? draftCode.length : lineEndIdx;
        const lines = draftCode.slice(lineStart, lineEnd).split('\n');
        const nextLines = lines.map((ln) => {
          if (e.shiftKey) {
            if (ln.startsWith('  ')) return ln.slice(2);
            if (ln.startsWith('\t') || ln.startsWith(' ')) return ln.slice(1);
            return ln;
          }
          return `  ${ln}`;
        });
        const joined = nextLines.join('\n');
        const nextCode = draftCode.slice(0, lineStart) + joined + draftCode.slice(lineEnd);
        applyCodeEdit(nextCode, lineStart, lineStart + joined.length);
      } else {
        const nextCode = `${draftCode.slice(0, start)}  ${draftCode.slice(end)}`;
        applyCodeEdit(nextCode, start + 2, start + 2);
      }
      return;
    }

    // 8. Smart Enter auto-indent (+ `{|}` block expansion)
    if (e.key === 'Enter' && !ctrl && !e.altKey) {
      e.preventDefault();
      const lineStart = draftCode.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const linePrefix = draftCode.slice(lineStart, start);
      const baseIndent = (/^\s*/.exec(linePrefix)?.[0] ?? '').replace(/\t/g, '  ');
      const prevChar = start > 0 ? draftCode[start - 1] : '';
      const nextChar = end < draftCode.length ? draftCode[end] : '';

      if (prevChar === '{' && nextChar === '}') {
        const insert = `\n${baseIndent}  \n${baseIndent}`;
        const nextCode = draftCode.slice(0, start) + insert + draftCode.slice(end);
        const caret = start + 1 + baseIndent.length + 2;
        applyCodeEdit(nextCode, caret, caret);
        return;
      }

      const extra = linePrefix.trimEnd().endsWith('{') ? '  ' : '';
      const insert = `\n${baseIndent}${extra}`;
      const nextCode = draftCode.slice(0, start) + insert + draftCode.slice(end);
      const caret = start + insert.length;
      applyCodeEdit(nextCode, caret, caret);
      return;
    }

    // 9. Pair-backspace for empty `()`, `{}`, `[]`, `""`, `''`
    if (e.key === 'Backspace' && start === end && start > 0 && start < draftCode.length) {
      const prev = draftCode[start - 1];
      const next = draftCode[start];
      if (OPEN_TO_CLOSE[prev] === next) {
        e.preventDefault();
        const nextCode = draftCode.slice(0, start - 1) + draftCode.slice(start + 1);
        applyCodeEdit(nextCode, start - 1, start - 1);
        return;
      }
    }

    // 10. Auto-close pairs & closing-char skip-over
    if (!ctrl && !e.altKey && e.key.length === 1) {
      const nextChar = end < draftCode.length ? draftCode[end] : '';

      // Skip over closing bracket or quote already sitting at cursor
      if (
        start === end &&
        (CLOSING_CHARS.has(e.key) || e.key === '"' || e.key === "'") &&
        nextChar === e.key
      ) {
        e.preventDefault();
        window.requestAnimationFrame(() => {
          el.setSelectionRange(start + 1, start + 1);
        });
        return;
      }

      const closing = OPEN_TO_CLOSE[e.key];
      if (closing) {
        // Don't auto-pair quote directly after an identifier char (e.g. apostrophe in comment)
        const prevChar = start > 0 ? draftCode[start - 1] : '';
        if ((e.key === '"' || e.key === "'") && /[A-Za-z0-9_\\]/.test(prevChar) && start === end) {
          return;
        }
        e.preventDefault();
        const selected = draftCode.slice(start, end);
        const nextCode =
          draftCode.slice(0, start) + e.key + selected + closing + draftCode.slice(end);
        applyCodeEdit(nextCode, start + 1, start + 1 + selected.length);
      }
    }
  };

  // Layered Escape handling: IntelliSense -> Find bar -> Confirm banner -> Close IDE
  useEffect(() => {
    if (!codeEditorOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') {
        e.preventDefault();
        e.stopPropagation();
        setFindOpen(true);
        window.requestAnimationFrame(() => findInputRef.current?.focus());
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (completions.length > 0) {
          setCompletions([]);
          return;
        }
        if (findOpen) {
          setFindOpen(false);
          textareaRef.current?.focus();
          return;
        }
        if (pendingOverwrite) {
          setPendingOverwrite(null);
          return;
        }
        closeCodeEditor();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [codeEditorOpen, completions.length, findOpen, pendingOverwrite, closeCodeEditor]);

  if (!codeEditorOpen) return null;

  const t = getTranslations(lang);
  const lineCount = Math.max(12, highlightedLines.length);

  return (
    <aside
      className={`vc-code-ide-drawer vc-glass ${isResizing ? 'resizing' : ''}`}
      style={{ width: `min(${drawerWidth}px, calc(100vw - 24px))` }}
      role="dialog"
      aria-label={t.codeEditorTitle}
      data-testid="arduino-code-editor"
    >
      {/* Inner-edge Resizable Drag Handle (RTL & LTR safe) */}
      <div
        className="vc-code-resize-handle"
        onPointerDown={handleResizePointerDown}
        title={t.codeResizeHint}
        aria-label={t.codeResizeHint}
        data-testid="code-resize-handle"
      />

      {/* Hidden file input for Import .ino */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".ino,.cpp,.c,.h,.txt"
        style={{ display: 'none' }}
        onChange={handleImportFile}
      />

      {/* ==================== IDE HEADER ==================== */}
      <div className="vc-code-ide-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <div className="vc-hub-icon-box vc-hub-icon-code" style={{ width: 26, height: 26 }}>
            <Code2 size={14} />
          </div>
          <span
            style={{
              fontSize: 12.6,
              fontWeight: 800,
              color: 'var(--text-primary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {t.codeEditorTitle}
          </span>
          {isDirty && (
            <span
              className="vc-code-dirty-dot"
              title={t.codeUnsavedDraft}
              aria-label={t.codeUnsavedDraft}
              data-testid="code-dirty-dot"
            />
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {verifiedBadge && !compileError && (
            <span
              className="vc-badge vc-badge-emerald"
              style={{ fontSize: 10 }}
              data-testid="code-verified-badge"
            >
              <CheckCircle2 size={11} />
              <span>{t.codeVerifiedOk}</span>
            </span>
          )}

          {compileError ? (
            <span className="vc-badge vc-badge-danger" data-testid="code-status-pill">
              {t.codeStatusError} <span className="eng-ltr">#{compileError.line}</span>
            </span>
          ) : isCustomRunning ? (
            <span className="vc-badge vc-badge-emerald" data-testid="code-status-pill">
              {t.codeStatusRunning}
            </span>
          ) : (
            <span className="vc-badge" data-testid="code-status-pill">
              {t.codeStatusStopped}
            </span>
          )}

          <button
            type="button"
            className="vc-btn vc-code-close-btn"
            onClick={() => closeCodeEditor()}
            aria-label={t.pickClose}
            title={t.pickClose}
            data-testid="code-editor-close-btn"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* ==================== TARGET MCU + TEMPLATES + PRO UTILITY BAR ==================== */}
      <div className="vc-code-ide-toolbar">
        {targetMcu ? (
          <div className="vc-code-ide-row">
            <label
              htmlFor="code-target-select"
              style={{
                fontSize: 10.8,
                fontWeight: 700,
                color: 'var(--text-secondary)',
                whiteSpace: 'nowrap',
              }}
            >
              {t.codeTargetMcu}:
            </label>
            <select
              id="code-target-select"
              className="vc-input eng-ltr"
              style={{ flex: 1, height: 26, fontSize: 11.2, minWidth: 0 }}
              value={targetMcu.id}
              onChange={(e) => {
                lastLoadedTargetIdRef.current = null;
                setCodeEditorTarget(e.target.value);
              }}
              data-testid="code-target-select"
            >
              {mcuList.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.designator} •{' '}
                  {m.catalogId === 'esp32-devkit-v1' ? 'ESP32 DevKit V1' : 'Arduino Uno R3'}
                </option>
              ))}
            </select>
            <span
              className={`vc-badge eng-ltr ${
                iotTel?.powered ? 'vc-badge-emerald' : 'vc-badge-danger'
              }`}
              style={{ fontSize: 9.8, flexShrink: 0 }}
            >
              {iotTel?.powered ? (iotTel.powerSource?.toUpperCase() ?? 'ON') : 'OFF'}
            </span>
          </div>
        ) : (
          <div className="vc-code-no-mcu-banner">
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              {t.codeNoMcuHint}
            </span>
            <button
              type="button"
              className="vc-btn vc-btn-primary"
              style={{ height: 25, fontSize: 10.5, paddingInline: 9, flexShrink: 0 }}
              onClick={handleAddArduino}
              data-testid="code-add-arduino-btn"
            >
              <Plus size={12} />
              <span>{t.codeAddArduinoBtn}</span>
            </button>
          </div>
        )}

        {/* Row 2: Template Picker + Reset Lab + Pro Utility Buttons */}
        <div className="vc-code-ide-row" style={{ flexWrap: 'wrap', gap: 5 }}>
          <select
            id="code-template-select"
            className="vc-input"
            style={{ flex: '1 1 160px', height: 26, fontSize: 10.8, minWidth: 120 }}
            value={selectedTemplateId}
            onChange={(e) => handleTemplateChange(e.target.value)}
            aria-label={t.codeTemplatesLabel}
            data-testid="code-template-select"
          >
            {ARDUINO_SKETCH_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {lang === 'fa' ? tpl.titleFa : tpl.titleEn}
              </option>
            ))}
          </select>

          <div className="vc-code-util-group">
            {targetMcu && (
              <button
                type="button"
                className="vc-code-util-btn"
                onClick={handleResetToLabSketch}
                title={t.codeResetLabBtn}
                data-testid="code-reset-lab-btn"
              >
                <RotateCcw size={12} />
                <span className="vc-code-util-lbl">{t.codeResetLabShort}</span>
              </button>
            )}
            <button
              type="button"
              className="vc-code-util-btn"
              onClick={handleFormatCode}
              title={t.codeFormatBtn}
              data-testid="code-format-btn"
            >
              <Wand2 size={12} />
            </button>
            <button
              type="button"
              className={`vc-code-util-btn ${findOpen ? 'active' : ''}`}
              onClick={() => {
                setFindOpen((v) => !v);
                window.requestAnimationFrame(() => findInputRef.current?.focus());
              }}
              title={`${t.codeFindBtn} (Ctrl+F)`}
              data-testid="code-find-btn"
            >
              <Search size={12} />
            </button>
            <button
              type="button"
              className="vc-code-util-btn"
              onClick={() => void handleCopyCode()}
              title={t.codeCopyBtn}
              data-testid="code-copy-btn"
            >
              {copiedCode ? <Check size={12} style={{ color: 'var(--emerald)' }} /> : <Copy size={12} />}
            </button>
            <button
              type="button"
              className="vc-code-util-btn"
              onClick={() => fileInputRef.current?.click()}
              title={t.codeImportInoBtn}
              data-testid="code-import-btn"
            >
              <Upload size={12} />
            </button>
            <button
              type="button"
              className="vc-code-util-btn"
              onClick={handleExportIno}
              title={t.codeExportInoBtn}
              data-testid="code-export-btn"
            >
              <Download size={12} />
            </button>
            <button
              type="button"
              className={`vc-code-util-btn ${showExecLine ? 'active' : ''}`}
              onClick={() => setShowExecLine((v) => !v)}
              title={t.codeToggleExecLine}
              data-testid="code-exec-line-toggle"
            >
              <Eye size={12} />
            </button>
          </div>
        </div>
      </div>

      {/* ==================== NON-BLOCKING INLINE OVERWRITE CONFIRM BANNER ==================== */}
      {pendingOverwrite && (
        <div
          className="vc-code-confirm-banner"
          role="alert"
          data-testid="code-confirm-overwrite"
        >
          <span className="vc-code-confirm-text">
            <AlertTriangle size={13} style={{ flexShrink: 0, color: 'var(--amber)' }} />
            <span>
              {t.codeConfirmOverwriteMsg}{' '}
              <strong className="eng-ltr">({pendingOverwrite.label})</strong>
            </span>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
            <button
              type="button"
              className="vc-btn vc-btn-primary"
              style={{ height: 24, fontSize: 10.5, paddingInline: 8 }}
              onClick={handleConfirmOverwrite}
              data-testid="code-confirm-overwrite-yes"
            >
              {t.codeConfirmYes}
            </button>
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 24, fontSize: 10.5, paddingInline: 8 }}
              onClick={() => setPendingOverwrite(null)}
              data-testid="code-confirm-overwrite-cancel"
            >
              {t.codeConfirmCancel}
            </button>
          </div>
        </div>
      )}

      {/* ==================== FIND & REPLACE BAR (Ctrl+F) ==================== */}
      {findOpen && (
        <div className="vc-code-find-bar" data-testid="code-find-bar">
          <div className="vc-code-find-row">
            <input
              ref={findInputRef}
              type="text"
              dir="ltr"
              className="vc-input eng-ltr vc-code-find-input"
              placeholder={t.codeFindPlaceholder}
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  jumpToFindMatch(e.shiftKey ? -1 : 1);
                }
              }}
              data-testid="code-find-input"
            />
            <span className="vc-code-find-count eng-ltr">
              {findMatchesList.length > 0
                ? `${Math.min(activeMatchIdx + 1, findMatchesList.length)}/${findMatchesList.length}`
                : '0/0'}
            </span>
            <button
              type="button"
              className={`vc-code-util-btn eng-ltr ${findCaseSensitive ? 'active' : ''}`}
              onClick={() => setFindCaseSensitive((v) => !v)}
              title="Match Case"
              data-testid="code-find-case-btn"
            >
              Aa
            </button>
            <button
              type="button"
              className="vc-code-util-btn"
              onClick={() => jumpToFindMatch(-1)}
              disabled={findMatchesList.length === 0}
              title="Previous Match"
              data-testid="code-find-prev-btn"
            >
              <ChevronUp size={12} />
            </button>
            <button
              type="button"
              className="vc-code-util-btn"
              onClick={() => jumpToFindMatch(1)}
              disabled={findMatchesList.length === 0}
              title="Next Match"
              data-testid="code-find-next-btn"
            >
              <ChevronDown size={12} />
            </button>
            <button
              type="button"
              className="vc-code-util-btn"
              onClick={() => {
                setFindOpen(false);
                textareaRef.current?.focus();
              }}
              aria-label={t.pickClose}
              data-testid="code-find-close-btn"
            >
              <X size={12} />
            </button>
          </div>
          <div className="vc-code-find-row">
            <input
              type="text"
              dir="ltr"
              className="vc-input eng-ltr vc-code-find-input"
              placeholder={t.codeReplacePlaceholder}
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              data-testid="code-replace-input"
            />
            <button
              type="button"
              className="vc-code-util-btn"
              style={{ width: 'auto', paddingInline: 7 }}
              onClick={handleReplaceOne}
              disabled={findMatchesList.length === 0}
              data-testid="code-replace-btn"
            >
              <Replace size={11} />
              <span>{t.codeReplaceBtn}</span>
            </button>
            <button
              type="button"
              className="vc-code-util-btn"
              style={{ width: 'auto', paddingInline: 7 }}
              onClick={handleReplaceAll}
              disabled={findMatchesList.length === 0}
              data-testid="code-replace-all-btn"
            >
              <span>{t.codeReplaceAllBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* ==================== SYNCHRONIZED SYNTAX-HIGHLIGHTED EDITOR ==================== */}
      <div className="vc-code-editor-surface">
        <div ref={gutterRef} className="vc-code-gutter" aria-hidden="true">
          {Array.from({ length: lineCount }, (_, i) => {
            const num = i + 1;
            const isErr = compileError?.line === num;
            const isExec =
              showExecLine && isCustomRunning && sketchDebug?.currentLine === num;
            return (
              <div
                key={num}
                className={`vc-code-gutter-line ${isErr ? 'err' : isExec ? 'exec' : ''}`}
              >
                {num}
              </div>
            );
          })}
        </div>

        <div ref={editorWrapRef} className="vc-code-editor-wrap">
          {/* Synchronized Syntax Highlight Underlay */}
          <pre
            ref={preRef}
            className="vc-code-highlight-pre eng-ltr"
            aria-hidden="true"
            data-testid="code-syntax-pre"
          >
            {highlightedLines.map((lineTokens, lineIdx) => {
              const num = lineIdx + 1;
              const isErr = compileError?.line === num;
              const isExec =
                showExecLine && isCustomRunning && sketchDebug?.currentLine === num;
              return (
                <div
                  key={lineIdx}
                  className={`vc-code-hl-line ${isErr ? 'err' : isExec ? 'exec' : ''}`}
                >
                  {lineTokens.length === 0 ? (
                    '\u00A0'
                  ) : (
                    lineTokens.map((tok, tIdx) => (
                      <span key={tIdx} className={`vc-cpp-${tok.type}`}>
                        {tok.text}
                      </span>
                    ))
                  )}
                </div>
              );
            })}
          </pre>

          {/* Transparent Interactive Textarea Overlay */}
          <textarea
            ref={textareaRef}
            className="vc-code-textarea vc-code-textarea-overlay vc-scroll eng-ltr"
            value={draftCode}
            onChange={(e) => {
              const nextVal = e.target.value;
              const caret = e.target.selectionStart;
              applyCodeEdit(nextVal);
              refreshCompletions(nextVal, caret, false);
            }}
            onKeyDown={handleTextareaKeyDown}
            onScroll={handleTextareaScroll}
            onClick={() => {
              if (completions.length > 0) setCompletions([]);
            }}
            onBlur={() => {
              window.setTimeout(() => setCompletions([]), 120);
            }}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label="Arduino C++ Sketch Editor"
            data-testid="code-editor-textarea"
          />

          {/* Board-Aware IntelliSense Auto-Complete Popup (portaled fixed to body so never clipped!) */}
          {completions.length > 0 &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                className="vc-code-ac-popup eng-ltr"
                style={{ top: completionAnchor.top, left: completionAnchor.left }}
                role="listbox"
                aria-label="IntelliSense Completions"
                data-testid="code-autocomplete-popup"
              >
                {completions.map((item, idx) => (
                  <button
                    key={`${item.kind}-${item.label}`}
                    type="button"
                    role="option"
                    aria-selected={idx === completionIdx}
                    className={`vc-code-ac-item ${idx === completionIdx ? 'active' : ''}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyCompletion(item);
                    }}
                    onMouseEnter={() => setCompletionIdx(idx)}
                    data-testid={`code-ac-item-${item.label}`}
                  >
                    <span className={`vc-code-ac-kind kind-${item.kind}`}>
                      {item.kind === 'method'
                        ? 'M'
                        : item.kind === 'function'
                          ? 'fn'
                          : item.kind === 'pin'
                            ? 'IO'
                            : item.kind === 'constant'
                              ? 'C'
                              : item.kind === 'object'
                                ? 'O'
                                : 'T'}
                    </span>
                    <span className="vc-code-ac-label">{item.label}</span>
                    <span className="vc-code-ac-detail">{item.detail}</span>
                  </button>
                ))}
              </div>,
              document.body
            )}
        </div>
      </div>

      {/* ==================== INLINE COMPILE ERROR BANNER ==================== */}
      {compileError && (
        <div className="vc-code-error-banner" role="alert" data-testid="code-compile-error">
          <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            <strong>
              {t.codeCompileErrorLine} <span className="eng-ltr">{compileError.line}</span>:
            </strong>{' '}
            {lang === 'fa' ? compileError.messageFa : compileError.messageEn}
          </span>
        </div>
      )}

      {/* ==================== SMART WIRING MISMATCH HINT ==================== */}
      {unwiredPins.length > 0 && (
        <div className="vc-code-wiring-hint" data-testid="code-wiring-hint">
          <Cable size={13} style={{ flexShrink: 0, color: 'var(--amber)' }} />
          <span>
            {t.codeWiringHintPrefix}{' '}
            <strong className="eng-ltr">{unwiredPins.join(', ')}</strong> — {t.codeWiringHintSuffix}
          </span>
        </div>
      )}

      {/* ==================== COLLAPSIBLE LIVE HARDWARE WATCH ==================== */}
      {targetMcu && (
        <div className="vc-code-watch-section" data-testid="code-live-watch">
          <button
            type="button"
            className="vc-code-watch-toggle"
            onClick={() => setLiveWatchOpen((v) => !v)}
            aria-expanded={liveWatchOpen}
            data-testid="code-live-watch-toggle"
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Cpu size={12} style={{ color: 'var(--accent)' }} />
              <span>{t.codeLiveWatchTitle}</span>
              <span className="vc-badge" style={{ fontSize: 9.5, padding: '0 5px' }}>
                <span className="eng-ltr">{watchPinRows.length}</span> {t.codeWatchPinsShort} ·{' '}
                <span className="eng-ltr">{watchGlobalEntries.length}</span> {t.codeWatchVarsShort}
              </span>
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {sketchDebug && (
                <span className="vc-code-watch-clock eng-ltr">
                  {(sketchDebug.virtualTimeMs / 1000).toFixed(2)}s
                </span>
              )}
              {sketchDebug && sketchDebug.serialRxBufferedBytes > 0 && (
                <span className="vc-badge vc-badge-accent eng-ltr" style={{ fontSize: 9.2 }}>
                  RX {sketchDebug.serialRxBufferedBytes}B
                </span>
              )}
              {liveWatchOpen ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
            </span>
          </button>

          {liveWatchOpen && (
            <div className="vc-code-watch-body vc-scroll">
              {!sketchDebug ? (
                <div className="vc-code-watch-empty">{t.codeWatchIdleHint}</div>
              ) : (
                <div className="vc-code-watch-grid">
                  {/* Live Pins Column */}
                  <div className="vc-code-watch-col">
                    <div className="vc-code-watch-col-title">{t.codeWatchPinsHeader}</div>
                    {watchPinRows.length === 0 ? (
                      <div className="vc-code-watch-empty">—</div>
                    ) : (
                      <div className="vc-code-watch-list eng-ltr">
                        {watchPinRows.map((p) => (
                          <div key={p.pinId} className="vc-code-watch-row">
                            <span className="vc-code-watch-pin">{p.pinId}</span>
                            <span className="vc-code-watch-mode">{p.modeTag}</span>
                            <span className={`vc-code-watch-state tone-${p.stateTone}`}>
                              {p.stateLabel}
                            </span>
                            <span className="vc-code-watch-v">
                              {formatLiveVoltage(p.liveV)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Live Variables Column */}
                  <div className="vc-code-watch-col">
                    <div className="vc-code-watch-col-title">{t.codeWatchVarsHeader}</div>
                    {watchGlobalEntries.length === 0 ? (
                      <div className="vc-code-watch-empty">—</div>
                    ) : (
                      <div className="vc-code-watch-list eng-ltr">
                        {watchGlobalEntries.map(([name, val]) => (
                          <div key={name} className="vc-code-watch-var-row">
                            <span className="vc-code-watch-var-k">{name}</span>
                            <span className="vc-code-watch-var-v">{String(val)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== PRO ACTION BAR (VERIFY / UPLOAD / STOP / RESET / CONSOLE) ==================== */}
      <div className="vc-code-action-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 30, paddingInline: 9, fontSize: 11 }}
            disabled={!targetMcu}
            onClick={handleVerify}
            title={t.codeVerifyTooltip}
            data-testid="code-verify-btn"
          >
            <Sparkles size={12} style={{ color: 'var(--accent)' }} />
            <span>{t.codeVerifyBtn}</span>
          </button>

          <button
            type="button"
            className="vc-btn vc-btn-autobuild"
            style={{ height: 30, paddingInline: 11, fontSize: 11.2 }}
            disabled={!targetMcu}
            onClick={handleUploadRun}
            title={t.codeShortcutHint}
            data-testid="code-upload-run-btn"
          >
            <Play size={13} />
            <span>{t.codeUploadRun}</span>
          </button>

          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 30, paddingInline: 9, fontSize: 11 }}
            disabled={!targetMcu}
            onClick={handleStop}
            data-testid="code-stop-btn"
          >
            <Square size={11} />
            <span>{t.codeStop}</span>
          </button>

          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 30, paddingInline: 8, fontSize: 11 }}
            disabled={!targetMcu}
            onClick={handleResetMcu}
            title={t.codeResetMcuBtn}
            data-testid="code-reset-mcu-btn"
          >
            <RefreshCw size={12} />
            <span>{t.codeResetMcuShort}</span>
          </button>
        </div>

        <button
          type="button"
          className={`vc-btn vc-btn-surface ${serialOpen ? 'active' : ''}`}
          style={{ height: 30, paddingInline: 8, fontSize: 10.8, flexShrink: 0 }}
          onClick={() => setSerialOpen((v) => !v)}
          aria-pressed={serialOpen}
          title={serialOpen ? t.codeCloseSerial : t.codeShowSerial}
          data-testid="code-toggle-serial-btn"
        >
          <Terminal size={12} />
          <span>{t.codeToggleSerial}</span>
          <span className="vc-badge eng-ltr" style={{ fontSize: 9.5, padding: '0 5px' }}>
            {serialLines.length}
          </span>
        </button>
      </div>

      {/* ==================== BOTTOM CONSOLE: SERIAL MONITOR & LIVE SVG PLOTTER ==================== */}
      {serialOpen && (
        <div className="vc-serial-panel" data-testid="code-serial-monitor">
          <div className="vc-serial-header">
            <div className="vc-serial-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={consoleTab === 'monitor'}
                className={`vc-serial-tab ${consoleTab === 'monitor' ? 'active' : ''}`}
                onClick={() => setConsoleTab('monitor')}
                data-testid="serial-tab-monitor"
              >
                <Terminal size={12} />
                <span>{t.codeSerialTabMonitor}</span>
                <span className="vc-serial-tab-badge eng-ltr">{serialLines.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={consoleTab === 'plotter'}
                className={`vc-serial-tab ${consoleTab === 'plotter' ? 'active' : ''}`}
                onClick={() => setConsoleTab('plotter')}
                data-testid="serial-tab-plotter"
              >
                <Activity size={12} />
                <span>{t.codeSerialTabPlotter}</span>
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
              {consoleTab === 'monitor' && (
                <>
                  <button
                    type="button"
                    className={`vc-serial-mini-btn ${showTimestamps ? 'active' : ''}`}
                    onClick={() => setShowTimestamps((v) => !v)}
                    title={t.codeSerialTimestamps}
                    data-testid="serial-timestamp-toggle"
                  >
                    <Clock size={11} />
                  </button>
                  <button
                    type="button"
                    className={`vc-serial-mini-btn ${autoScroll ? 'active' : ''}`}
                    onClick={() => setAutoScroll((v) => !v)}
                    title={t.codeSerialAutoScroll}
                    data-testid="serial-autoscroll-toggle"
                  >
                    <ArrowDownToLine size={11} />
                  </button>
                  <button
                    type="button"
                    className="vc-serial-mini-btn"
                    disabled={serialLines.length === 0}
                    onClick={() => void handleCopySerial()}
                    title={t.codeCopyBtn}
                    data-testid="code-serial-copy-btn"
                  >
                    {copiedSerial ? (
                      <Check size={11} style={{ color: '#34d399' }} />
                    ) : (
                      <Copy size={11} />
                    )}
                  </button>
                  <button
                    type="button"
                    className="vc-serial-mini-btn"
                    disabled={!targetMcu || serialLines.length === 0}
                    onClick={() => targetMcu && clearMcuSerial(targetMcu.id)}
                    title={t.codeSerialClear}
                    data-testid="code-serial-clear-btn"
                  >
                    <Trash2 size={11} />
                  </button>
                </>
              )}

              <button
                type="button"
                className="vc-btn vc-serial-close-btn"
                onClick={() => setSerialOpen(false)}
                aria-label={t.codeCloseSerial}
                title={t.codeCloseSerial}
                data-testid="code-serial-close-btn"
              >
                <X size={12} />
              </button>
            </div>
          </div>

          {consoleTab === 'monitor' ? (
            <>
              {/* Interactive Bidirectional Serial Input Row */}
              <div className="vc-serial-input-row">
                <input
                  type="text"
                  dir="ltr"
                  className="vc-serial-input eng-ltr"
                  placeholder={t.codeSerialInputPlaceholder}
                  value={serialInput}
                  disabled={!targetMcu}
                  onChange={(e) => setSerialInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSendSerial();
                    }
                  }}
                  data-testid="serial-input"
                />
                <select
                  className="vc-serial-ending-select eng-ltr"
                  value={serialLineEnding}
                  onChange={(e) => setSerialLineEnding(e.target.value as LineEndingId)}
                  aria-label="Line Ending"
                  data-testid="serial-line-ending"
                >
                  <option value="nl">NL (\n)</option>
                  <option value="cr">CR (\r)</option>
                  <option value="crlf">CRLF</option>
                  <option value="none">None</option>
                </select>
                <button
                  type="button"
                  className="vc-serial-send-btn"
                  disabled={!targetMcu}
                  onClick={handleSendSerial}
                  data-testid="serial-send-btn"
                >
                  <Send size={11} />
                  <span>{t.codeSerialSendBtn}</span>
                </button>
              </div>

              {/* Scrollable Terminal Output */}
              <div className="vc-serial-body-wrap">
                <div
                  ref={serialBodyRef}
                  className="vc-serial-body vc-scroll"
                  onScroll={handleSerialScroll}
                  data-testid="code-serial-output"
                >
                  {serialLines.length === 0 ? (
                    <div style={{ color: '#64748b', fontStyle: 'italic' }}>
                      {t.codeSerialEmpty}
                    </div>
                  ) : (
                    serialLines.map((rawLine, idx) => {
                      const tsMatch = TIMESTAMP_PREFIX_RE.exec(rawLine);
                      const tsText = tsMatch ? tsMatch[0] : '';
                      const bodyText = tsMatch ? rawLine.slice(tsText.length) : rawLine;
                      return (
                        <div
                          key={idx}
                          style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
                        >
                          <span style={{ color: '#38bdf8', opacity: 0.65, marginRight: 5 }}>
                            &gt;
                          </span>
                          {showTimestamps && tsText && (
                            <span className="vc-serial-ts">{tsText}</span>
                          )}
                          <span>{bodyText}</span>
                        </div>
                      );
                    })
                  )}
                </div>

                {!autoScroll && serialLines.length > 0 && (
                  <button
                    type="button"
                    className="vc-serial-jump-btn"
                    onClick={handleJumpSerialBottom}
                    data-testid="serial-jump-bottom"
                  >
                    <ArrowDownToLine size={11} />
                    <span>{t.codeSerialJumpBottom}</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <SerialPlotterCanvas
              serialLines={serialLines}
              lang={lang}
              targetKey={targetMcu?.id ?? 'none'}
            />
          )}
        </div>
      )}
    </aside>
  );
};
