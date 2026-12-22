"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { TranscribeResponse } from "../../lib/speech-client"
import type { GlyphMoundVariant } from "./glyph-mound-voice-input"
import LiveGlyphMoundVoiceInput from "./live-glyph-mound-voice-input"

export interface VoiceCommandOverlayProps {
  /** Backend URL or BuildWise Gateway prefix (e.g. "/api/speech" or "http://localhost:8090"). */
  endpoint?: string
  /** Optional Keycloak Bearer token when routing through the Gateway. */
  accessToken?: string
  /** Active dashboard context terms (project, worker, supplier names) to improve spelling accuracy. */
  contextTerms?: string[]
  /** Optional language override ("fr", "en"); omit for auto-detect. */
  language?: string
  /** Override server default for Stage-2 Anthropic spelling cleanup. */
  cleanup?: boolean
  variant?: GlyphMoundVariant
  /** Delay (ms) showing the finalized transcript before closing the floating overlay (default 900 ms). */
  autoCloseMs?: number
  /**
   * Called once transcription + cleanup finish.
   * Wire this to send the message to the BuildWise assistant composer/service in the background.
   */
  onSendToAssistant: (text: string, response: TranscribeResponse) => void | Promise<void>
  onError?: (message: string) => void
}

/**
 * Floating voice composer overlay mounted at the BuildWise Shell/Dashboard root.
 *
 * Flow:
 *  1. User is anywhere on the dashboard and presses Ctrl+M (or Cmd+M).
 *  2. This separate dark voice card floats on top of the dashboard UI and opens the mic immediately.
 *  3. Pressing Ctrl+M again (or clicking stop) transcribes + cleans the message.
 *  4. The cleaned transcript is dispatched to the assistant composer in the background and the overlay dismisses.
 *  5. Pressing Esc or clicking outside cancels without sending.
 */
export default function VoiceCommandOverlay({
  endpoint = "/api/speech",
  accessToken,
  contextTerms,
  language,
  cleanup,
  variant = "glyph",
  autoCloseMs = 900,
  onSendToAssistant,
  onError,
}: VoiceCommandOverlayProps) {
  const [open, setOpen] = useState(false)
  const closeTimerRef = useRef<number | null>(null)

  const close = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    setOpen(false)
  }, [])

  // Global Ctrl+M / Cmd+M to open the floating overlay, and Esc to cancel/dismiss.
  // Once open, LiveGlyphMoundVoiceInput handles Ctrl+M to stop & transcribe.
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && open) {
        ev.preventDefault()
        close()
        return
      }
      if (!open && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "m") {
        ev.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, close])

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current)
    }
  }, [])

  const handleTranscript = useCallback(
    (text: string, response: TranscribeResponse) => {
      if (text.trim()) {
        void onSendToAssistant(text.trim(), response)
      }
      if (autoCloseMs <= 0) {
        close()
      } else {
        closeTimerRef.current = window.setTimeout(close, autoCloseMs)
      }
    },
    [autoCloseMs, close, onSendToAssistant],
  )

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Voice dictation"
      onClick={close}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        padding: "0 16px 48px",
        background: "rgba(0, 0, 0, 0.35)",
        backdropFilter: "blur(3px)",
      }}
    >
      <div
        onClick={(ev) => ev.stopPropagation()}
        style={{ width: "100%", maxWidth: 460 }}
      >
        <LiveGlyphMoundVoiceInput
          variant={variant}
          endpoint={endpoint}
          accessToken={accessToken}
          contextTerms={contextTerms}
          language={language}
          cleanup={cleanup}
          hotkey={true}
          autoStart={true}
          height="auto"
          className="!bg-transparent !px-0"
          onTranscript={handleTranscript}
          onError={onError}
        />
      </div>
    </div>
  )
}
