/**
 * CircuitLoft — Commercial PCB Manufacturing Stackup, Board Size & IPC-2221 Calculator Panel
 */

import React, { useEffect, useState } from 'react';
import { Calculator, Layers, Ruler, Sliders } from 'lucide-react';
import {
  calculateIpc2221MaxCurrentA,
  calculateIpc2221TraceWidthMm,
  getPcbCornerRadiusMm,
  getPcbFabSpec,
  PCB_COPPER_WEIGHT_OPTIONS_OZ,
  PCB_FAB_PRESETS,
  PCB_FINISH_SPECS,
  PCB_MATERIAL_SPECS,
  PCB_MIN_HEIGHT_MM,
  PCB_MIN_WIDTH_MM,
  PCB_SILKSCREEN_HEX,
  PCB_THICKNESS_OPTIONS_MM,
  type PcbBoardDocument,
  type PcbCopperWeightOz,
  type PcbFabPresetId,
  type PcbFabSpec,
  type PcbMaterialId,
  type PcbSilkscreenColor,
  type PcbSurfaceFinish,
} from '../core/pcb';
import type { StudioLang } from '../core/types';

export interface PcbFabPanelProps {
  doc: PcbBoardDocument;
  lang: StudioLang;
  highlightedNetId: string | null;
  manualTraceWidthMm: number;
  onChangeManualTraceWidth: (wMm: number) => void;
  onResizeBoard: (wMm: number, hMm: number) => void;
  onUpdateFabSpec: (patch: {
    fabSpec?: Partial<PcbFabSpec>;
    thicknessMm?: number;
    cornerRadiusMm?: number;
    mountingHolesEnabled?: boolean;
  }) => void;
  onApplyWidthToNet: (netId: string, widthMm: number, currentAmps: number) => void;
}

const MATERIAL_IDS: readonly PcbMaterialId[] = [
  'fr4-tg135',
  'fr4-tg170',
  'aluminum-mcpcb',
  'rogers-ro4350b',
  'cem1',
];

const FINISH_IDS: readonly PcbSurfaceFinish[] = [
  'enig',
  'hasl-leadfree',
  'hasl',
  'osp',
  'immersion-silver',
];

const SILK_COLORS: readonly { id: PcbSilkscreenColor; fa: string; en: string }[] = [
  { id: 'white', fa: 'سفید', en: 'White' },
  { id: 'black', fa: 'مشکی', en: 'Black' },
  { id: 'yellow', fa: 'زرد', en: 'Yellow' },
];

const FAB_PRESET_IDS: readonly PcbFabPresetId[] = [
  'standard-jlcpcb',
  'precision-4mil',
  'heavy-copper',
];

