import { WifiOff } from 'lucide-react'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useStore } from '../store'
import { t } from '../lib/i18n'

export default function OfflineBanner() {
  const online = useOnlineStatus()
  const lang = useStore((s) => s.lang)

  if (online) return null
  return (
    <div className="offline-banner" role="status" aria-live="polite">
      <WifiOff size={14} aria-hidden="true" />
      <span>{t(lang, 'offlineMessage')}</span>
    </div>
  )
}
