import { MonitorCheck, ShieldAlert, X } from 'lucide-react';

interface LiveSetupModalProps {
  onClose: () => void;
}

export function LiveSetupModal({ onClose }: LiveSetupModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Run JARVIS in LIVE MODE on Windows 11"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl hud-panel rounded-[2px] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-cyan-500/25">
          <div className="flex items-center gap-2 min-w-0">
            <MonitorCheck className="w-4 h-4 text-emerald-300 shrink-0" />
            <h3 className="font-[var(--font-display)] text-xs font-semibold tracking-[0.16em] text-cyan-200 uppercase truncate">
              Activate Official LIVE MODE (Windows 11)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide"
            className="p-1.5 text-slate-300 hover:text-cyan-200 border border-cyan-500/30 rounded-[2px] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm text-slate-200 leading-relaxed">
          <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-500/35 px-3 py-2.5 rounded-[2px]">
            Yeh web preview cloud (Linux) par chal raha hai, is liye browser aapke Windows PC ko direct access nahi kar sakta aur <strong>DEMO MODE</strong> dikhata hai. Real access ke liye yeh project apne PC par chalayein — wahan automatically <strong>LIVE MODE</strong> on ho jata hai.
          </p>

          <ol className="space-y-2.5 text-xs sm:text-sm list-decimal list-inside text-slate-200">
            <li>
              Project folder Windows 11 par download/export karein aur{' '}
              <span className="font-mono text-cyan-300">Node.js 22 LTS</span> install karein.
            </li>
            <li>
              <span className="font-mono text-cyan-300">start-jarvis.bat</span> double-click karein — yeh{' '}
              <span className="font-mono text-cyan-300">.env</span> file bana kar Notepad mein khol dega.
            </li>
            <li>
              <span className="font-mono text-cyan-300">.env</span> mein apni details dalein:{' '}
              <span className="font-mono text-amber-200">
                GEMINI_API_KEY, GMAIL_USER, GMAIL_APP_PASSWORD, JARVIS_PIN, ALLOWED_FOLDERS
              </span>.
            </li>
            <li>
              Dobara <span className="font-mono text-cyan-300">start-jarvis.bat</span> chalayein. JARVIS{' '}
              <span className="font-mono text-emerald-300">http://127.0.0.1:8765</span> par{' '}
              <strong>LIVE MODE</strong> mein real apps, files, screenshot, volume, keyboard/mouse, aur Gmail ke sath khul jayega.
            </li>
          </ol>

          <div className="flex items-start gap-2.5 pt-2 border-t border-cyan-500/15 text-xs text-slate-300">
            <ShieldAlert className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
            <span>
              <strong>Voice shortcut:</strong> Contacts tab mein naam aur email save kar dein — phir sirf bolein <em>&ldquo;Tariq ko email bhejo…&rdquo;</em> aur review karke <em>&ldquo;haan bhejo&rdquo;</em> keh dein. Sensitive commands hamesha aapki approval se hi chalti hain.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
