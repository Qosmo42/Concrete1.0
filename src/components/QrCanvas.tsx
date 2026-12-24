import { useEffect, useMemo, useRef } from 'react';
import { encodeQrCode } from '../lib/qrcode';
import { DownloadIcon } from './Icons';

interface QrCanvasProps {
  value: string;
  label?: string;
  maxPx?: number;
  downloadName?: string;
}

const QUIET_ZONE = 4;

export function QrCanvas({ value, label, maxPx = 280, downloadName }: QrCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const encoded = useMemo(() => {
    if (!value.trim()) return { ok: false as const, error: 'Empty payload.' };
    try {
      const matrix = encodeQrCode(value);
      return { ok: true as const, matrix };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Data exceeds QR capacity.',
      };
    }
  }, [value]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !encoded.ok) return;
    const { size, modules } = encoded.matrix;
    const total = size + QUIET_ZONE * 2;
    const scale = Math.max(2, Math.floor(maxPx / total));
    const px = total * scale;

    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = '#111111';

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (modules[r * size + c]) {
          ctx.fillRect((c + QUIET_ZONE) * scale, (r + QUIET_ZONE) * scale, scale, scale);
        }
      }
    }
  }, [encoded, maxPx]);

  if (!encoded.ok) {
    return (
      <div className="rounded-[16px] bg-[var(--md-sys-color-surface-container-high)] p-3 text-xs text-[var(--md-sys-color-on-surface-variant)]">
        QR unavailable: {encoded.error} Use the Copy button instead.
      </div>
    );
  }

  function handleDownload() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = downloadName || 'phosphor-lan-qr.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  return (
    <div className="flex max-w-full flex-col items-center gap-2">
      <div className="max-w-full overflow-hidden rounded-[20px] bg-white p-2.5 shadow-sm">
        <canvas
          ref={canvasRef}
          aria-label={label || 'QR Code'}
          className="block h-auto max-w-full"
          style={{ width: Math.min(maxPx, 280), maxWidth: '100%', imageRendering: 'pixelated' }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[var(--md-sys-color-on-surface-variant)]">
        <span className="font-mono-data tabular-nums">
          QR v{encoded.matrix.version} · {value.length} chars
        </span>
        {downloadName && (
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1 font-medium text-[var(--md-sys-color-primary)] hover:underline"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            Save PNG
          </button>
        )}
      </div>
    </div>
  );
}
