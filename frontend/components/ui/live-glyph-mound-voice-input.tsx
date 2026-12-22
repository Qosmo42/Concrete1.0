"use client"

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react"
import { startMicSession, transcribeAudio, type MicSession, type TranscribeResponse } from "../../lib/speech-client"
import type { GlyphMoundVariant } from "./glyph-mound-voice-input"

export interface LiveGlyphMoundVoiceInputProps {
  /** "glyph": shimmering monospace characters. "dots": dot matrix driven by mic level. */
  variant?: GlyphMoundVariant
  /** Backend URL or Gateway prefix (default: "http://localhost:8090", e.g. "/api/speech"). */
  endpoint?: string
  /** Optional Keycloak Bearer token when calling through the BuildWise Gateway. */
  accessToken?: string
  /** Active screen terms (project, worker, supplier names) to improve spelling accuracy. */
  contextTerms?: string[]
  /** Optional language override ("fr", "en"); omit for auto-detect. */
  language?: string
  /** Override backend default for optional Anthropic spelling cleanup. */
  cleanup?: boolean
  /** Enable Ctrl+M (or Cmd+M) global shortcut to toggle dictation. */
  hotkey?: boolean
  /** Automatically open the microphone as soon as the component mounts (ideal for a Ctrl+M floating overlay). */
  autoStart?: boolean
  placeholder?: string
  listeningLabel?: string
  height?: string | number
  className?: string
  /** Fired with the final (cleaned) transcript and full backend metadata. */
  onTranscript?: (text: string, response: TranscribeResponse) => void
  onError?: (message: string) => void
}

type LivePhase = "idle" | "listening" | "thinking" | "done" | "error"

