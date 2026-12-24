import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, PenLine, Type, Upload } from 'lucide-react';

export type SignatureKind = 'typed' | 'drawn' | 'uploaded';

export interface SignatureValue {
  kind: SignatureKind;
  dataUrl: string; // transparent PNG
}

interface Props {
  defaultName?: string;
  onChange: (value: SignatureValue | null) => void;
}

const W = 600;
const H = 200;
const TYPED_FONTS = [
  { id: 'script', label: 'Script', css: '"Brush Script MT","Segoe Script","Lucida Handwriting",cursive' },
  { id: 'hand', label: 'Handwritten', css: '"Segoe Print","Comic Sans MS","Bradley Hand",cursive' },
  { id: 'serif', label: 'Classic', css: 'italic "Georgia","Times New Roman",serif' },
];

const blank = (): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  return c;
};

const isBlank = (canvas: HTMLCanvasElement): boolean => {
  const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return false;
  return true;
};

const SignaturePad: React.FC<Props> = ({ defaultName = '', onChange }) => {
  const [mode, setMode] = useState<SignatureKind>('typed');
  const [typed, setTyped] = useState(defaultName);
  const [fontId, setFontId] = useState('script');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const drawRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const uploadedUrl = useRef<string | null>(null);

  const emitCanvas = useCallback((canvas: HTMLCanvasElement, kind: SignatureKind) => {
    if (isBlank(canvas)) onChange(null);
    else onChange({ kind, dataUrl: canvas.toDataURL('image/png') });
  }, [onChange]);

  // typed → render text to a transparent canvas
  useEffect(() => {
    if (mode !== 'typed') return;
    const text = typed.trim();
    if (!text) { onChange(null); return; }
    const c = blank();
    const ctx = c.getContext('2d')!;
    const font = TYPED_FONTS.find((f) => f.id === fontId)!.css;
    let size = 96;
    do { ctx.font = `${size}px ${font}`; size -= 4; } while (ctx.measureText(text).width > W - 40 && size > 24);
    ctx.fillStyle = '#0b1f4d';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 20, H / 2);
    emitCanvas(c, 'typed');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, typed, fontId]);

  useEffect(() => {
    if (mode === 'drawn') {
      const c = drawRef.current;
      if (c) { c.width = W; c.height = H; }
      onChange(null);
    }
    if (mode === 'uploaded') onChange(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true; last.current = pos(e);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    const ctx = e.currentTarget.getContext('2d')!;
    const p = pos(e);
    ctx.strokeStyle = '#0b1f4d'; ctx.lineWidth = 3.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p;
  };
  const up = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    drawing.current = false; last.current = null;
    emitCanvas(e.currentTarget, 'drawn');
  };
  const clear = () => {
    const c = drawRef.current;
    if (c) c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    onChange(null);
  };

  const onFile = (file: File | undefined) => {
    setUploadError(null);
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { setUploadError('Use a PNG, JPG or WebP image.'); return; }
    if (file.size > 3 * 1024 * 1024) { setUploadError('Image is larger than 3 MB.'); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = blank();
      const ctx = c.getContext('2d')!;
      const s = Math.min((W - 20) / img.width, (H - 20) / img.height);
      ctx.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
      URL.revokeObjectURL(url);
      uploadedUrl.current = c.toDataURL('image/png');
      emitCanvas(c, 'uploaded');
    };
    img.onerror = () => { URL.revokeObjectURL(url); setUploadError('That image could not be read.'); };
    img.src = url;
  };

  const tabs: { id: SignatureKind; label: string; icon: React.ReactNode }[] = [
    { id: 'typed', label: 'Type', icon: <Type size={14} /> },
    { id: 'drawn', label: 'Draw', icon: <PenLine size={14} /> },
    { id: 'uploaded', label: 'Upload', icon: <Upload size={14} /> },
  ];

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {tabs.map((t) => (
          <button key={t.id} type="button" onClick={() => setMode(t.id)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide transition ${mode === t.id ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {mode === 'typed' && (
        <div className="space-y-3">
          <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} placeholder="Type your full name"
            className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-teal-500 outline-none font-bold" />
          <div className="flex gap-2 flex-wrap">
            {TYPED_FONTS.map((f) => (
              <button key={f.id} type="button" onClick={() => setFontId(f.id)}
                className={`px-3 py-2 rounded-xl border text-lg ${fontId === f.id ? 'border-teal-600 bg-teal-50' : 'border-slate-200'}`} style={{ font: `22px ${f.css}` }}>
                {typed.trim() || 'Your name'}
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === 'drawn' && (
        <div>
          <canvas ref={drawRef} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            className="w-full h-auto rounded-xl border-2 border-dashed border-slate-300 bg-white touch-none cursor-crosshair" />
          <button type="button" onClick={clear} className="mt-2 flex items-center gap-1.5 text-xs font-black text-slate-500 hover:text-rose-600"><Eraser size={14} /> Clear</button>
        </div>
      )}

      {mode === 'uploaded' && (
        <div className="space-y-2">
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => onFile(e.target.files?.[0])}
            className="block w-full text-sm file:mr-3 file:px-4 file:py-2 file:rounded-xl file:border-0 file:bg-teal-700 file:text-white file:font-bold" />
          {uploadError && <p className="text-xs font-bold text-rose-600">{uploadError}</p>}
          {uploadedUrl.current && !uploadError && <img src={uploadedUrl.current} alt="Uploaded signature preview" className="h-20 border rounded-xl bg-white p-1" />}
          <p className="text-xs text-slate-500">Photograph or scan your signature on white paper. The image is kept as-is (white background included).</p>
        </div>
      )}
    </div>
  );
};

export default SignaturePad;
