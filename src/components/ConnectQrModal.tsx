import { useEffect, useMemo, useState } from 'react';
import { QrCanvas } from './QrCanvas';
import { QrScannerModal } from './QrScannerModal';
import { CameraIcon, CheckIcon, CloseIcon, CopyIcon, LinkIcon, QrIcon } from './Icons';

interface ConnectQrModalProps {
  selfId: string;
  selfNick: string;
  selfPlatform: string;
  onCreateOffer: (linkId: string) => Promise<string>;
  onOpenDirectLink: (prefillOffer?: string) => void;
  onClose: () => void;
}

export function ConnectQrModal({
  selfId,
  selfNick,
  selfPlatform,
  onCreateOffer,
  onOpenDirectLink,
  onClose,
}: ConnectQrModalProps) {
  const [tab, setTab] = useState<'invite' | 'p2p'>('invite');
  const [copied, setCopied] = useState(false);
  const [offerCode, setOfferCode] = useState('');
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [showScanner, setShowScanner] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const invitePayload = useMemo(() => {
    const params = new URLSearchParams({
      id: selfId,
      nick: selfNick,
      platform: selfPlatform,
    });
    return `phosphor-lan://connect?${params.toString()}`;
  }, [selfId, selfNick, selfPlatform]);

  async function handleCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked
    }
  }

  async function handleGenerateOffer() {
    setOfferBusy(true);
    setOfferError(null);
    const id = `link-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    try {
      const code = await onCreateOffer(id);
      setOfferCode(code);
    } catch (err) {
      setOfferError(err instanceof Error ? err.message : 'Could not generate offer code.');
    } finally {
      setOfferBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--md-sys-color-scrim)] p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-qr-title"
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-[92vw] flex-col gap-5 overflow-y-auto rounded-[24px] bg-[var(--md-sys-color-surface-container-low)] p-5 shadow-xl sm:max-w-md sm:p-6 md-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
              <QrIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 id="connect-qr-title" className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
                Connect User QR
              </h2>
              <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                {selfNick} · <span className="font-mono-data">{selfId}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connect QR modal"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--md-sys-color-on-surface-variant)] transition-colors hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)]"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] p-1">
          <button
            type="button"
            onClick={() => setTab('invite')}
            className={`min-h-[40px] rounded-[24px] px-3 text-xs font-medium transition-colors ${
              tab === 'invite'
                ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                : 'text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]'
            }`}
          >
            My Connect QR
          </button>
          <button
            type="button"
            onClick={() => setTab('p2p')}
            className={`min-h-[40px] rounded-[24px] px-3 text-xs font-medium transition-colors ${
              tab === 'p2p'
                ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                : 'text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]'
            }`}
          >
            P2P Offer QR
          </button>
        </div>

        {tab === 'invite' ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <QrCanvas
              value={invitePayload}
              label={`Connect QR for ${selfNick}`}
              maxPx={240}
              downloadName={`connect-${selfId}.png`}
            />
            <div className="w-full rounded-[16px] bg-[var(--md-sys-color-surface-container)] px-3.5 py-2.5 text-left text-xs text-[var(--md-sys-color-on-surface-variant)]">
              <div className="mb-1 font-medium text-[var(--md-sys-color-on-surface)]">
                Share this card to connect
              </div>
              <div className="break-all font-mono-data text-[11px]">{invitePayload}</div>
            </div>
            <div className="flex w-full flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(invitePayload)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-[28px] bg-[var(--md-sys-color-secondary-container)] px-4 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)] transition-opacity hover:opacity-90"
              >
                {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
                {copied ? 'Copied' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={() => setShowScanner(true)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-[28px] bg-[var(--md-sys-color-primary)] px-4 text-xs font-medium text-[var(--md-sys-color-on-primary)] transition-opacity hover:opacity-90"
              >
                <CameraIcon className="h-4 w-4" />
                Scan Peer QR
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
              Generate a direct offline WebRTC offer QR code so another device on your Wi-Fi or hotspot can pair with you immediately.
            </p>
            {!offerCode ? (
              <button
                type="button"
                disabled={offerBusy}
                onClick={handleGenerateOffer}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[28px] bg-[var(--md-sys-color-primary)] px-6 text-sm font-medium text-[var(--md-sys-color-on-primary)] disabled:opacity-60"
              >
                <LinkIcon className="h-4 w-4" />
                {offerBusy ? 'Generating Offer...' : 'Generate P2P Offer QR'}
              </button>
            ) : (
              <>
                <QrCanvas
                  value={offerCode}
                  label="WebRTC P2P Offer QR Code"
                  maxPx={250}
                  downloadName={`p2p-offer-${selfId}.png`}
                />
                <div className="flex w-full flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(offerCode)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-[28px] bg-[var(--md-sys-color-secondary-container)] px-4 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)]"
                  >
                    {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
                    {copied ? 'Copied' : 'Copy Offer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDirectLink();
                    }}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-[28px] bg-[var(--md-sys-color-primary)] px-4 text-xs font-medium text-[var(--md-sys-color-on-primary)]"
                  >
                    Open Direct Link
                  </button>
                </div>
              </>
            )}
            {offerError && (
              <div className="w-full rounded-[16px] bg-[var(--md-sys-color-error-container)] px-3.5 py-2 text-xs text-[var(--md-sys-color-on-error-container)]">
                {offerError}
              </div>
            )}
          </div>
        )}
      </div>

      {showScanner && (
        <QrScannerModal
          title="Scan Peer QR Code"
          onClose={() => setShowScanner(false)}
          onDetected={(value) => {
            setShowScanner(false);
            onClose();
            onOpenDirectLink(value);
          }}
        />
      )}
    </div>
  );
}
