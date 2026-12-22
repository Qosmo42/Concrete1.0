import React, { useRef } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, Download, X } from 'lucide-react';
import { ExamRoom } from '../../types';
import { useToast } from '../common/Toast';

interface QrRoomModalProps {
  room: ExamRoom | null;
  onClose: () => void;
}

export function QrRoomModal({ room, onClose }: QrRoomModalProps) {
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const { showToast } = useToast();

  if (!room) return null;

  const joinUrl = `${window.location.origin}/?room=${encodeURIComponent(room.code)}`;

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(room.code).catch(() => {});
    showToast(`Đã sao chép mã phòng ${room.code}`, 'success');
  };

  const handleCopyUrl = async () => {
    await navigator.clipboard.writeText(joinUrl).catch(() => {});
    showToast('Đã sao chép đường dẫn tham gia phòng thi.', 'success');
  };

  const handleDownloadQr = () => {
    const canvas = canvasWrapperRef.current?.querySelector('canvas');
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `QR_PhongThi_${room.code}.png`;
    a.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-navy-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Mã QR phòng thi"
    >
      <div className="bg-white rounded-2xl border border-border-hairline max-w-md w-full p-6 text-center animate-pop-in">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-navy-900">Mã QR tham gia phòng thi</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng mã QR"
            className="p-1.5 rounded-lg text-navy-600 hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm font-semibold text-navy-900 mb-1">{room.examTitle}</p>
        <p className="text-xs text-navy-600 mb-5">
          {room.questionCount} câu · {room.durationMinutes} phút · Tối đa {room.maxAttempts} lượt
        </p>

        <div
          ref={canvasWrapperRef}
          className="inline-flex p-5 bg-white border-2 border-border-hairline rounded-2xl mb-4"
        >
          <QRCodeCanvas value={joinUrl} size={220} level="M" fgColor="#0F2438" bgColor="#FFFFFF" />
        </div>

        <div className="mb-5">
          <div className="text-xs text-navy-600 mb-1">Mã phòng thi</div>
          <div className="text-3xl font-mono font-extrabold tracking-widest text-brand-700">
            {room.code}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleCopyCode}
            className="btn-tactile-outline py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Sao chép mã
          </button>
          <button
            type="button"
            onClick={handleCopyUrl}
            className="btn-tactile-outline py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Sao chép link
          </button>
          <button
            type="button"
            onClick={handleDownloadQr}
            className="btn-tactile-primary py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Tải QR PNG
          </button>
        </div>
      </div>
    </div>
  );
}
