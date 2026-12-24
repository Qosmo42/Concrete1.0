import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
// Bundled worker (no CDN). `?url` makes Vite emit the file and return its URL.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export type PdfSource = { url: string } | { data: ArrayBuffer };

interface PdfViewerProps {
  source: PdfSource | null;
  /** Rendered on top of each page; absolutely positioned in percentages of the page box. */
  renderOverlay?: (page: number) => React.ReactNode;
  onLoaded?: (pageCount: number) => void;
  onError?: (message: string) => void;
  maxWidth?: number;
}

/** Renders every page of a PDF to a canvas. Pages keep their aspect ratio and scale with the container. */
const PdfViewer: React.FC<PdfViewerProps> = ({ source, renderOverlay, onLoaded, onError, maxWidth = 820 }) => {
  const [pages, setPages] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvases = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const docRef = useRef<any>(null);
  const sourceKey = source ? ('url' in source ? source.url : `data:${source.data.byteLength}`) : '';

  useEffect(() => {
    let cancelled = false;
    if (!source) { setPages(0); return; }
    setLoading(true); setError(null);
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        const params = 'url' in source ? { url: source.url } : { data: new Uint8Array(source.data.slice(0)) };
        const doc = await pdfjs.getDocument(params).promise;
        if (cancelled) { void doc.destroy(); return; }
        docRef.current = doc;
        setPages(doc.numPages);
        onLoaded?.(doc.numPages);
      } catch (e) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : 'Could not open the PDF.';
        setError(msg); onError?.(msg);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey]);

  useEffect(() => {
    const doc = docRef.current;
    if (!doc || !pages) return;
    let cancelled = false;
    (async () => {
      for (let n = 1; n <= pages; n++) {
        if (cancelled) return;
        const canvas = canvases.current.get(n);
        if (!canvas) continue;
        const page = await doc.getPage(n);
        const viewport = page.getViewport({ scale: 1.6 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext('2d')!, viewport, canvas }).promise;
      }
    })().catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Rendering failed.'); });
    return () => { cancelled = true; };
  }, [pages, sourceKey]);

  useEffect(() => () => { void docRef.current?.destroy?.(); }, []);

  if (!source) return null;
  if (error) return <div className="p-6 text-sm font-bold text-rose-700 bg-rose-50 rounded-2xl">Could not display the PDF: {error}</div>;
  return (
    <div className="flex flex-col items-center gap-4">
      {loading && <div className="flex items-center gap-2 text-slate-500 text-sm font-bold py-10"><Loader2 className="animate-spin" size={18} /> Loading document…</div>}
      {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
        <div key={n} className="relative bg-white shadow-lg ring-1 ring-slate-200 w-full select-none" style={{ maxWidth }} data-page={n}>
          <canvas ref={(el) => { if (el) canvases.current.set(n, el); }} className="w-full h-auto block" />
          <div className="absolute inset-0">{renderOverlay?.(n)}</div>
          <div className="absolute -bottom-0 right-2 text-[10px] font-bold text-slate-400 bg-white/80 px-1">Page {n}/{pages}</div>
        </div>
      ))}
    </div>
  );
};

export default PdfViewer;
