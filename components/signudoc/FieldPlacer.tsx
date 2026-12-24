import React, { useRef, useState } from 'react';
import { CalendarDays, PenLine, Trash2, Type, UserRound } from 'lucide-react';
import PdfViewer, { type PdfSource } from './PdfViewer';
import { newId, type DraftField, type DraftSigner, type FieldType } from '../../services/signudoc';

export const SIGNER_COLORS = [
  { box: 'border-teal-600 bg-teal-500/20 text-teal-800', dot: 'bg-teal-600' },
  { box: 'border-indigo-600 bg-indigo-500/20 text-indigo-800', dot: 'bg-indigo-600' },
  { box: 'border-amber-600 bg-amber-500/25 text-amber-800', dot: 'bg-amber-600' },
  { box: 'border-rose-600 bg-rose-500/20 text-rose-800', dot: 'bg-rose-600' },
  { box: 'border-sky-600 bg-sky-500/20 text-sky-800', dot: 'bg-sky-600' },
  { box: 'border-fuchsia-600 bg-fuchsia-500/20 text-fuchsia-800', dot: 'bg-fuchsia-600' },
];

const DEFAULT_SIZE: Record<FieldType, { w: number; h: number }> = {
  signature: { w: 0.28, h: 0.06 },
  date: { w: 0.18, h: 0.035 },
  name: { w: 0.25, h: 0.035 },
  text: { w: 0.3, h: 0.035 },
};

const TOOLS: { type: FieldType; label: string; icon: React.ReactNode }[] = [
  { type: 'signature', label: 'Signature', icon: <PenLine size={14} /> },
  { type: 'date', label: 'Date', icon: <CalendarDays size={14} /> },
  { type: 'name', label: 'Name', icon: <UserRound size={14} /> },
  { type: 'text', label: 'Text', icon: <Type size={14} /> },
];

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

interface Props {
  source: PdfSource | null;
  signers: DraftSigner[]; // only kind === 'signer'
  fields: DraftField[];
  onChange: (fields: DraftField[]) => void;
}

type Drag = { id: string; mode: 'move' | 'resize'; sx: number; sy: number; orig: DraftField; rect: DOMRect };

const FieldPlacer: React.FC<Props> = ({ source, signers, fields, onChange }) => {
  const [signerId, setSignerId] = useState<string>(signers[0]?.id ?? '');
  const [tool, setTool] = useState<FieldType>('signature');
  const drag = useRef<Drag | null>(null);
  const activeSigner = signers.find((s) => s.id === signerId) ?? signers[0];
  const colorOf = (id: string) => SIGNER_COLORS[Math.max(0, signers.findIndex((s) => s.id === id)) % SIGNER_COLORS.length];

  const place = (page: number, e: React.MouseEvent<HTMLDivElement>) => {
    if (!activeSigner || e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const size = DEFAULT_SIZE[tool];
    const cx = (e.clientX - rect.left) / rect.width;
    const cy = (e.clientY - rect.top) / rect.height;
    const field: DraftField = {
      id: newId(), signer_id: activeSigner.id, field_type: tool, page,
      x: clamp(cx - size.w / 2, 0, 1 - size.w), y: clamp(cy - size.h / 2, 0, 1 - size.h),
      width: size.w, height: size.h, required: true, label: null,
    };
    onChange([...fields, field]);
  };

  const startDrag = (e: React.PointerEvent<HTMLElement>, f: DraftField, mode: Drag['mode']) => {
    e.stopPropagation();
    const overlay = (e.currentTarget.closest('[data-overlay]') as HTMLElement | null);
    if (!overlay) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id: f.id, mode, sx: e.clientX, sy: e.clientY, orig: f, rect: overlay.getBoundingClientRect() };
  };
  const moveDrag = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.sx) / d.rect.width;
    const dy = (e.clientY - d.sy) / d.rect.height;
    onChange(fields.map((f) => {
      if (f.id !== d.id) return f;
      if (d.mode === 'move') return { ...f, x: clamp(d.orig.x + dx, 0, 1 - f.width), y: clamp(d.orig.y + dy, 0, 1 - f.height) };
      return { ...f, width: clamp(d.orig.width + dx, 0.05, 1 - f.x), height: clamp(d.orig.height + dy, 0.02, 1 - f.y) };
    }));
  };
  const endDrag = () => { drag.current = null; };

  if (!signers.length) {
    return <div className="p-8 text-center text-slate-500 font-bold bg-slate-50 rounded-2xl">Add at least one signer in the previous step before placing fields.</div>;
  }

  const countFor = (id: string) => fields.filter((f) => f.signer_id === id && f.field_type === 'signature').length;

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border border-slate-200 rounded-2xl p-3 flex flex-wrap items-center gap-3 shadow-sm">
        <div className="flex flex-wrap gap-2">
          {signers.map((s, i) => (
            <button key={s.id} type="button" onClick={() => setSignerId(s.id)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-black ${activeSigner?.id === s.id ? 'border-slate-800 bg-slate-900 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
              <span className={`w-2.5 h-2.5 rounded-full ${SIGNER_COLORS[i % SIGNER_COLORS.length].dot}`} />
              {s.name || s.email || `Signer ${i + 1}`}
              <span className={`px-1.5 rounded ${countFor(s.id) ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{countFor(s.id)}</span>
            </button>
          ))}
        </div>
        <div className="h-6 w-px bg-slate-200" />
        <div className="flex gap-2">
          {TOOLS.map((t) => (
            <button key={t.type} type="button" onClick={() => setTool(t.type)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black ${tool === t.type ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
              {t.icon}{t.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500 font-bold w-full md:w-auto">Click a page to place a <b>{tool}</b> field for <b>{activeSigner?.name || 'the selected signer'}</b>. Drag to move, pull the corner to resize.</p>
      </div>

      <PdfViewer
        source={source}
        renderOverlay={(page) => (
          <div data-overlay className="absolute inset-0 cursor-crosshair" onClick={(e) => place(page, e)}>
            {fields.filter((f) => f.page === page).map((f) => {
              const c = colorOf(f.signer_id);
              return (
                <div key={f.id}
                  className={`absolute border-2 rounded-md flex items-center justify-center text-[10px] font-black uppercase tracking-wide cursor-move touch-none ${c.box}`}
                  style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.width * 100}%`, height: `${f.height * 100}%` }}
                  onPointerDown={(e) => startDrag(e, f, 'move')} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
                  <span className="pointer-events-none truncate px-1">{f.field_type}</span>
                  <button type="button" aria-label="Remove field" onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); onChange(fields.filter((x) => x.id !== f.id)); }}
                    className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-white border border-slate-300 text-rose-600 flex items-center justify-center shadow"><Trash2 size={11} /></button>
                  <span className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-slate-800 cursor-nwse-resize touch-none"
                    onPointerDown={(e) => startDrag(e, f, 'resize')} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} />
                </div>
              );
            })}
          </div>
        )}
      />
    </div>
  );
};

export default FieldPlacer;
