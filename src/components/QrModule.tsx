import { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Copy, CheckCheck, Camera, Upload, Download, QrCode, StopCircle } from 'lucide-react';
import { apiFetch } from '../api';
import { formatINR } from '../utils/currency';
import { playToneFeedback, speakText } from '../utils/speech';
import type { LanguageCode, SendDraft, TransactionRecord, UserProfile } from '../types';
import { TickStatus } from './TickStatus';

export function MyQrPanel({ user }: { user: UserProfile }) {
  const [dataUrl, setDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const payload = JSON.stringify({
    app: 'AccessiblePayAI',
    mobile: user.mobile,
    name: user.full_name,
    walletCode: user.wallet_code,
  });

  useEffect(() => {
    QRCode.toDataURL(payload, { width: 280, margin: 2, color: { dark: '#0b192c', light: '#ffffff' } })
      .then(setDataUrl)
      .catch(() => setDataUrl(''));
  }, [payload]);

  return (
    <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-4 hc-surface">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">{user.full_name}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
          {user.mobile} · {user.wallet_code}
        </p>
      </div>
      <div className="inline-block p-3 bg-white rounded-2xl border border-slate-200 shadow-sm">
        {dataUrl ? (
          <img src={dataUrl} alt={`Personal wallet QR code for ${user.full_name}`} className="w-56 h-56 mx-auto" />
        ) : (
          <div className="w-56 h-56 flex items-center justify-center text-slate-400">
            <QrCode className="w-12 h-12" />
          </div>
        )}
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
        Share this demo wallet QR code with another AccessiblePay AI user. It encodes your registered mobile number and wallet code only.
      </p>
      <div className="flex flex-wrap justify-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(user.mobile);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className="px-4 py-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 cursor-pointer"
        >
          <Copy className="w-4 h-4" />
          {copied ? 'Mobile Copied' : 'Copy Mobile'}
        </button>
        {dataUrl && (
          <a
            href={dataUrl}
            download={`AccessiblePay-${user.mobile}.png`}
            className="px-4 py-2.5 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4" /> Save QR PNG
          </a>
        )}
      </div>
    </div>
  );
}

export function ReceiveMoneyView({
  user,
  language,
  autoRead,
  pendingIncoming,
  onConfirmed,
}: {
  user: UserProfile;
  language: LanguageCode;
  autoRead: boolean;
  pendingIncoming: TransactionRecord[];
  onConfirmed: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  async function confirmReceipt(tx: TransactionRecord) {
    setBusyId(tx.id);
    setMsg('');
    try {
      await apiFetch(`/api/payments/${tx.id}/confirm-receipt`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Confirmed via Receive Money screen' }),
      });
      playToneFeedback('success');
      speakText(`Confirmed receipt of ${tx.amount} rupees from ${tx.sender_name}. Green tick updated.`, language, autoRead);
      setMsg(`Confirmed ${tx.tx_code}! Status changed from Blue Tick to Green Tick.`);
      onConfirmed();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Confirmation failed.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="max-w-4xl mx-auto grid lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-5">
        <MyQrPanel user={user} />
      </div>
      <div className="lg:col-span-7 bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 hc-surface">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Pending Receipt Confirmations</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Confirm incoming payments to change the sender&apos;s Blue Tick into a verified Green Tick.
          </p>
        </div>

        {msg && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-800 dark:text-emerald-200">
            {msg}
          </div>
        )}

        {pendingIncoming.length === 0 ? (
          <div className="py-10 text-center space-y-2 text-slate-500 dark:text-slate-400">
            <CheckCheck className="w-8 h-8 mx-auto text-emerald-500" />
            <p className="text-sm font-medium">All incoming transfers are confirmed.</p>
            <p className="text-xs">Ask another demo user to send funds to {user.mobile} to test Blue → Green tick confirmation.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingIncoming.map((tx) => (
              <div key={tx.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{tx.sender_name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {tx.tx_code} · {formatINR(tx.amount)}
                  </div>
                  <TickStatus status={tx.status} />
                </div>
                <button
                  type="button"
                  disabled={busyId === tx.id}
                  onClick={() => confirmReceipt(tx)}
                  className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCheck className="w-4 h-4" />
                  {busyId === tx.id ? 'Confirming…' : 'Confirm Receipt'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function QrScannerView({
  onScanSuccess,
}: {
  onScanSuccess: (draft: SendDraft) => void;
}) {
  const [cameraActive, setCameraActive] = useState(false);
  const [error, setError] = useState('');
  const [manualText, setManualText] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  function stopCamera() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  }

  useEffect(() => () => stopCamera(), []);

  function parsePayload(raw: string) {
    try {
      const json = JSON.parse(raw);
      if (json.mobile && typeof json.mobile === 'string') {
        const clean = json.mobile.replace(/\D/g, '').slice(-10);
        if (clean.length === 10) {
          stopCamera();
          onScanSuccess({ mobile: clean, name: json.name || '', mode: 'qr' });
          return true;
        }
      }
    } catch {
      const match = raw.match(/\b(\d{10})\b/);
      if (match) {
        stopCamera();
        onScanSuccess({ mobile: match[1], mode: 'qr' });
        return true;
      }
    }
    setError('QR code did not contain a valid AccessiblePay AI 10-digit mobile number.');
    return false;
  }

  async function startCamera() {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          scanLoop();
        }
      });
    } catch {
      setError('Camera permission unavailable. Upload a QR image or use the demo QR shortcuts below.');
    }
  }

  function scanLoop() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height);
        if (code?.data) {
          parsePayload(code.data);
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanLoop);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(data.data, data.width, data.height);
      if (code?.data) parsePayload(code.data);
      else setError('No QR code detected inside the uploaded image.');
    };
    img.src = URL.createObjectURL(file);
  }

  return (
    <div className="max-w-xl mx-auto bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 hc-surface">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Scan Wallet QR Code</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Scan another registered user&apos;s AccessiblePay AI QR code using your camera or by uploading a QR image.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
          {error}
        </div>
      )}

      <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-square max-h-80 w-full flex items-center justify-center border border-slate-800">
        {cameraActive ? (
          <>
            <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
            <canvas ref={canvasRef} className="hidden" />
            <div className="absolute inset-10 border-2 border-sky-400 rounded-2xl pointer-events-none" />
          </>
        ) : (
          <div className="text-center text-slate-400 p-6 space-y-3">
            <Camera className="w-10 h-10 mx-auto text-sky-400" />
            <p className="text-sm">Camera preview is paused</p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        {!cameraActive ? (
          <button
            type="button"
            onClick={startCamera}
            className="flex-1 py-2.5 px-4 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Camera className="w-4 h-4" /> Start Camera Scanner
          </button>
        ) : (
          <button
            type="button"
            onClick={stopCamera}
            className="flex-1 py-2.5 px-4 rounded-lg bg-rose-600 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <StopCircle className="w-4 h-4" /> Stop Camera
          </button>
        )}
        <label className="flex-1 py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
          <Upload className="w-4 h-4" /> Upload QR PNG
          <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
        </label>
      </div>

      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Paste QR Payload or Test Demo QR</p>
        <div className="flex gap-2">
          <input
            type="text"
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder='{"mobile":"9123456780"}'
            className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={() => parsePayload(manualText)}
            className="px-4 py-2 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
          >
            Decode
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { name: 'Priya Sharma QR', mobile: '9123456780' },
            { name: 'Ramesh Nair QR', mobile: '9988776655' },
          ].map((demo) => (
            <button
              key={demo.mobile}
              type="button"
              onClick={() => onScanSuccess({ mobile: demo.mobile, name: demo.name, mode: 'qr' })}
              className="px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-xs font-medium text-sky-800 dark:text-sky-200 cursor-pointer"
            >
              Simulate Scan: {demo.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
