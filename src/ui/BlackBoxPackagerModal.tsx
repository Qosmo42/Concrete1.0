/**
 * CircuitLoft 4.0 — Universal Black-Box DIP IC Packager Modal
 *
 * Lazily loaded via `React.lazy` in `App.tsx` (0 bytes on initial boot).
 * Lets the user package ANY breadboard circuit into a real, reusable, pin-accurate
 * DIP-8..DIP-24 Black-Box IC stored in `voltcraft_blackboxes_v1` and immediately
 * usable in both 3D Workbench and 2D Schematic!
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Box,
  Cpu,
  Download,
  FlaskConical,
  Layers,
  PackagePlus,
  Play,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  BLACKBOX_ACCENT_HEX,
  BLACKBOX_PACKAGE_PIN_COUNT,
  characterizeWorkbenchCircuit,
  detectCircuitBlackBoxDraft,
  downloadBlackBoxFile,
  openBlackBoxFileDialog,
  publishCrossStudioBlackBoxHandoff,
  type BlackBoxAccentId,
  type BlackBoxAnalogSample,
  type BlackBoxBehaviorKind,
  type BlackBoxDefinition,
  type BlackBoxDraft,
  type BlackBoxPackageKind,
  type BlackBoxPinDef,
  type BlackBoxPinDir,
  type BlackBoxTruthRow,
} from '../core/blackbox';
import {
  getSubTrackSpec,
  TARGET_STUDIO_META,
  type TargetStudioId,
} from '../core/subtracks';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';

const PACKAGE_OPTIONS: readonly BlackBoxPackageKind[] = [
  'dip-8',
  'dip-14',
  'dip-16',
  'dip-20',
  'dip-24',
];

const ACCENT_OPTIONS: readonly BlackBoxAccentId[] = [
  'emerald',
  'indigo',
  'amber',
  'cyan',
  'rose',
  'violet',
];

const PIN_DIR_OPTIONS: readonly BlackBoxPinDir[] = ['in', 'out', 'bidir', 'vcc', 'gnd'];

function resizePinsForPackage(
  currentPins: BlackBoxPinDef[],
  nextPkg: BlackBoxPackageKind
): BlackBoxPinDef[] {
  const targetCount = BLACKBOX_PACKAGE_PIN_COUNT[nextPkg];
  const byNum = new Map<number, BlackBoxPinDef>();
  for (const p of currentPins) {
    if (p.pinNumber >= 1 && p.pinNumber <= targetCount) {
      byNum.set(p.pinNumber, { ...p });
    }
  }
  const out: BlackBoxPinDef[] = [];
  for (let num = 1; num <= targetCount; num++) {
    const existing = byNum.get(num);
    if (existing) {
      out.push(existing);
    } else {
      out.push({
        pinNumber: num,
        id: `NC${num}`,
        label: 'NC',
        dir: 'in',
      });
    }
  }
  return out;
}

function sanitizePartCode(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 14);
  return cleaned || 'BBX-CUSTOM';
}

export const BlackBoxPackagerModal: React.FC = () => {
  const lang = useStudioStore((s) => s.lang);
  const appMode = useStudioStore((s) => s.appMode);
  const activeSubTrack = useStudioStore((s) => s.activeSubTrack);
  const blackBoxModalOpen = useStudioStore((s) => s.blackBoxModalOpen);
  const modules = useStudioStore((s) => s.modules);
  const components = useStudioStore((s) => s.components);
  const wires = useStudioStore((s) => s.wires);
  const instruments = useStudioStore((s) => s.instruments);
  const psu = useStudioStore((s) => s.psu);
  const acSource = useStudioStore((s) => s.acSource);
  const rigol = useStudioStore((s) => s.rigol);
  const multimeter = useStudioStore((s) => s.multimeter);
  const activeLabId = useStudioStore((s) => s.activeLabId);

  const closeBlackBoxModal = useStudioStore((s) => s.closeBlackBoxModal);
  const saveBlackBoxDefinition = useStudioStore((s) => s.saveBlackBoxDefinition);
  const importBlackBoxDefinition = useStudioStore((s) => s.importBlackBoxDefinition);
  const startPlacingDevice = useStudioStore((s) => s.startPlacingDevice);
  const autoSave = useStudioStore((s) => s.autoSave);

  const targetStudio: TargetStudioId | null = useMemo(
    () => getSubTrackSpec(activeSubTrack).targetStudio ?? null,
    [activeSubTrack]
  );

  const [draft, setDraft] = useState<BlackBoxDraft | null>(null);
  const [partCode, setPartCode] = useState('BBX-01');
  const [nameFa, setNameFa] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [descriptionFa, setDescriptionFa] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [packageKind, setPackageKind] = useState<BlackBoxPackageKind>('dip-8');
  const [accent, setAccent] = useState<BlackBoxAccentId>('indigo');
  const [behaviorKind, setBehaviorKind] = useState<BlackBoxBehaviorKind>('truth-table');
  const [pins, setPins] = useState<BlackBoxPinDef[]>([]);
  const [truthTable, setTruthTable] = useState<BlackBoxTruthRow[] | undefined>(undefined);
  const [analogCurve, setAnalogCurve] = useState<BlackBoxAnalogSample[] | undefined>(undefined);
  const [charElapsedMs, setCharElapsedMs] = useState<number | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [fileFeedback, setFileFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Auto-detect current workbench circuit whenever modal opens
  useEffect(() => {
    if (!blackBoxModalOpen) return;
    const detected = detectCircuitBlackBoxDraft({
      components,
      wires,
      modules,
      activeLabId,
    });
    setDraft(detected);
    setPartCode(detected.partCode);
    setNameFa(detected.nameFa);
    setNameEn(detected.nameEn);
    setDescriptionFa(detected.descriptionFa);
    setDescriptionEn(detected.descriptionEn);
    setPackageKind(detected.packageKind);
    setAccent(detected.accent);
    setBehaviorKind(detected.behaviorKind);
    setPins(detected.pins);
    setTruthTable(undefined);
    setAnalogCurve(undefined);
    setCharElapsedMs(null);
    setSavedNotice(null);
    setFileFeedback(null);
    // Re-detect ONLY when modal transitions to open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blackBoxModalOpen]);

  // Escape closes cleanly
  useEffect(() => {
    if (!blackBoxModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeBlackBoxModal();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [blackBoxModalOpen, closeBlackBoxModal]);

  const runLiveCharacterization = useCallback(
    (
      overrideBehavior?: BlackBoxBehaviorKind,
      overridePins?: BlackBoxPinDef[]
    ): { truthTable?: BlackBoxTruthRow[]; analogCurve?: BlackBoxAnalogSample[]; elapsedMs: number } => {
      const targetBehavior = overrideBehavior ?? behaviorKind;
      const targetPins = overridePins ?? pins;
      const res = characterizeWorkbenchCircuit({
        modules,
        components,
        wires,
        instruments,
        psu,
        acSource,
        rigol,
        multimeter,
        pins: targetPins,
        behaviorKind: targetBehavior,
        inputComponentMap: draft?.inputComponentMap,
        outputComponentMap: draft?.outputComponentMap,
      });
      setTruthTable(res.truthTable);
      setAnalogCurve(res.analogCurve);
      setCharElapsedMs(res.elapsedMs);
      return res;
    },
    [
      behaviorKind,
      pins,
      modules,
      components,
      wires,
      instruments,
      psu,
      acSource,
      rigol,
      multimeter,
      draft,
    ]
  );

  const buildFinalDefinition = useCallback((): BlackBoxDefinition => {
    const cleanCode = sanitizePartCode(partCode);
    const id = `bbx-${cleanCode.toLowerCase()}-${Date.now().toString(36).slice(-4)}`;

    let finalTruth = truthTable;
    let finalAnalog = analogCurve;

    if (
      (behaviorKind === 'truth-table' && (!finalTruth || finalTruth.length === 0)) ||
      (behaviorKind === 'analog-transfer' && (!finalAnalog || finalAnalog.length === 0))
    ) {
      const res = runLiveCharacterization(behaviorKind, pins);
      finalTruth = res.truthTable;
      finalAnalog = res.analogCurve;
    }

    return {
      id,
      partCode: cleanCode,
      nameFa: nameFa.trim() || `بلک‌باکس ${cleanCode}`,
      nameEn: nameEn.trim() || `Black Box ${cleanCode}`,
      descriptionFa:
        descriptionFa.trim() ||
        `آی‌سی بسته‌بندی‌شده اختصاصی (${packageKind.toUpperCase()}) با ${pins.length} پایه.`,
      descriptionEn:
        descriptionEn.trim() ||
        `Custom packaged ${packageKind.toUpperCase()} Black-Box IC (${pins.length} pins).`,
      packageKind,
      accent,
      pins: pins.map((p) => ({
        ...p,
        id: (p.id || `P${p.pinNumber}`).trim().toUpperCase(),
        label: (p.label || p.id || `P${p.pinNumber}`).trim().toUpperCase(),
      })),
      behaviorKind,
      truthTable: behaviorKind === 'truth-table' ? finalTruth : undefined,
      analogCurve: behaviorKind === 'analog-transfer' ? finalAnalog : undefined,
      sourceSummary: draft?.sourceSummary ?? {
        componentCount: components.length,
        wireCount: wires.length,
        sourceLabId: activeLabId ?? undefined,
      },
      createdAt: new Date().toISOString(),
    };
  }, [
    partCode,
    draft,
    truthTable,
    analogCurve,
    behaviorKind,
    pins,
    nameFa,
    nameEn,
    descriptionFa,
    descriptionEn,
    packageKind,
    accent,
    components.length,
    wires.length,
    activeLabId,
    runLiveCharacterization,
  ]);

  const handleSave = (andPlace: boolean) => {
    const def = buildFinalDefinition();
    const saved = saveBlackBoxDefinition(def);
    setSavedNotice(saved.partCode);
    if (andPlace && appMode === 'workbench') {
      startPlacingDevice(saved.id);
    }
    closeBlackBoxModal();
  };

  const handleSendToTargetStudio = (dst: TargetStudioId) => {
    const def = buildFinalDefinition();
    const saved = saveBlackBoxDefinition(def);
    setSavedNotice(saved.partCode);
    // Preserve current sub-track circuit cleanly before navigating to sibling studio
    autoSave();
    const { targetUrl } = publishCrossStudioBlackBoxHandoff({
      definition: saved,
      sourceSubTrack: activeSubTrack,
      targetStudio: dst,
    });
    if (typeof window !== 'undefined' && window.location) {
      window.location.assign(targetUrl);
    }
  };

  const handleExportFile = () => {
    const tLocal = getTranslations(lang);
    try {
      const def = buildFinalDefinition();
      downloadBlackBoxFile(def);
      setFileFeedback({
        kind: 'success',
        text:
          lang === 'fa'
            ? `فایل ${def.partCode}.vcbbx.json دانلود شد.`
            : `Downloaded ${def.partCode}.vcbbx.json`,
      });
    } catch (err) {
      setFileFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : tLocal.bbxImportInvalid,
      });
    }
  };

  const handleImportFile = async () => {
    const tLocal = getTranslations(lang);
    try {
      const parsed = await openBlackBoxFileDialog();
      if (!parsed) return;
      const res = importBlackBoxDefinition(parsed);
      if (!res.ok || !res.saved) {
        setFileFeedback({ kind: 'error', text: res.error || tLocal.bbxImportInvalid });
        return;
      }
      const imported = res.saved;
      setPartCode(imported.partCode);
      setNameFa(imported.nameFa);
      setNameEn(imported.nameEn);
      setDescriptionFa(imported.descriptionFa);
      setDescriptionEn(imported.descriptionEn);
      setPackageKind(imported.packageKind);
      setAccent(imported.accent);
      setBehaviorKind(imported.behaviorKind);
      setPins(imported.pins);
      setTruthTable(imported.truthTable);
      setAnalogCurve(imported.analogCurve);
      setSavedNotice(imported.partCode);
      setFileFeedback({
        kind: 'success',
        text:
          lang === 'fa'
            ? `آی‌سی ${imported.partCode} با موفقیت از فایل وارد و ذخیره شد.`
            : `Imported ${imported.partCode} into your Black-Box library.`,
      });
    } catch (err) {
      setFileFeedback({
        kind: 'error',
        text: `${tLocal.bbxImportInvalid}${err instanceof Error ? ` (${err.message})` : ''}`,
      });
    }
  };

  const handlePackageChange = (nextPkg: BlackBoxPackageKind) => {
    setPackageKind(nextPkg);
    setPins((cur) => resizePinsForPackage(cur, nextPkg));
  };

  const handlePinChange = (
    pinNumber: number,
    field: 'label' | 'dir',
    val: string
  ) => {
    setPins((cur) =>
      cur.map((p) => {
        if (p.pinNumber !== pinNumber) return p;
        if (field === 'dir') {
          return { ...p, dir: val as BlackBoxPinDir };
        }
        const clean = val.toUpperCase().slice(0, 8);
        return { ...p, label: clean, id: clean || `P${pinNumber}` };
      })
    );
  };

  const halfCount = Math.max(4, Math.floor(pins.length / 2));
  const leftPins = useMemo(
    () => pins.filter((p) => p.pinNumber <= halfCount).sort((a, b) => a.pinNumber - b.pinNumber),
    [pins, halfCount]
  );
  const rightPins = useMemo(
    () => pins.filter((p) => p.pinNumber > halfCount).sort((a, b) => b.pinNumber - a.pinNumber),
    [pins, halfCount]
  );

  if (!blackBoxModalOpen) return null;

  const t = getTranslations(lang);
  const accentHex = BLACKBOX_ACCENT_HEX[accent];
  const inPinIds = pins.filter((p) => p.dir === 'in' && !p.id.startsWith('NC')).map((p) => p.id);
  const outPinIds = pins.filter((p) => p.dir === 'out' && !p.id.startsWith('NC')).map((p) => p.id);

  return (
    <div
      className="vc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t.bbxModalTitle}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeBlackBoxModal();
      }}
    >
      <section
        className="vc-bbx-modal"
        data-testid="blackbox-packager-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* TOP HEADER */}
        <header className="vc-labs-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
            <div
              className="vc-brand-mark"
              style={{ background: `linear-gradient(135deg, ${accentHex}, #0f172a)` }}
            >
              <PackagePlus size={16} strokeWidth={2.4} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-primary)' }}>
                {t.bbxModalTitle}
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                {lang === 'fa'
                  ? `مدار فعلی: ${components.length} قطعه و ${wires.length} سیم → تبدیل به آی‌سی DIP اختصاصی`
                  : `Current bench: ${components.length} parts & ${wires.length} wires → Custom DIP IC`}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 30, paddingInline: 10, fontSize: 11.2 }}
              onClick={() => void handleImportFile()}
              data-testid="bbx-import-file-btn"
            >
              <Upload size={13} />
              <span>{t.bbxImportFileBtn}</span>
            </button>
            <button
              type="button"
              className="vc-btn vc-btn-icon"
              onClick={() => closeBlackBoxModal()}
              aria-label={t.pickClose}
              data-testid="bbx-modal-close-btn"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {fileFeedback && (
          <div
            className={`vc-bbx-feedback-banner ${fileFeedback.kind}`}
            role="status"
            data-testid="bbx-file-feedback"
          >
            <span>{fileFeedback.text}</span>
            <button
              type="button"
              className="vc-btn vc-btn-icon"
              style={{ width: 22, height: 22 }}
              onClick={() => setFileFeedback(null)}
              aria-label="Dismiss"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {/* BODY: 2-COLUMN PACKAGER WORKSPACE */}
        <div className="vc-bbx-body vc-scroll">
          <div className="vc-bbx-grid">
            {/* COLUMN 1: METADATA, ACCENT, PACKAGE & LIVE CHIP PREVIEW */}
            <div className="vc-bbx-col">
              {/* Live 2D Obsidian DIP IC Chip Preview */}
              <div className="vc-bbx-chip-preview-box" dir="ltr">
                <svg
                  viewBox="0 0 340 128"
                  width="100%"
                  height="118"
                  className="eng-ltr"
                  role="img"
                  aria-label={`DIP preview ${partCode}`}
                >
                  {/* Top Pins (N .. N/2+1) */}
                  {rightPins.map((p, i) => {
                    const count = Math.max(1, rightPins.length);
                    const span = Math.min(248, count * 22);
                    const startX = 170 - span / 2 + span / (count * 2);
                    const x = startX + (i * span) / count;
                    return (
                      <g key={`tp-${p.pinNumber}`}>
                        <rect x={x - 3} y={14} width={6} height={18} rx={1.5} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />
                        <text x={x} y={10} textAnchor="middle" fontSize="7.2" fontWeight="700" fill="#94a3b8" fontFamily="monospace">
                          {p.label.slice(0, 5)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Bottom Pins (1 .. N/2) */}
                  {leftPins.map((p, i) => {
                    const count = Math.max(1, leftPins.length);
                    const span = Math.min(248, count * 22);
                    const startX = 170 - span / 2 + span / (count * 2);
                    const x = startX + (i * span) / count;
                    return (
                      <g key={`bp-${p.pinNumber}`}>
                        <rect x={x - 3} y={92} width={6} height={18} rx={1.5} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />
                        <text x={x} y={122} textAnchor="middle" fontSize="7.2" fontWeight="700" fill="#94a3b8" fontFamily="monospace">
                          {p.label.slice(0, 5)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Obsidian IC Epoxy Body */}
                  <rect x={36} y={30} width={268} height={64} rx={7} fill="#141821" stroke="#334155" strokeWidth={1.6} />
                  {/* Colored Metallic Accent Bars */}
                  <rect x={37} y={31} width={266} height={4.5} rx={2} fill={accentHex} />
                  <rect x={37} y={88.5} width={266} height={4.5} rx={2} fill={accentHex} opacity={0.85} />
                  {/* Pin-1 Semicircular Notch & Dot */}
                  <path d="M 36 53 A 9 9 0 0 1 36 71" fill="#090d14" stroke="#475569" strokeWidth={1.2} />
                  <circle cx={49} cy={80} r={3.2} fill={accentHex} />
                  {/* Live Status LED */}
                  <circle cx={290} cy={46} r={3.6} fill="#34d399" />
                  {/* Laser-Etched Part Code */}
                  <text x={170} y={62} textAnchor="middle" fontSize="15.5" fontWeight="900" fill="#f8fafc" fontFamily="monospace" letterSpacing="0.06em">
                    {sanitizePartCode(partCode)}
                  </text>
                  <text x={170} y={77} textAnchor="middle" fontSize="8.8" fontWeight="700" fill="#94a3b8" fontFamily="monospace">
                    BLACK BOX · {packageKind.toUpperCase()} ({pins.length} PINS)
                  </text>
                </svg>
              </div>

              {/* Metadata Inputs */}
              <div className="vc-bbx-card">
                <div className="vc-bbx-form-row">
                  <div className="vc-field" style={{ flex: 1 }}>
                    <label className="vc-field-label" htmlFor="bbx-name-fa">
                      {t.bbxNameLabel} (FA)
                    </label>
                    <input
                      id="bbx-name-fa"
                      type="text"
                      className="vc-input"
                      value={nameFa}
                      onChange={(e) => setNameFa(e.target.value)}
                      placeholder="مثلاً: نیم‌جمع‌کننده سفارشی"
                      data-testid="bbx-name-fa-input"
                    />
                  </div>
                  <div className="vc-field" style={{ flex: 1 }}>
                    <label className="vc-field-label" htmlFor="bbx-name-en">
                      {t.bbxNameLabel} (EN)
                    </label>
                    <input
                      id="bbx-name-en"
                      type="text"
                      className="vc-input eng-ltr"
                      value={nameEn}
                      onChange={(e) => setNameEn(e.target.value)}
                      placeholder="e.g. Custom Half Adder"
                      data-testid="bbx-name-en-input"
                    />
                  </div>
                </div>

                <div className="vc-bbx-form-row">
                  <div className="vc-field" style={{ flex: 1 }}>
                    <label className="vc-field-label" htmlFor="bbx-partcode">
                      {t.bbxPartCodeLabel}
                    </label>
                    <input
                      id="bbx-partcode"
                      type="text"
                      className="vc-input eng-ltr"
                      value={partCode}
                      onChange={(e) => setPartCode(e.target.value.toUpperCase())}
                      maxLength={14}
                      placeholder="BBX-HA01"
                      data-testid="bbx-partcode-input"
                    />
                  </div>

                  {/* Accent Color Swatches */}
                  <div className="vc-field" style={{ flex: 1 }}>
                    <span className="vc-field-label">{t.bbxAccentLabel}</span>
                    <div className="vc-bbx-swatch-row">
                      {ACCENT_OPTIONS.map((a) => (
                        <button
                          key={a}
                          type="button"
                          className={`vc-bbx-swatch ${accent === a ? 'active' : ''}`}
                          style={{ backgroundColor: BLACKBOX_ACCENT_HEX[a] }}
                          onClick={() => setAccent(a)}
                          title={a}
                          aria-label={`Accent ${a}`}
                          data-testid={`bbx-accent-${a}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="vc-field">
                  <label className="vc-field-label" htmlFor="bbx-desc">
                    {lang === 'fa' ? 'توضیحات عملکرد' : 'Functional Description'}
                  </label>
                  <input
                    id="bbx-desc"
                    type="text"
                    className={`vc-input ${lang === 'en' ? 'eng-ltr' : ''}`}
                    value={lang === 'fa' ? descriptionFa : descriptionEn}
                    onChange={(e) =>
                      lang === 'fa'
                        ? setDescriptionFa(e.target.value)
                        : setDescriptionEn(e.target.value)
                    }
                    placeholder={
                      lang === 'fa'
                        ? 'شرح کوتاه عملکرد آی‌سی برای نمایش در دیتاشیت...'
                        : 'Short datasheet summary of this custom IC...'
                    }
                    data-testid="bbx-desc-input"
                  />
                </div>

                {/* Package Size Selector */}
                <div className="vc-field">
                  <span className="vc-field-label">{t.bbxPackageLabel}</span>
                  <div className="vc-seg" dir="ltr" style={{ width: '100%' }}>
                    {PACKAGE_OPTIONS.map((pkg) => (
                      <button
                        key={pkg}
                        type="button"
                        className={`vc-seg-btn eng-ltr ${packageKind === pkg ? 'active' : ''}`}
                        style={{ flex: 1, justifyContent: 'center', fontSize: 10.5 }}
                        onClick={() => handlePackageChange(pkg)}
                        data-testid={`bbx-pkg-${pkg}`}
                      >
                        {pkg.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Behavioral Model Kind */}
                <div className="vc-field">
                  <span className="vc-field-label">
                    {lang === 'fa' ? 'نوع مدل رفتاری' : 'Behavioral Model Type'}
                  </span>
                  <div className="vc-seg" style={{ width: '100%' }}>
                    <button
                      type="button"
                      className={`vc-seg-btn ${behaviorKind === 'truth-table' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() => setBehaviorKind('truth-table')}
                      data-testid="bbx-mode-truth-table"
                    >
                      <Cpu size={12} />
                      <span>{lang === 'fa' ? 'جدول درستی دیجیتال' : 'Digital Truth Table'}</span>
                    </button>
                    <button
                      type="button"
                      className={`vc-seg-btn ${behaviorKind === 'analog-transfer' ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() => setBehaviorKind('analog-transfer')}
                      data-testid="bbx-mode-analog"
                    >
                      <Layers size={12} />
                      <span>{lang === 'fa' ? 'منحنی انتقال آنالوگ' : 'Analog Transfer Curve'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* COLUMN 2: PINOUT EDITOR + LIVE MNA CHARACTERIZATION PREVIEW */}
            <div className="vc-bbx-col">
              {/* Editable JEDEC Pinout Grid */}
              <div className="vc-bbx-card">
                <div className="vc-field-label" style={{ justifyContent: 'space-between' }}>
                  <span>
                    {lang === 'fa' ? 'پیکربندی پایه‌ها (JEDEC DIP)' : 'JEDEC DIP Pinout Editor'}
                  </span>
                  <span className="vc-badge eng-ltr" style={{ fontSize: 10 }}>
                    {pins.length} PINS
                  </span>
                </div>

                <div className="vc-bbx-pin-grid vc-scroll" dir="ltr">
                  <div className="vc-bbx-pin-col">
                    {leftPins.map((p) => (
                      <div key={p.pinNumber} className="vc-bbx-pin-row">
                        <span className="vc-bbx-pin-num eng-ltr">{p.pinNumber}</span>
                        <input
                          type="text"
                          className="vc-bbx-pin-input eng-ltr"
                          value={p.label}
                          onChange={(e) => handlePinChange(p.pinNumber, 'label', e.target.value)}
                          aria-label={`Pin ${p.pinNumber} label`}
                        />
                        <select
                          className="vc-bbx-pin-dir eng-ltr"
                          value={p.dir}
                          onChange={(e) => handlePinChange(p.pinNumber, 'dir', e.target.value)}
                          aria-label={`Pin ${p.pinNumber} direction`}
                        >
                          {PIN_DIR_OPTIONS.map((d) => (
                            <option key={d} value={d}>
                              {d.toUpperCase()}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                  <div className="vc-bbx-pin-col">
                    {rightPins.map((p) => (
                      <div key={p.pinNumber} className="vc-bbx-pin-row">
                        <span className="vc-bbx-pin-num eng-ltr">{p.pinNumber}</span>
                        <input
                          type="text"
                          className="vc-bbx-pin-input eng-ltr"
                          value={p.label}
                          onChange={(e) => handlePinChange(p.pinNumber, 'label', e.target.value)}
                          aria-label={`Pin ${p.pinNumber} label`}
                        />
                        <select
                          className="vc-bbx-pin-dir eng-ltr"
                          value={p.dir}
                          onChange={(e) => handlePinChange(p.pinNumber, 'dir', e.target.value)}
                          aria-label={`Pin ${p.pinNumber} direction`}
                        >
                          {PIN_DIR_OPTIONS.map((d) => (
                            <option key={d} value={d}>
                              {d.toUpperCase()}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Live MNA Characterization Panel */}
              <div className="vc-bbx-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <span className="vc-field-label" style={{ margin: 0 }}>
                    <FlaskConical size={13} style={{ color: 'var(--accent)', marginInlineEnd: 4 }} />
                    <span>{t.bbxTruthTableTitle}</span>
                  </span>
                  <button
                    type="button"
                    className="vc-btn vc-btn-primary"
                    style={{ height: 28, paddingInline: 10, fontSize: 11 }}
                    onClick={() => runLiveCharacterization()}
                    data-testid="bbx-characterize-btn"
                  >
                    <Play size={12} fill="currentColor" />
                    <span>{t.bbxCharacterizeBtn}</span>
                  </button>
                </div>

                {truthTable && truthTable.length > 0 ? (
                  <div className="vc-bbx-table-wrap vc-scroll" dir="ltr" data-testid="bbx-truth-table-preview">
                    <table className="vc-pspice-table eng-ltr">
                      <thead>
                        <tr>
                          {inPinIds.map((pid) => (
                            <th key={`in-${pid}`}>{pid}</th>
                          ))}
                          {outPinIds.map((pid) => (
                            <th key={`out-${pid}`} style={{ color: '#34d399' }}>
                              {pid} (V)
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {truthTable.slice(0, 16).map((row, rIdx) => (
                          <tr key={rIdx}>
                            {inPinIds.map((pid) => (
                              <td key={pid} style={{ color: row.inputs[pid] ? '#38bdf8' : '#94a3b8' }}>
                                {row.inputs[pid] ?? 0}
                              </td>
                            ))}
                            {outPinIds.map((pid) => {
                              const bit = row.outputs[pid] ?? 0;
                              const v = row.outputVolts?.[pid];
                              return (
                                <td key={pid} style={{ fontWeight: 800, color: bit ? '#34d399' : '#94a3b8' }}>
                                  {bit} {typeof v === 'number' ? `(${v.toFixed(1)}V)` : ''}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {charElapsedMs !== null && (
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
                        MNA Sweep: {truthTable.length} states in {charElapsedMs} ms
                      </div>
                    )}
                  </div>
                ) : analogCurve && analogCurve.length > 0 ? (
                  <div className="vc-bbx-table-wrap vc-scroll" dir="ltr" data-testid="bbx-analog-curve-preview">
                    <table className="vc-pspice-table eng-ltr">
                      <thead>
                        <tr>
                          <th>Vin (V)</th>
                          <th style={{ color: '#34d399' }}>Vout (V)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analogCurve.map((pt, idx) => (
                          <tr key={idx}>
                            <td>{pt.vinV.toFixed(2)} V</td>
                            <td style={{ color: '#34d399', fontWeight: 800 }}>{pt.voutV.toFixed(3)} V</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="vc-bbx-char-empty">
                    <span>
                      {lang === 'fa'
                        ? 'دکمه «استخراج مدل و جدول درستی زنده» را بزنید تا موتور شبیه‌ساز تمام ترکیب‌های ورودی مدار فعلی را با MNA واقعی اندازه‌گیری کند.'
                        : 'Click "Extract Live Model / Truth Table" to run a real non-mutating MNA sweep over your workbench circuit.'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* FOOTER ACTIONS */}
        <footer className="vc-labs-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-secondary)' }}>
            <Box size={13} style={{ color: accentHex }} />
            <span className="eng-ltr">{sanitizePartCode(partCode)}</span>
            <span>•</span>
            <span className="eng-ltr">{packageKind.toUpperCase()}</span>
            {savedNotice && (
              <span className="vc-badge vc-badge-emerald eng-ltr">Saved {savedNotice}</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 34, paddingInline: 12 }}
              onClick={handleExportFile}
              data-testid="bbx-export-file-btn"
            >
              <Download size={14} />
              <span>{t.bbxExportFileBtn}</span>
            </button>

            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 34, paddingInline: 12 }}
              onClick={() => closeBlackBoxModal()}
            >
              <span>{t.pickClose}</span>
            </button>

            <button
              type="button"
              className="vc-btn vc-btn-primary"
              style={{ height: 34, paddingInline: 14 }}
              onClick={() => handleSave(false)}
              data-testid="bbx-save-btn"
            >
              <PackagePlus size={14} />
              <span>{t.bbxSaveToLibraryBtn}</span>
            </button>

            {appMode === 'workbench' && (
              <button
                type="button"
                className="vc-btn vc-btn-autobuild"
                style={{ height: 34, paddingInline: 14 }}
                onClick={() => handleSave(true)}
                data-testid="bbx-save-and-place-btn"
              >
                <Sparkles size={14} />
                <span>
                  {lang === 'fa' ? 'ذخیره و قرار دادن روی برد' : 'Save & Place on Board'}
                </span>
              </button>
            )}

            {targetStudio && (() => {
              const dstMeta = TARGET_STUDIO_META[targetStudio];
              const labelFa =
                targetStudio === 'telecom'
                  ? 'ارسال و نمایش در استودیو مخابرات'
                  : targetStudio === 'power'
                    ? 'ارسال به استودیو قدرت'
                    : 'ارسال به استودیو سیستم دیجیتال';
              const labelEn =
                targetStudio === 'telecom'
                  ? 'Send & View in Telecom Studio'
                  : targetStudio === 'power'
                    ? 'Send to Power Studio'
                    : 'Send to Digital Studio';
              return (
                <button
                  type="button"
                  className="vc-btn vc-btn-studio-handoff"
                  style={
                    {
                      height: 34,
                      paddingInline: 14,
                      '--handoff-accent': dstMeta.accentHex,
                    } as React.CSSProperties
                  }
                  onClick={() => handleSendToTargetStudio(targetStudio)}
                  data-testid={`bbx-send-to-studio-${targetStudio}`}
                >
                  <ArrowUpRight size={14} />
                  <span>{lang === 'fa' ? labelFa : labelEn}</span>
                </button>
              );
            })()}
          </div>
        </footer>
      </section>
    </div>
  );
};
