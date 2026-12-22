import { useState } from 'react'
import { Download, Share, X } from 'lucide-react'
import { usePWAInstall } from '../hooks/usePWAInstall'
import { useStore } from '../store'
import { t } from '../lib/i18n'

export default function PWAInstallButton() {
  const lang = useStore((s) => s.lang)
  const { isInstallable, isInstalled, isIOS, installApp } = usePWAInstall()
  const [showIOSGuide, setShowIOSGuide] = useState(false)

  if (isInstalled || (!isInstallable && !isIOS)) return null

  return (
    <>
      <button
        type="button"
        className="btn ghost small-btn"
        aria-label={t(lang, 'installAppAria')}
        onClick={() => {
          if (isIOS) setShowIOSGuide(true)
          else void installApp()
        }}
      >
        <Download size={15} />
        <span>{t(lang, 'installApp')}</span>
      </button>

      {showIOSGuide && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2 id="ios-install-title">{t(lang, 'installIosTitle')}</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label={t(lang, 'close')}
                onClick={() => setShowIOSGuide(false)}
              >
                <X size={16} />
              </button>
            </div>
            <ol className="ios-steps">
              <li><Share size={14} className="inline-ico" /> {t(lang, 'installIosStep1')}</li>
              <li>{t(lang, 'installIosStep2')}</li>
              <li>{t(lang, 'installIosStep3')}</li>
            </ol>
            <button type="button" className="btn small-btn" onClick={() => setShowIOSGuide(false)}>
              {t(lang, 'close')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
