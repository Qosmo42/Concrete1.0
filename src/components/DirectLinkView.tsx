import { useEffect, useState } from 'react';
import { QrCanvas } from './QrCanvas';
import { QrScannerModal } from './QrScannerModal';
import { CameraIcon, CheckIcon, CopyIcon, LinkIcon, QrIcon, UnplugIcon } from './Icons';

export interface P2PLinkRecord {
  id: string;
  role: 'host' | 'guest';
  state: RTCPeerConnectionState;
}

interface DirectLinkViewProps {
  links: P2PLinkRecord[];
  initialOfferCode?: string;
  onClearInitialOffer?: () => void;
  onCreateOffer: (linkId: string) => Promise<string>;
  onAcceptAnswer: (linkId: string, answerCode: string) => Promise<void>;
  onCreateAnswer: (linkId: string, offerCode: string) => Promise<string>;
  onDisconnect: (linkId: string) => void;
  onGoTerminal: () => void;
  onOpenConnectQr: () => void;
}

export function DirectLinkView({
  links,
  initialOfferCode,
  onClearInitialOffer,
  onCreateOffer,
  onAcceptAnswer,
  onCreateAnswer,
  onDisconnect,
  onGoTerminal,
  onOpenConnectQr,
}: DirectLinkViewProps) {
  const [hostLinkId, setHostLinkId] = useState<string>('');
  const [hostOffer, setHostOffer] = useState<string>('');
  const [hostAnswerInput, setHostAnswerInput] = useState<string>('');
  const [hostBusy, setHostBusy] = useState(false);

  const [joinOfferInput, setJoinOfferInput] = useState<string>('');
  const [joinAnswer, setJoinAnswer] = useState<string>('');
  const [joinBusy, setJoinBusy] = useState(false);

  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [scanTarget, setScanTarget] = useState<'offer' | 'answer' | null>(null);

  useEffect(() => {
    if (initialOfferCode) {
      setJoinOfferInput(initialOfferCode);
      setStatusMsg({
        kind: 'ok',
        text: 'Offer code loaded from QR scan. Click Connect & Generate Answer to finish.',
      });
      onClearInitialOffer?.();
    }
  }, [initialOfferCode, onClearInitialOffer]);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      setStatusMsg({ kind: 'error', text: 'Clipboard blocked. Select the code and copy manually.' });
    }
  }

  async function handleGenerateOffer() {
    setHostBusy(true);
    setStatusMsg(null);
    const id = `link-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    try {
      const code = await onCreateOffer(id);
      setHostLinkId(id);
      setHostOffer(code);
      setStatusMsg({ kind: 'ok', text: 'Local offer created with zero STUN/TURN servers.' });
    } catch (err) {
      setStatusMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to create offer.' });
    } finally {
      setHostBusy(false);
    }
  }

  async function handleFinishHost() {
    if (!hostLinkId || !hostAnswerInput.trim()) return;
    setHostBusy(true);
    setStatusMsg(null);
    try {
      await onAcceptAnswer(hostLinkId, hostAnswerInput);
      setStatusMsg({ kind: 'ok', text: 'Answer accepted. Direct local link is establishing.' });
    } catch (err) {
      setStatusMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Invalid answer code.' });
    } finally {
      setHostBusy(false);
    }
  }

  async function handleGenerateAnswer() {
    if (!joinOfferInput.trim()) return;
    setJoinBusy(true);
    setStatusMsg(null);
    const id = `join-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    try {
      const code = await onCreateAnswer(id, joinOfferInput);
      setJoinAnswer(code);
      setStatusMsg({ kind: 'ok', text: 'Answer code ready. Show the QR or copy it back to the host.' });
    } catch (err) {
      setStatusMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Invalid offer code.' });
    } finally {
      setJoinBusy(false);
    }
  }

  return (
    <div className="md-scroll flex-1 overflow-y-auto bg-transparent px-4 py-5 sm:px-6">
      <div className="mx-auto flex max-w-5xl flex-col gap-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--md-sys-color-on-surface)]">
              Direct Link
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
              Pair two devices on the same Wi-Fi or hotspot using WebRTC DataChannels with zero internet servers. Scan QR codes or copy session text back and forth.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenConnectQr}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-[28px] bg-[var(--md-sys-color-secondary-container)] px-4 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)] whitespace-nowrap"
            >
              <QrIcon className="h-4 w-4" />
              My Connect QR
            </button>
            <button
              type="button"
              onClick={onGoTerminal}
              className="inline-flex min-h-[42px] items-center rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] px-5 text-xs font-medium text-[var(--md-sys-color-on-surface)] whitespace-nowrap"
            >
              Back to Chat
            </button>
          </div>
        </div>

        {statusMsg && (
          <div
            className={`rounded-[16px] px-4 py-3 text-sm ${
              statusMsg.kind === 'error'
                ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
                : 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {/* Host card */}
          <section className="apple-inset-card flex flex-col gap-4 rounded-[24px] p-5">
            <div>
              <h2 className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
                1. Host a Link
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                Generate a local Offer code to share by QR or copy/paste, then scan or paste your peer&apos;s Answer code.
              </p>
            </div>

            <button
              type="button"
              onClick={handleGenerateOffer}
              disabled={hostBusy}
              className="inline-flex min-h-[44px] w-fit items-center gap-2 rounded-[28px] bg-[var(--md-sys-color-primary)] px-5 text-xs font-medium text-[var(--md-sys-color-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
            >
              <LinkIcon className="h-4 w-4" />
              {hostBusy ? 'Gathering local IP...' : hostOffer ? 'Regenerate Offer Code' : 'Generate Offer Code'}
            </button>

            {/* Step A: Offer QR + Manual Copy Box (always visible together) */}
            <div className="flex flex-col gap-3 rounded-[20px] bg-[var(--md-sys-color-surface-container-low)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
                  Step A: Offer QR &amp; manual code
                </span>
                <button
                  type="button"
                  onClick={() => copyText('offer', hostOffer)}
                  disabled={!hostOffer}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[28px] bg-[var(--md-sys-color-secondary-container)] px-3.5 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)] transition-opacity hover:opacity-90 disabled:opacity-45 whitespace-nowrap"
                >
                  {copiedKey === 'offer' ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}
                  {copiedKey === 'offer' ? 'Copied' : 'Copy Code'}
                </button>
              </div>

              <div className="grid items-center gap-3 lg:grid-cols-[auto_1fr]">
                {hostOffer ? (
                  <QrCanvas
                    value={hostOffer}
                    label="WebRTC Offer QR Code"
                    maxPx={164}
                    downloadName="phosphor-lan-offer.png"
                  />
                ) : (
                  <div className="flex h-[156px] w-[156px] shrink-0 flex-col items-center justify-center gap-2 place-self-center rounded-[20px] border border-dashed border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-3 text-center text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                    <QrIcon className="h-7 w-7 opacity-45" />
                    <span>Offer QR appears here</span>
                  </div>
                )}

                <div className="flex h-full min-w-0 flex-col gap-1.5">
                  <label
                    htmlFor="host-offer-code"
                    className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]"
                  >
                    Manual Offer Text
                  </label>
                  <textarea
                    id="host-offer-code"
                    readOnly
                    value={hostOffer}
                    rows={5}
                    placeholder="Click Generate Offer Code above to create your copyable Offer code..."
                    className="min-h-[120px] w-full flex-1 resize-none rounded-[14px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-2.5 font-mono-data text-xs text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:border-[var(--md-sys-color-primary)] focus:outline-none md-scroll"
                  />
                </div>
              </div>
            </div>

            {/* Step B: Peer's Answer Code */}
            <div className="flex flex-col gap-2 rounded-[20px] bg-[var(--md-sys-color-surface-container-low)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="host-answer-input"
                  className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]"
                >
                  Step B: Peer&apos;s Answer code
                </label>
                <button
                  type="button"
                  onClick={() => setScanTarget('answer')}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[28px] bg-[var(--md-sys-color-secondary-container)] px-3.5 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)] whitespace-nowrap"
                >
                  <CameraIcon className="h-3.5 w-3.5" />
                  Scan QR
                </button>
              </div>
              <textarea
                id="host-answer-input"
                value={hostAnswerInput}
                onChange={(e) => setHostAnswerInput(e.target.value)}
                rows={3}
                placeholder="Paste peer's Answer code here or scan their QR..."
                className="w-full resize-none rounded-[14px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-3 font-mono-data text-xs text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:border-[var(--md-sys-color-primary)] focus:outline-none md-scroll"
              />
              <button
                type="button"
                onClick={handleFinishHost}
                disabled={hostBusy || !hostLinkId || !hostAnswerInput.trim()}
                className="mt-1 inline-flex min-h-[42px] w-fit items-center gap-2 rounded-[28px] bg-[var(--md-sys-color-primary)] px-5 text-xs font-medium text-[var(--md-sys-color-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-45 whitespace-nowrap"
              >
                <LinkIcon className="h-4 w-4" />
                {hostBusy ? 'Connecting...' : 'Connect'}
              </button>
            </div>
          </section>

          {/* Join card */}
          <section className="apple-inset-card flex flex-col gap-4 rounded-[24px] p-5">
            <div>
              <h2 className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
                2. Join a Link
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                Scan or paste the host&apos;s Offer code, then share your Answer QR or copy the text code back.
              </p>
            </div>

            {/* Step A: Host's Offer Code */}
            <div className="flex flex-col gap-2 rounded-[20px] bg-[var(--md-sys-color-surface-container-low)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="join-offer-input"
                  className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]"
                >
                  Step A: Host&apos;s Offer code
                </label>
                <button
                  type="button"
                  onClick={() => setScanTarget('offer')}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[28px] bg-[var(--md-sys-color-secondary-container)] px-3.5 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)] whitespace-nowrap"
                >
                  <CameraIcon className="h-3.5 w-3.5" />
                  Scan QR
                </button>
              </div>
              <textarea
                id="join-offer-input"
                value={joinOfferInput}
                onChange={(e) => setJoinOfferInput(e.target.value)}
                rows={4}
                placeholder="Paste host's Offer code here or scan their QR..."
                className="w-full resize-none rounded-[14px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-3 font-mono-data text-xs text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:border-[var(--md-sys-color-primary)] focus:outline-none md-scroll"
              />
              <button
                type="button"
                onClick={handleGenerateAnswer}
                disabled={joinBusy || !joinOfferInput.trim()}
                className="mt-1 inline-flex min-h-[42px] w-fit items-center gap-2 rounded-[28px] bg-[var(--md-sys-color-primary)] px-5 text-xs font-medium text-[var(--md-sys-color-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-45 whitespace-nowrap"
              >
                <LinkIcon className="h-4 w-4" />
                {joinBusy ? 'Generating...' : 'Connect & Generate Answer'}
              </button>
            </div>

            {/* Step B: Answer QR + Manual Copy Box (always visible together) */}
            <div className="flex flex-col gap-3 rounded-[20px] bg-[var(--md-sys-color-surface-container-low)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
                  Step B: Answer QR &amp; manual code
                </span>
                <button
                  type="button"
                  onClick={() => copyText('answer', joinAnswer)}
                  disabled={!joinAnswer}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[28px] bg-[var(--md-sys-color-secondary-container)] px-3.5 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)] transition-opacity hover:opacity-90 disabled:opacity-45 whitespace-nowrap"
                >
                  {copiedKey === 'answer' ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}
                  {copiedKey === 'answer' ? 'Copied' : 'Copy Code'}
                </button>
              </div>

              <div className="grid items-center gap-3 lg:grid-cols-[auto_1fr]">
                {joinAnswer ? (
                  <QrCanvas
                    value={joinAnswer}
                    label="WebRTC Answer QR Code"
                    maxPx={164}
                    downloadName="phosphor-lan-answer.png"
                  />
                ) : (
                  <div className="flex h-[156px] w-[156px] shrink-0 flex-col items-center justify-center gap-2 place-self-center rounded-[20px] border border-dashed border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-3 text-center text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                    <QrIcon className="h-7 w-7 opacity-45" />
                    <span>Answer QR appears here</span>
                  </div>
                )}

                <div className="flex h-full min-w-0 flex-col gap-1.5">
                  <label
                    htmlFor="join-answer-code"
                    className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]"
                  >
                    Manual Answer Text
                  </label>
                  <textarea
                    id="join-answer-code"
                    readOnly
                    value={joinAnswer}
                    rows={5}
                    placeholder="Paste Offer above and click Connect & Generate Answer to create your Answer code..."
                    className="min-h-[120px] w-full flex-1 resize-none rounded-[14px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-2.5 font-mono-data text-xs text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:border-[var(--md-sys-color-primary)] focus:outline-none md-scroll"
                  />
                </div>
              </div>
            </div>
          </section>
        </div>

        <section className="rounded-[24px] bg-[var(--md-sys-color-surface-container)] p-5">
          <h2 className="mb-3 text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
            Active local links ({links.length})
          </h2>
          {links.length === 0 ? (
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              No direct P2P links established yet. Browser tabs on this machine still discover each other automatically in Chat.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {links.map((link) => (
                <div
                  key={link.id}
                  className="flex items-center justify-between gap-4 rounded-[16px] bg-[var(--md-sys-color-surface-container-low)] px-4 py-3 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="font-mono-data font-semibold text-[var(--md-sys-color-on-surface)]">
                      {link.id}
                    </span>
                    <span className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                      {link.role === 'host' ? 'Host' : 'Guest'} · {link.state}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDisconnect(link.id)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[28px] bg-[var(--md-sys-color-error-container)] px-3.5 text-xs font-medium text-[var(--md-sys-color-on-error-container)] whitespace-nowrap"
                  >
                    <UnplugIcon className="h-3.5 w-3.5" />
                    Disconnect
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {scanTarget && (
        <QrScannerModal
          title={scanTarget === 'offer' ? 'Scan Host Offer QR' : 'Scan Peer Answer QR'}
          onClose={() => setScanTarget(null)}
          onDetected={(value) => {
            if (scanTarget === 'offer') {
              setJoinOfferInput(value);
              setStatusMsg({ kind: 'ok', text: 'Offer QR scanned. Click Connect & Generate Answer to continue.' });
            } else {
              setHostAnswerInput(value);
              setStatusMsg({ kind: 'ok', text: 'Answer QR scanned. Click Connect to finish pairing.' });
            }
            setScanTarget(null);
          }}
        />
      )}
    </div>
  );
}
