import { useEffect, useRef, useState } from 'react';
import { CameraIcon, CloseIcon } from './Icons';

interface QrScannerModalProps {
  title: string;
  onDetected: (value: string) => void;
  onClose: () => void;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>>;
}

interface BarcodeDetectorConstructor {
  new (options: { formats: string[] }): BarcodeDetectorLike;
}

export function QrScannerModal({ title, onDetected, onClose }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [manualText, setManualText] = useState('');

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let timer: number | null = null;

    async function start() {
      const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor })
        .BarcodeDetector;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Camera API is unavailable on this device. Paste the session code below.');
        return;
      }

      if (!ctor) {
        setError(
          'This browser does not support built-in QR detection. Paste the scanned text below instead.'
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);

        const detector = new ctor({ formats: ['qr_code'] });
        const scan = async () => {
          if (!active || !videoRef.current) return;
          if (videoRef.current.readyState >= 2) {
            try {
              const results = await detector.detect(videoRef.current);
              if (results.length > 0 && results[0].rawValue) {
                onDetected(results[0].rawValue);
                return;
              }
            } catch {
              // ignore transient decode errors
            }
          }
          timer = window.setTimeout(scan, 220);
        };
        scan();
      } catch (err) {
        setError(
          `Camera access failed (${err instanceof Error ? err.message : 'permission denied'}). Paste the session code below.`
        );
      }
    }

    start();

    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDetected]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--md-sys-color-scrim)] p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-[92vw] flex-col gap-4 overflow-y-auto rounded-[24px] bg-[var(--md-sys-color-surface-container-low)] p-5 shadow-xl sm:max-w-md md-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-base font-semibold text-[var(--md-sys-color-on-surface)]">
            <CameraIcon className="h-5 w-5 text-[var(--md-sys-color-primary)]" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--md-sys-color-on-surface-variant)] transition-colors hover:bg-[var(--md-sys-color-surface-container-high)]"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        {cameraActive && (
          <div className="relative overflow-hidden rounded-[20px] bg-black">
            <video ref={videoRef} playsInline muted className="block h-56 w-full object-cover" />
            <div className="pointer-events-none absolute inset-6 rounded-[16px] border-2 border-[var(--md-sys-color-primary)]/80" />
            <div className="bg-[var(--md-sys-color-surface-container-highest)] px-3 py-1.5 text-center text-xs text-[var(--md-sys-color-on-surface)]">
              Point camera at the peer&apos;s QR code
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-[16px] bg-[var(--md-sys-color-surface-container-high)] p-3 text-xs leading-relaxed text-[var(--md-sys-color-warning)]">
            {error}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <label className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
            Manual paste fallback
          </label>
          <textarea
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            rows={3}
            placeholder="Paste scanned session code here..."
            className="w-full resize-none rounded-[16px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-3 font-mono-data text-xs text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:border-[var(--md-sys-color-primary)] focus:outline-none md-scroll"
          />
          <div className="mt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-[28px] px-4 text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!manualText.trim()}
              onClick={() => onDetected(manualText.trim())}
              className="min-h-[40px] rounded-[28px] bg-[var(--md-sys-color-primary)] px-5 text-xs font-medium text-[var(--md-sys-color-on-primary)] disabled:opacity-45"
            >
              Use Code
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
