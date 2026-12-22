import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff, Upload, X } from 'lucide-react';
import { extractRoomCodeFromInput } from '../../utils/examLogic';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (roomCode: string) => void;
}

export function QrScannerModal({ open, onClose, onDetected }: QrScannerModalProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const regionId = 'bitxanh-qr-reader';
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [manualFallback, setManualFallback] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setCameraError(null);

    const start = async () => {
      try {
        const instance = new Html5Qrcode(regionId);
        scannerRef.current = instance;
        await instance.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            if (!active) return;
            const code = extractRoomCodeFromInput(decodedText);
            if (code) {
              active = false;
              instance.stop().catch(() => {});
              onDetected(code);
            }
          },
          () => {
            // Ignore per-frame decode misses
          },
        );
        if (active) setScanning(true);
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('notallowed')) {
          setCameraError(
            'Bạn đã từ chối quyền truy cập camera. Vui lòng cấp quyền camera trong trình duyệt, tải ảnh mã QR hoặc nhập mã phòng thủ công.',
          );
        } else {
          setCameraError(
            'Không tìm thấy camera khả dụng trên thiết bị này. Bạn có thể chọn ảnh mã QR từ máy hoặc nhập mã phòng thủ công.',
          );
        }
        setScanning(false);
      }
    };

    const timer = window.setTimeout(start, 80);

    return () => {
      active = false;
      window.clearTimeout(timer);
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        instance
          .stop()
          .catch(() => {})
          .finally(() => {
            try {
              instance.clear();
            } catch {
              // ignore
            }
          });
      }
      setScanning(false);
    };
  }, [open, onDetected]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    try {
      const tempScanner = scannerRef.current || new Html5Qrcode(regionId);
      const decoded = await tempScanner.scanFile(file, true);
      const code = extractRoomCodeFromInput(decoded);
      if (code) {
        onDetected(code);
      } else {
        setCameraError('Mã QR trong ảnh không chứa mã phòng thi hợp lệ.');
      }
    } catch {
      setCameraError('Không đọc được mã QR từ ảnh đã chọn. Vui lòng thử ảnh rõ nét hơn.');
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-navy-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quét mã QR phòng thi"
    >
      <div className="bg-white rounded-2xl border border-border-hairline max-w-md w-full p-5 sm:p-6 animate-pop-in">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-brand-600" />
            <h2 className="text-lg font-bold text-navy-900">Quét mã QR phòng thi</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ quét QR"
            className="p-1.5 rounded-lg text-navy-600 hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl overflow-hidden border border-border-hairline bg-navy-900/5 min-h-[240px] flex flex-col items-center justify-center relative">
          <div id={regionId} className="w-full" />
          {!scanning && !cameraError && (
            <p className="text-sm text-navy-600 p-6 text-center">Đang khởi động camera thiết bị...</p>
          )}
          {cameraError && (
            <div className="p-5 text-center space-y-2 bg-white w-full">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                <CameraOff className="w-5 h-5" />
              </div>
              <p className="text-sm text-navy-900 font-medium leading-relaxed">{cameraError}</p>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-3">
          <label className="btn-tactile-outline w-full py-2.5 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4" />
            Tải ảnh mã QR từ thiết bị
            <input type="file" accept="image/*" className="sr-only" onChange={handleFileUpload} />
          </label>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const code = extractRoomCodeFromInput(manualFallback);
              if (code) onDetected(code);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={manualFallback}
              onChange={(e) => setManualFallback(e.target.value.toUpperCase())}
              placeholder="Hoặc nhập mã (VD: TIN12HK1)"
              className="flex-1 min-w-0 px-3 py-2 text-sm font-mono uppercase rounded-lg border border-border-hairline focus:border-brand-500 focus:outline-none"
            />
            <button
              type="submit"
              className="btn-tactile-primary px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Vào
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
