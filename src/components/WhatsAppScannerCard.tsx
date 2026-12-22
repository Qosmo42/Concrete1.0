import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  PowerOff,
  QrCode,
  Send,
  Smartphone,
} from 'lucide-react';
import { api } from '../api';

interface WhatsAppScannerCardProps {
  defaultPhone: string;
  onToast?: (msg: string) => void;
}

export const WhatsAppScannerCard: React.FC<WhatsAppScannerCardProps> = ({
  defaultPhone,
  onToast,
}) => {
  const [status, setStatus] = useState<
    'disconnected' | 'connecting' | 'qr' | 'connected'
  >('disconnected');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [lastError, setLastError] = useState('');
  const [targetPhone, setTargetPhone] = useState(defaultPhone);
  const [sending, setSending] = useState(false);
  const [sentNotice, setSentNotice] = useState('');

  const refreshStatus = useCallback(async () => {
    try {
      const res = await api.getWhatsAppStatus();
      setStatus(res.status);
      setQrDataUrl(res.qrDataUrl);
      setPhoneNumber(res.phoneNumber);
      setLastError(res.lastError);
    } catch {
      // ignore polling hiccup
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    if (status !== 'connecting' && status !== 'qr') return;
    const timer = window.setInterval(refreshStatus, 2000);
    return () => window.clearInterval(timer);
  }, [status, refreshStatus]);

  const handleConnect = async () => {
    setSentNotice('');
    setLastError('');
    const res = await api.connectWhatsApp();
    setStatus(res.status);
    setQrDataUrl(res.qrDataUrl);
    setPhoneNumber(res.phoneNumber);
    setLastError(res.lastError);
  };

  const handleDisconnect = async () => {
    const res = await api.disconnectWhatsApp();
    setStatus(res.status);
    setQrDataUrl('');
    setPhoneNumber('');
    onToast?.('WhatsApp disconnected');
  };

  const handleSendDirect = async () => {
    setSending(true);
    setSentNotice('');
    try {
      const msg = `Big Boss Digital Marketing Live App Links:\nDesktop: http://localhost:4050\nMobile Wi-Fi: http://192.168.31.156:4050`;
      const res = await api.sendWhatsAppMessage(
        targetPhone || defaultPhone,
        msg
      );
      if (res.sentViaWhatsApp || res.sentViaApi) {
        setSentNotice(`Live app link sent directly to ${targetPhone}!`);
        onToast?.(`WhatsApp message sent to ${targetPhone}!`);
      } else {
        window.open(res.waUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err: any) {
      setLastError(err?.message || 'Failed to send WhatsApp message');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-xs font-extrabold text-slate-900 sm:text-sm">
              WhatsApp Scanner (Scan Once to Connect)
            </h3>
            <p className="text-[11px] text-slate-600">
              {status === 'connected'
                ? `Connected as ${phoneNumber}`
                : status === 'qr'
                  ? 'Open WhatsApp on phone → Linked Devices → Link a Device → Scan QR'
                  : status === 'connecting'
                    ? 'Generating WhatsApp QR code...'
                    : 'Not connected yet — click to generate QR scanner'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {status === 'connected' ? (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Connected
              </span>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
              >
                <PowerOff className="h-3.5 w-3.5" />
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleConnect}
              disabled={status === 'connecting'}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B2545] px-4 py-2 text-xs font-bold text-white hover:bg-[#133866] disabled:opacity-60"
            >
              {status === 'connecting' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <QrCode className="h-3.5 w-3.5" />
              )}
              {status === 'qr'
                ? 'Refresh Status'
                : status === 'connecting'
                  ? 'Generating QR...'
                  : 'Show WhatsApp QR Scanner'}
            </button>
          )}
        </div>
      </div>

      {lastError && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {lastError}
        </p>
      )}

      {/* QR Code Display */}
      {status === 'qr' && qrDataUrl && (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-center sm:flex-row sm:text-left sm:justify-start sm:gap-5">
          <img
            src={qrDataUrl}
            alt="WhatsApp Link Device QR Code"
            className="h-52 w-52 rounded-xl border border-slate-200 p-1"
          />
          <div className="space-y-1.5 text-xs text-slate-600">
            <p className="font-bold text-slate-900 flex items-center gap-1.5">
              <Smartphone className="h-4 w-4 text-emerald-600" />
              How to Link Your WhatsApp Once:
            </p>
            <p>1. Open **WhatsApp** on your mobile phone</p>
            <p>2. Tap **⋮ Menu → Linked Devices → Link a Device**</p>
            <p>3. Point your phone camera at this QR code</p>
            <p className="text-[11px] text-emerald-700 font-semibold pt-1">
              Once scanned, the app stays authenticated and sends WhatsApp messages directly!
            </p>
          </div>
        </div>
      )}

      {/* Direct Send Bar when Connected */}
      {status === 'connected' && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center pt-1">
          <input
            type="tel"
            value={targetPhone}
            onChange={(e) => setTargetPhone(e.target.value)}
            placeholder="Recipient WhatsApp number"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-emerald-500 sm:w-52"
          />
          <button
            type="button"
            disabled={sending}
            onClick={handleSendDirect}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {sending ? 'Sending...' : 'Send Live App Link Directly'}
          </button>
          {sentNotice && (
            <span className="text-xs font-bold text-emerald-700">
              {sentNotice}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