const hn = (a: number, b: number, c: number) => {
  const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453
  return s - Math.floor(s)
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const TIER_FAINT = ".,:;~-=+'"
const TIER_LOW = "()/|1?ijltfrxvnuczj"
const TIER_MID = "JUYXCLQ0Zmwqpdbkhao"
const TIER_HIGH = "*#%&8$BMW@"

function pickChar(v: number) {
  const tier = v < 0.12 ? TIER_FAINT : v < 0.38 ? TIER_LOW : v < 0.62 ? TIER_MID : TIER_HIGH
  return tier[(Math.random() * tier.length) | 0]
}

/**
 * Live-wired version of GlyphMoundVoiceInput connected to the buildwise-speech backend:
 *  - Captures microphone audio via MediaRecorder + Web Audio AnalyserNode
 *  - Drives the glyph/dot mound height from real microphone loudness
 *  - POSTs audio to /transcribe during the "thinking" state
 *  - Delivers the cleaned transcript via onTranscript(text, response)
 */
export default function LiveGlyphMoundVoiceInput({
  variant = "glyph",
  endpoint = "http://localhost:8090",
  accessToken,
  contextTerms,
  language,
  cleanup,
  hotkey = true,
  autoStart = false,
  placeholder = "Press Ctrl+M or tap the mic",
  listeningLabel = "Listening…",
  height = "auto",
  className = "",
  onTranscript,
  onError,
}: LiveGlyphMoundVoiceInputProps) {
  const cardRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const micRef = useRef<MicSession | null>(null)
  const phaseRef = useRef<LivePhase>("idle")
  const envRef = useRef(0)
  const smoothLevelRef = useRef(0)
  const charsRef = useRef<string[]>([])

  const [phase, setPhase] = useState<LivePhase>("idle")
  const [seconds, setSeconds] = useState(0)
  const [transcript, setTranscript] = useState("")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const updatePhase = useCallback((next: LivePhase) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  const stopAndTranscribe = useCallback(async () => {
    const session = micRef.current
    if (!session) return
    micRef.current = null
    updatePhase("thinking")
    setErrorMsg(null)

    try {
      const blob = await session.stop()
      const res = await transcribeAudio(blob, {
        endpoint,
        accessToken,
        language,
        contextTerms,
        cleanup,
      })
      setTranscript(res.text)
      updatePhase("done")
      onTranscript?.(res.text, res)
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Transcription failed"
      setErrorMsg(msg)
      updatePhase("error")
      onError?.(msg)
    }
  }, [accessToken, cleanup, contextTerms, endpoint, language, onError, onTranscript, updatePhase])

  const startRecording = useCallback(async () => {
    setErrorMsg(null)
    setTranscript("")
    setSeconds(0)
    try {
      micRef.current = await startMicSession()
      updatePhase("listening")
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Microphone permission denied"
      setErrorMsg(msg)
      updatePhase("error")
      onError?.(msg)
    }
  }, [onError, updatePhase])

  const onPress = useCallback(() => {
    const p = phaseRef.current
    if (p === "listening") {
      void stopAndTranscribe()
    } else if (p !== "thinking") {
      void startRecording()
    }
  }, [startRecording, stopAndTranscribe])

  // Ctrl+M / Cmd+M global shortcut
  useEffect(() => {
    if (!hotkey) return
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "m") {
        ev.preventDefault()
        onPress()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [hotkey, onPress])

  // Elapsed timer while listening
  useEffect(() => {
    if (phase !== "listening") return
    const started = Date.now()
    const id = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - started) / 1000))
    }, 250)
    return () => window.clearInterval(id)
  }, [phase])

  // Auto-start mic on mount when opened from the dashboard Ctrl+M overlay
  useEffect(() => {
    if (autoStart && phaseRef.current === "idle") {
      void startRecording()
    }
    // Only run on mount / autoStart flip
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart])

  // Cleanup active mic on unmount
  useEffect(() => {
    return () => {
      micRef.current?.cancel()
      micRef.current = null
    }
  }, [])

  // Shimmering glyph / dots canvas driven by real microphone level
  useEffect(() => {
    const card = cardRef.current
    const canvas = canvasRef.current
    if (!card || !canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    let w = 0
    let h = 0
    let dpr = 1
    const resize = () => {
      const r = card.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2.5)
      w = r.width
      h = r.height
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(card)

    let raf = 0
    let clock = 0
    let last = performance.now()
    const col = "244,244,244"

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      clock += dt

      const ph = phaseRef.current
      const targetEnv = ph === "listening" ? 1 : ph === "thinking" ? 0.28 : 0
      envRef.current += (targetEnv - envRef.current) * Math.min(1, dt * 6)

      const rawMic = ph === "listening" && micRef.current ? micRef.current.getLevel() : 0
      smoothLevelRef.current += (rawMic - smoothLevelRef.current) * Math.min(1, dt * 14)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      const env = envRef.current
      if (env < 0.008 || w === 0) return

      const base = h - 6
      const c = w * (0.52 + 0.03 * Math.sin(clock * 1.1))
      const loudness = ph === "listening" ? 0.45 + 0.85 * smoothLevelRef.current : 0.7

      const shape = (x: number) => {
        const dx = Math.abs(x - c) / (w * 0.33)
        const tri = dx < 1 ? (1 - dx) ** 1.15 : 0
        const gau = Math.exp(-(((x - c) / (w * 0.15)) ** 2))
        const ripple = 0.08 * Math.sin(clock * 10 + x * 0.035)
        return clamp01(((0.6 * tri + 0.4 * gau) + ripple) * loudness)
      }

      if (variant === "glyph") {
        const cw = 5.0
        const rh = 7.6
        const cols = Math.floor((w - 8) / cw)
        const x0 = (w - cols * cw) / 2
        const rows = 12
        if (charsRef.current.length !== cols * rows) charsRef.current = new Array(cols * rows).fill("")
        ctx.font = `500 7.8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        for (let ci = 0; ci < cols; ci++) {
          const x = x0 + (ci + 0.5) * cw
          const hp = env * 62 * shape(x)
          for (let r = 0; r < rows; r++) {
            const yc = r * rh + rh / 2
            const d = hp - yc
            if (d <= 0) continue
            const n = hn(ci, r, Math.floor(clock * 12))
            let lv = clamp01(d / (30 * Math.max(0.45, env)) + 0.25)
            if (r > 0 && n < 0.1 * (1 - lv)) continue
            lv = clamp01(lv * (0.75 + 0.4 * n))
            const idx = ci * rows + r
            if (!charsRef.current[idx] || Math.random() < 0.32) charsRef.current[idx] = pickChar(lv)
            const alpha = (0.22 + 0.78 * lv) * Math.min(1, env * 3)
            ctx.fillStyle = `rgba(${col},${alpha.toFixed(3)})`
            ctx.fillText(charsRef.current[idx], x, base - yc + 2)
          }
        }
      } else {
        const pitch = 4.8
        const cols = Math.floor((w - 8) / pitch)
        const x0 = (w - cols * pitch) / 2
        const rows = 18
        for (let ci = 0; ci < cols; ci++) {
          const x = x0 + (ci + 0.5) * pitch
          const hp = env * 62 * shape(x)
          for (let r = 0; r < rows; r++) {
            const yc = r * pitch + pitch / 2
            const d = hp - yc
            if (d <= 0) continue
            const n = hn(ci, r, Math.floor(clock * 12))
            const lv = clamp01(d / (30 * Math.max(0.45, env)) + 0.12)
            if (r > 0 && n < 0.34 * (1 - lv)) continue
            const q = clamp01(lv * (0.3 + 0.95 * n))
            const rad = 0.45 + 1.75 * q ** 1.25
            const alpha = (0.3 + 0.7 * q) * Math.min(1, env * 3)
            ctx.fillStyle = `rgba(${col},${alpha.toFixed(3)})`
            ctx.beginPath()
            ctx.arc(x, base - yc + 2, rad, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }

      if ("filter" in ctx) {
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.globalCompositeOperation = "lighter"
        ctx.globalAlpha = 0.7
        ctx.filter = `blur(${(3 * dpr).toFixed(1)}px)`
        ctx.drawImage(canvas, 0, 0)
        ctx.restore()
      }
    }

    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [variant])

  const live = phase === "listening" || phase === "thinking"
  const status = phase === "thinking" ? "thinking" : `0:${String(Math.min(59, seconds)).padStart(2, "0")}`
  const label = phase === "listening" ? "Stop dictation" : phase === "thinking" ? "Transcribing" : "Start dictation"

  const icon = (on: boolean) =>
    `absolute inset-0 grid place-items-center transition-[opacity,transform] motion-reduce:transition-none ${
      on ? "opacity-100 scale-100 duration-200 delay-[120ms]" : "opacity-0 scale-75 duration-[140ms] delay-0"
    }`

  return (
    <div
      className={`relative flex w-full items-center justify-center bg-background px-4 ${className}`}
      style={
        {
          width: "100%",
          height,
          minHeight: 168,
          "--color-background": "#0b0b0b",
          "--color-foreground": "#f4f4f4",
          "--color-muted-foreground": "#8a8a8a",
          colorScheme: "dark",
        } as CSSProperties
      }
    >
      <div
        ref={cardRef}
        className="relative w-full overflow-hidden"
        style={{
          maxWidth: 440,
          height: 136,
          color: "var(--color-foreground)",
          borderRadius: 22,
          background: "color-mix(in oklab, var(--color-foreground) 7%, var(--color-background))",
          boxShadow:
            "inset 0 1px 0 color-mix(in oklab, var(--color-foreground) 6%, transparent), 0 0 0 1px color-mix(in oklab, var(--color-foreground) 5%, transparent), 0 24px 48px -16px color-mix(in oklab, black 45%, transparent)",
        }}
      >
        <div
          className="absolute select-none"
          style={{ left: 18, top: 15, right: 92, fontSize: 14, lineHeight: "19.5px", maxHeight: 78, overflow: "hidden" }}
          aria-live="polite"
        >
          {phase === "idle" && <span className="text-muted-foreground">{placeholder}</span>}
          {phase === "listening" && <span className="text-muted-foreground">{listeningLabel}</span>}
          {phase === "thinking" && <span className="text-muted-foreground">Transcribing…</span>}
          {phase === "error" && <span style={{ color: "#f87171" }}>{errorMsg}</span>}
          {phase === "done" && (
            <p className="m-0" style={{ color: "color-mix(in oklab, var(--color-foreground) 92%, transparent)" }}>
              {transcript}
            </p>
          )}
        </div>

        <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute left-0 top-0" />

        <div
          className={`absolute flex items-center gap-[5px] text-muted-foreground transition-opacity duration-300 ${
            live ? "opacity-100" : "opacity-0"
          }`}
          style={{ right: 19, top: 15, height: 19.5, fontSize: 11, fontVariantNumeric: "tabular-nums" }}
          aria-hidden={!live}
        >
          <span
            className={`block rounded-full ${phase === "thinking" ? "gmv-pulse" : ""}`}
            style={{ background: "var(--color-foreground)", width: 5, height: 5 }}
          />
          <span>{status}</span>
        </div>

        <button
          type="button"
          onClick={onPress}
          aria-label={label}
          className="absolute grid place-items-center rounded-full outline-none transition-[background-color] duration-200 focus-visible:ring-2 focus-visible:ring-foreground/40 active:scale-95"
          style={{
            right: 14,
            bottom: 21,
            width: 41,
            height: 41,
            background: "color-mix(in oklab, var(--color-foreground) 14%, var(--color-background))",
            color: "var(--color-foreground)",
          }}
        >
          <span className={icon(!live)}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="9" y="2.5" width="6" height="12" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0" />
              <path d="M12 18v3.5" />
            </svg>
          </span>
          <span className={icon(phase === "listening")}>
            <span className="block" style={{ background: "var(--color-foreground)", width: 11, height: 11, borderRadius: 2.5 }} />
          </span>
          <span className={icon(phase === "thinking")}>
            <span className="flex gap-[3px]">
              {[0, 1, 2].map((d) => (
                <span key={d} className="block rounded-full" style={{ background: "var(--color-foreground)", width: 3.5, height: 3.5 }} />
              ))}
            </span>
          </span>
        </button>

        <style>{`
          @keyframes gmv-pulse { 0%, 100% { opacity: 1 } 50% { opacity: 0.3 } }
          .gmv-pulse { animation: gmv-pulse 1.1s ease-in-out infinite; }
          @media (prefers-reduced-motion: reduce) { .gmv-pulse { animation: none; } }
        `}</style>
      </div>
    </div>
  )
}
