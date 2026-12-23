import { isTauriRuntime } from './storage'
import { studioDialog } from '../components/ui/useStudioDialog'

/**
 * Offline-safe auto-updater using @tauri-apps/plugin-updater + @tauri-apps/plugin-process.
 * Fails silently when offline or in browser preview mode.
 */
export async function checkForUpdates(silent = false): Promise<void> {
  if (!isTauriRuntime()) {
    if (!silent) {
      studioDialog.notify('Updates', 'Auto-updater is available in the installed desktop app.', 'info')
    }
    return
  }

  try {
    const { check } = await import('@tauri-apps/plugin-updater')
    const { relaunch } = await import('@tauri-apps/plugin-process')
    const update = await check()

    if (!update) {
      if (!silent) {
        studioDialog.notify('Up to Date', 'You are running the latest version of Cinnabar Studio.', 'success')
      }
      return
    }

    const accepted = await studioDialog.confirm(
      `Update Available — v${update.version}`,
      update.body
        ? `${update.body.slice(0, 400)}\n\nDownload and install now?`
        : `Cinnabar Studio v${update.version} is ready to download. Install and restart now?`,
      { confirmText: 'Download & Restart' },
    )
    if (!accepted) return

    studioDialog.notify('Downloading Update', `Fetching v${update.version}…`, 'info')
    let downloaded = 0
    let total = 0
    await update.downloadAndInstall((event) => {
      if (event.event === 'Started') {
        total = event.data.contentLength || 0
      } else if (event.event === 'Progress') {
        downloaded += event.data.chunkLength
        if (total > 0 && downloaded % (512 * 1024) < event.data.chunkLength) {
          const pct = Math.min(100, Math.round((downloaded / total) * 100))
          studioDialog.notify('Downloading Update', `${pct}% complete…`, 'info')
        }
      }
    })

    studioDialog.notify('Update Installed', 'Restarting Cinnabar Studio…', 'success')
    await relaunch()
  } catch {
    // Local-first rule: fail silently when offline or endpoint unavailable
    if (!silent) {
      studioDialog.notify('Update Check Unavailable', 'Could not reach GitHub Releases (offline or unsigned build).', 'warning')
    }
  }
}
