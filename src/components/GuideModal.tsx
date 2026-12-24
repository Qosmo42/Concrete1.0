import { useEffect } from 'react';
import { CloseIcon, GuideIcon } from './Icons';

interface GuideModalProps {
  onClose: () => void;
  onOpenDirectLink: () => void;
  onOpenLanKit: () => void;
}

export function GuideModal({ onClose, onOpenDirectLink, onOpenLanKit }: GuideModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--md-sys-color-scrim)] p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-[92vw] flex-col gap-5 overflow-y-auto rounded-[24px] bg-[var(--md-sys-color-surface-container-low)] p-5 shadow-xl sm:max-w-2xl sm:p-6 md-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
              <GuideIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 id="guide-modal-title" className="text-lg font-semibold text-[var(--md-sys-color-on-surface)]">
                Quick Setup Guide
              </h2>
              <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                How to connect nearby devices with zero internet connection.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)]"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-3.5">
          <section className="rounded-[20px] bg-[var(--md-sys-color-surface-container)] p-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-xs font-semibold text-[var(--md-sys-color-on-primary-container)]">
                1
              </span>
              <span>Create an Offline Network</span>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
              <li>
                <strong className="text-[var(--md-sys-color-on-surface)]">Windows 11:</strong> Press{' '}
                <kbd className="rounded bg-[var(--md-sys-color-surface-container-highest)] px-1.5 py-0.5 font-mono-data text-[11px] text-[var(--md-sys-color-on-surface)]">
                  Win + A
                </kbd>{' '}
                and turn on <strong>Mobile Hotspot</strong>.
              </li>
              <li>
                <strong className="text-[var(--md-sys-color-on-surface)]">Phone (iOS / Android):</strong> Turn{' '}
                <strong>Mobile Data OFF</strong> and turn on <strong>Personal Hotspot</strong>.
              </li>
              <li>Connect every nearby laptop and phone to that same Wi-Fi hotspot.</li>
            </ul>
          </section>

          <section className="rounded-[20px] bg-[var(--md-sys-color-surface-container)] p-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-xs font-semibold text-[var(--md-sys-color-on-primary-container)]">
                2
              </span>
              <span>Pair Devices (Direct Link vs. LAN Kit)</span>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-[16px] bg-[var(--md-sys-color-surface-container-high)] p-3.5">
                <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
                  1-on-1 Fast Pairing (QR + Copy/Paste)
                </div>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                  <li>
                    Open <strong>Direct Link</strong>. Both the <strong>QR code</strong> and manual <strong>text boxes</strong> are visible side-by-side at all times.
                  </li>
                  <li>
                    <strong className="text-[var(--md-sys-color-on-surface)]">Device A (Host):</strong> Click <strong>Generate Offer Code</strong>, then share the Offer QR or click <strong>Copy Code</strong>.
                  </li>
                  <li>
                    <strong className="text-[var(--md-sys-color-on-surface)]">Device B (Join):</strong> Tap <strong>Scan QR</strong> or paste the Offer text, click <strong>Connect &amp; Generate Answer</strong>, and share the Answer QR or click <strong>Copy Code</strong>.
                  </li>
                  <li>
                    <strong className="text-[var(--md-sys-color-on-surface)]">Device A (Finish):</strong> Scan or paste the Answer code in Step B, then click <strong>Connect</strong>.
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDirectLink();
                  }}
                  className="mt-3 inline-flex min-h-[38px] items-center rounded-[28px] bg-[var(--md-sys-color-primary)] px-4 text-xs font-medium text-[var(--md-sys-color-on-primary)]"
                >
                  Open Direct Link
                </button>
              </div>
              <div className="rounded-[16px] bg-[var(--md-sys-color-surface-container-high)] p-3.5">
                <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
                  Group Room
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                  Use <strong>LAN Kit</strong> to run the offline Python server on Windows so multiple phones and laptops join the same room over local Wi-Fi IP.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLanKit();
                  }}
                  className="mt-2.5 inline-flex min-h-[38px] items-center rounded-[28px] bg-[var(--md-sys-color-secondary-container)] px-4 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)]"
                >
                  Open LAN Kit
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-[20px] bg-[var(--md-sys-color-surface-container)] p-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-xs font-semibold text-[var(--md-sys-color-on-primary-container)]">
                3
              </span>
              <span>Chat, Files, Voice, Video &amp; Security</span>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
              <li>
                <strong className="text-[var(--md-sys-color-on-surface)]">Files &amp; Media:</strong> Drag and drop onto the chat or tap the <strong>+</strong> menu to share a <strong>Photo or Video</strong>, <strong>Document or File</strong>, or <strong>Camera Snapshot</strong> (max 2 MB locally).
              </li>
              <li>
                <strong className="text-[var(--md-sys-color-on-surface)]">Voice Chat:</strong> Tap <strong>Join Voice</strong> for live offline audio and allow microphone access when prompted.
              </li>
              <li>
                <strong className="text-[var(--md-sys-color-on-surface)]">Video Call:</strong> Tap <strong>Video Call</strong> next to <strong>Join Voice</strong> for 720p P2P video with Mute, Camera On/Off, Flip Camera, and a collapsible PiP window. Click <strong>End Call</strong> to turn off the camera immediately.
              </li>
              <li>
                <strong className="text-[var(--md-sys-color-on-surface)]">Appearance &amp; 2FA:</strong> Switch Dark/Light mode or pick Carbon, Emerald, Pixel Blue, or Soft Violet from the top bar, and enable optional offline <strong>2FA</strong> under your profile.
              </li>
            </ul>
          </section>

          <section className="rounded-[16px] bg-[var(--md-sys-color-surface-container-high)] p-3.5 text-xs leading-relaxed text-[var(--md-sys-color-warning)]">
            <strong>Windows Firewall Tip:</strong> If another device cannot connect, click <strong>Allow</strong> on the Windows Defender Firewall popup for both <strong>Private &amp; Public networks</strong>.
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
            Reopen anytime from Guide in the top bar.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-[28px] bg-[var(--md-sys-color-primary)] px-6 text-xs font-medium text-[var(--md-sys-color-on-primary)] whitespace-nowrap"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