export const PcbFabPanel: React.FC<PcbFabPanelProps> = React.memo(
  ({
    doc,
    lang,
    highlightedNetId,
    manualTraceWidthMm,
    onChangeManualTraceWidth,
    onResizeBoard,
    onUpdateFabSpec,
    onApplyWidthToNet,
  }) => {
    const fab = getPcbFabSpec(doc);
    const matMeta = PCB_MATERIAL_SPECS[fab.material];
    const finishMeta = PCB_FINISH_SPECS[fab.surfaceFinish];

    const [draftW, setDraftW] = useState(String(Math.round(doc.widthMm)));
    const [draftH, setDraftH] = useState(String(Math.round(doc.heightMm)));
    const [ipcCurrentA, setIpcCurrentA] = useState('1.0');
    const [ipcDeltaT, setIpcDeltaT] = useState('10');

    useEffect(() => {
      setDraftW(String(Math.round(doc.widthMm)));
      setDraftH(String(Math.round(doc.heightMm)));
    }, [doc.widthMm, doc.heightMm]);

    const parsedAmps = Math.max(0.05, Number.parseFloat(ipcCurrentA) || 0);
    const parsedDt = Math.max(2, Math.min(60, Number.parseFloat(ipcDeltaT) || 10));
    const recWidthMm = calculateIpc2221TraceWidthMm(parsedAmps, fab.copperOz, parsedDt, true);
    const recWidthMil = recWidthMm / 0.0254;
    const safeRecMm = Math.max(fab.minTraceWidthMm, Math.ceil(recWidthMm * 20) / 20);
    const activeRouteCapacityA = calculateIpc2221MaxCurrentA(
      manualTraceWidthMm,
      fab.copperOz,
      parsedDt,
      true
    );

    const commitSize = () => {
      const nw = Math.max(PCB_MIN_WIDTH_MM, Math.min(260, Number.parseFloat(draftW) || doc.widthMm));
      const nh = Math.max(PCB_MIN_HEIGHT_MM, Math.min(200, Number.parseFloat(draftH) || doc.heightMm));
      onResizeBoard(nw, nh);
    };

    return (
      <div className="vc-pcb-fab-wrap" data-testid="pcb-fab-panel">
        {/* Compact Stackup Summary Strip */}
        <div className="vc-pcb-fab-summary eng-ltr" data-testid="pcb-fab-summary">
          {matMeta.shortLabel} · εr {matMeta.er} · {doc.thicknessMm} mm · {fab.copperOz} oz (
          {Math.round(fab.copperOz * 35)} µm) · {finishMeta.shortLabel}
        </div>

        {/* 1. Board Dimensions */}
        <div className="vc-pcb-fab-section">
          <div className="vc-pcb-fab-sec-title">
            <Ruler size={12} />
            <span>{lang === 'fa' ? 'ابعاد برد (mm)' : 'Board Size (mm)'}</span>
          </div>
          <div className="vc-pcb-fab-size-row">
            <label>
              <span className="eng-ltr">W</span>
              <input
                type="number"
                min={PCB_MIN_WIDTH_MM}
                max={260}
                step={5}
                value={draftW}
                onChange={(e) => setDraftW(e.target.value)}
                onBlur={commitSize}
                onKeyDown={(e) => e.key === 'Enter' && commitSize()}
                data-testid="pcb-size-width-input"
              />
            </label>
            <span className="eng-ltr" style={{ opacity: 0.55 }}>×</span>
            <label>
              <span className="eng-ltr">H</span>
              <input
                type="number"
                min={PCB_MIN_HEIGHT_MM}
                max={200}
                step={5}
                value={draftH}
                onChange={(e) => setDraftH(e.target.value)}
                onBlur={commitSize}
                onKeyDown={(e) => e.key === 'Enter' && commitSize()}
                data-testid="pcb-size-height-input"
              />
            </label>
            <button
              type="button"
              className="vc-btn vc-btn-surface vc-pcb-mini-apply"
              onClick={commitSize}
              data-testid="pcb-size-apply-btn"
            >
              {lang === 'fa' ? 'اعمال' : 'Set'}
            </button>
          </div>

          {/* Rounded Board Corners & 4x M3 Mounting Holes */}
          <div className="vc-pcb-fab-row-label" style={{ marginTop: 8 }}>
            <span>
              {lang === 'fa' ? 'شعاع گوشه‌های گرد برد:' : 'Board Corner Radius:'}{' '}
              <span className="eng-ltr-inline">{getPcbCornerRadiusMm(doc).toFixed(1)} mm</span>
            </span>
          </div>
          <div className="vc-pcb-fab-chip-row" role="radiogroup" aria-label="Corner Radius">
            {([0, 1.5, 3, 5] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={`vc-pcb-fab-chip ${r === 0 && lang === 'fa' ? '' : 'eng-ltr'} ${Math.abs(getPcbCornerRadiusMm(doc) - r) < 0.25 ? 'active' : ''}`}
                onClick={() => onUpdateFabSpec({ cornerRadiusMm: r })}
                data-testid={`pcb-corner-radius-${r}`}
              >
                {r === 0 ? (
                  lang === 'fa' ? (
                    <>
                      <span>تیز</span>{' '}
                      <span className="eng-ltr-inline">0</span>
                    </>
                  ) : (
                    '0 mm'
                  )
                ) : (
                  `R${r}mm`
                )}
              </button>
            ))}
          </div>

          <div className="vc-pcb-fab-row-label" style={{ marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span>
              {lang === 'fa' ? '۴ سوراخ نصب M3 گوشه‌های برد' : '4× Corner M3 Mounting Holes'}
            </span>
            <button
              type="button"
              className={`vc-pcb-fab-chip ${(doc.mountingHolesEnabled ?? doc.mountingHolesMm.length > 0) ? 'active' : ''}`}
              onClick={() =>
                onUpdateFabSpec({
                  mountingHolesEnabled: !(doc.mountingHolesEnabled ?? doc.mountingHolesMm.length > 0),
                })
              }
              data-testid="pcb-mounting-holes-toggle"
            >
              {(doc.mountingHolesEnabled ?? doc.mountingHolesMm.length > 0)
                ? lang === 'fa'
                  ? 'فعال (M3)'
                  : 'ON (M3)'
                : lang === 'fa'
                  ? 'غیرفعال'
                  : 'OFF'}
            </button>
          </div>
        </div>

        {/* 2. Substrate Material & Thickness */}
        <div className="vc-pcb-fab-section">
          <div className="vc-pcb-fab-sec-title">
            <Layers size={12} />
            <span>{lang === 'fa' ? 'جنس برد و ضخامت' : 'Substrate & Thickness'}</span>
          </div>
          <select
            className="vc-pcb-fab-select"
            dir={lang === 'fa' ? 'rtl' : 'ltr'}
            value={fab.material}
            onChange={(e) => onUpdateFabSpec({ fabSpec: { material: e.target.value as PcbMaterialId } })}
            data-testid="pcb-material-select"
          >
            {MATERIAL_IDS.map((mid) => {
              const m = PCB_MATERIAL_SPECS[mid];
              return (
                <option key={mid} value={mid}>
                  {lang === 'fa' ? m.labelFa : m.labelEn}
                </option>
              );
            })}
          </select>
          <div className="vc-pcb-fab-note">
            <span>{lang === 'fa' ? matMeta.noteFa : matMeta.noteEn}</span>
            <span className="eng-ltr" style={{ opacity: 0.85 }}>
              Tg {matMeta.tgC}°C · {matMeta.thermalWmK} W/m·K
            </span>
          </div>

          <div className="vc-pcb-fab-chip-row" role="radiogroup" aria-label="Board Thickness">
            {PCB_THICKNESS_OPTIONS_MM.map((th) => (
              <button
                key={th}
                type="button"
                className={`vc-pcb-fab-chip eng-ltr ${Math.abs(doc.thicknessMm - th) < 0.05 ? 'active' : ''}`}
                onClick={() => onUpdateFabSpec({ thicknessMm: th })}
                data-testid={`pcb-thickness-${th}`}
              >
                {th.toFixed(1)}mm
              </button>
            ))}
          </div>
        </div>

        {/* 3. Copper Weight (oz), Surface Finish & Silkscreen */}
        <div className="vc-pcb-fab-section">
          <div className="vc-pcb-fab-sec-title">
            <Sliders size={12} />
            <span>{lang === 'fa' ? 'وزن مس، پوشش سطحی و سیلک' : 'Copper, Finish & Silkscreen'}</span>
          </div>

          <div className="vc-pcb-fab-row-label">
            <span>{lang === 'fa' ? 'وزن مس (لایه‌های ۲گانه):' : 'Copper Weight (2-Layer):'}</span>
          </div>
          <div className="vc-pcb-fab-chip-row">
            {PCB_COPPER_WEIGHT_OPTIONS_OZ.map((oz: PcbCopperWeightOz) => (
              <button
                key={oz}
                type="button"
                className={`vc-pcb-fab-chip eng-ltr ${fab.copperOz === oz ? 'active' : ''}`}
                onClick={() => onUpdateFabSpec({ fabSpec: { copperOz: oz } })}
                data-testid={`pcb-copper-${oz}`}
              >
                {oz} oz ({Math.round(oz * 35)}µm)
              </button>
            ))}
          </div>

          <div className="vc-pcb-fab-row-label" style={{ marginTop: 6 }}>
            <span>{lang === 'fa' ? 'پوشش سطحی پدها:' : 'Pad Surface Finish:'}</span>
          </div>
          <select
            className="vc-pcb-fab-select"
            dir={lang === 'fa' ? 'rtl' : 'ltr'}
            value={fab.surfaceFinish}
            onChange={(e) =>
              onUpdateFabSpec({ fabSpec: { surfaceFinish: e.target.value as PcbSurfaceFinish } })
            }
            data-testid="pcb-finish-select"
          >
            {FINISH_IDS.map((fid) => {
              const f = PCB_FINISH_SPECS[fid];
              return (
                <option key={fid} value={fid}>
                  {lang === 'fa' ? f.labelFa : f.labelEn}
                </option>
              );
            })}
          </select>

          <div className="vc-pcb-fab-row-label" style={{ marginTop: 6 }}>
            <span>{lang === 'fa' ? 'رنگ چاپ سیلک‌اسکرین:' : 'Silkscreen Color:'}</span>
          </div>
          <div className="vc-pcb-fab-chip-row">
            {SILK_COLORS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                className={`vc-pcb-fab-chip ${fab.silkscreenColor === sc.id ? 'active' : ''}`}
                onClick={() => onUpdateFabSpec({ fabSpec: { silkscreenColor: sc.id } })}
                data-testid={`pcb-silk-${sc.id}`}
              >
                <span
                  className="vc-pcb-silk-swatch"
                  style={{ background: PCB_SILKSCREEN_HEX[sc.id] }}
                />
                <span>{lang === 'fa' ? sc.fa : sc.en}</span>
              </button>
            ))}
          </div>

          <div className="vc-pcb-fab-row-label" style={{ marginTop: 6 }}>
            <span>{lang === 'fa' ? 'استاندارد DRC کارخانه:' : 'Fab DRC Capability:'}</span>
          </div>
          <select
            className="vc-pcb-fab-select"
            dir={lang === 'fa' ? 'rtl' : 'ltr'}
            value={fab.fabPreset}
            onChange={(e) =>
              onUpdateFabSpec({ fabSpec: { fabPreset: e.target.value as PcbFabPresetId } })
            }
            data-testid="pcb-fab-preset-select"
          >
            {FAB_PRESET_IDS.map((pid) => {
              const p = PCB_FAB_PRESETS[pid];
              return (
                <option key={pid} value={pid}>
                  {lang === 'fa' ? p.labelFa : p.labelEn}
                </option>
              );
            })}
          </select>
        </div>

        {/* 4. IPC-2221 Live Trace Width Calculator */}
        <div className="vc-pcb-fab-section vc-pcb-ipc-card" data-testid="pcb-ipc2221-card">
          <div className="vc-pcb-fab-sec-title">
            <Calculator size={12} style={{ color: '#34d399' }} />
            <span>{lang === 'fa' ? 'ماشین‌حساب پهنای مس IPC-2221' : 'IPC-2221 Trace Calculator'}</span>
          </div>
          <div className="vc-pcb-fab-size-row">
            <label>
              <span className="eng-ltr">I (A)</span>
              <input
                type="number"
                min={0.05}
                max={20}
                step={0.1}
                value={ipcCurrentA}
                onChange={(e) => setIpcCurrentA(e.target.value)}
                data-testid="pcb-ipc-current-input"
              />
            </label>
            <label>
              <span className="eng-ltr">ΔT (°C)</span>
              <input
                type="number"
                min={2}
                max={60}
                step={5}
                value={ipcDeltaT}
                onChange={(e) => setIpcDeltaT(e.target.value)}
                data-testid="pcb-ipc-dt-input"
              />
            </label>
          </div>

          <div className="vc-pcb-ipc-result">
            <span>{lang === 'fa' ? 'حداقل پهنای مجاز:' : 'Required min width:'}</span>
            <strong className="eng-ltr" data-testid="pcb-ipc-result-val">
              {recWidthMm.toFixed(2)} mm ({recWidthMil.toFixed(1)} mil)
            </strong>
          </div>
          <div className="vc-pcb-ipc-sub">
            <span>
              {lang === 'fa' ? (
                <>
                  ظرفیت پهنای فعلی (<span className="eng-ltr-inline">{manualTraceWidthMm.toFixed(2)} mm</span>):
                </>
              ) : (
                <>
                  Current route (<span className="eng-ltr-inline">{manualTraceWidthMm.toFixed(2)} mm</span>) rating:
                </>
              )}
            </span>
            <strong className="eng-ltr">{activeRouteCapacityA.toFixed(2)} A</strong>
          </div>

          <div className="vc-pcb-ipc-actions">
            <button
              type="button"
              className="vc-btn vc-btn-surface vc-pcb-mini-apply"
              onClick={() => onChangeManualTraceWidth(safeRecMm)}
              data-testid="pcb-ipc-apply-tool-btn"
            >
              {lang === 'fa' ? (
                <>
                  تنظیم قلم رسم (<span className="eng-ltr-inline">{safeRecMm.toFixed(2)} mm</span>)
                </>
              ) : (
                <>
                  Set Route (<span className="eng-ltr-inline">{safeRecMm.toFixed(2)} mm</span>)
                </>
              )}
            </button>
            {highlightedNetId && (
              <button
                type="button"
                className="vc-btn vc-btn-primary vc-pcb-mini-apply"
                onClick={() => onApplyWidthToNet(highlightedNetId, safeRecMm, parsedAmps)}
                data-testid="pcb-ipc-apply-net-btn"
              >
                {lang === 'fa' ? (
                  <>
                    اعمال به نت <span className="eng-ltr-inline">{highlightedNetId}</span>
                  </>
                ) : (
                  <>
                    Apply to <span className="eng-ltr-inline">{highlightedNetId}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Honest Beta v1.1 Manufacturing Output Roadmap Notice */}
        <div
          className="vc-pcb-fab-section"
          style={{
            marginTop: 10,
            padding: '8px 10px',
            borderRadius: 6,
            border: '1px dashed rgba(148, 163, 184, 0.32)',
            background: 'rgba(15, 23, 42, 0.28)',
            fontSize: 11,
            color: 'var(--text-secondary)',
          }}
          data-testid="pcb-fab-gerber-notice"
        >
          <strong style={{ display: 'block', color: 'var(--text-primary)', marginBottom: 2 }}>
            {lang === 'fa'
              ? 'خروجی Gerber / فایل دریل / BOM — به‌زودی در نسخه Beta v1.1'
              : 'Gerber / BOM Export — Coming in Beta v1.1'}
          </strong>
          <span>
            {lang === 'fa'
              ? 'تنظیمات ابعاد برد، جنس زیرلایه، ضخامت مس و IPC-2221 هم‌اکنون زنده در نمای ۲بعدی، DRC و خروجی ۳بعدی اعمال می‌شوند.'
              : 'Board dimensions, substrate, copper weight, and IPC-2221 rules apply live to 2D layout, DRC, and 3D output today.'}
          </span>
        </div>
      </div>
    );
  }
);
