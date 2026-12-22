export interface TranscribeSegment {
  id: number
  start: number
  end: number
  text: string
}

export interface TranscribeResponse {
  text: string
  raw_text: string
  language: string
  language_probability: number
  duration: number
  inference_ms: number
  cleanup_applied: boolean
  cleanup_ms: number
  cleanup_model: string | null
  cleanup_skipped_reason: string | null
  model: string
  device: string
  compute_type: string
  segments: TranscribeSegment[]
}

export interface TranscribeOptions {
  /** Base URL of the transcriber service or Gateway prefix, e.g. "http://localhost:8090" or "/api/speech". */
  endpoint?: string
  /** Optional Bearer token when calling through the BuildWise Gateway. */
  accessToken?: string
  /** ISO language code ("fr", "en") or omit / "auto" for auto-detect. */
  language?: string
  /** Active BuildWise entity names (project, worker, supplier) to bias Whisper + LLM cleanup. */
  contextTerms?: string[]
  /** Override server default for Stage-2 Anthropic spelling cleanup. */
  cleanup?: boolean
  signal?: AbortSignal
}

export async function transcribeAudio(blob: Blob, options: TranscribeOptions = {}): Promise<TranscribeResponse> {
  const base = (options.endpoint ?? "http://localhost:8090").replace(/\/$/, "")
  const form = new FormData()
  const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm"
  form.append("file", blob, `dictation.${ext}`)

  if (options.language) form.append("language", options.language)
  if (options.contextTerms?.length) form.append("context_terms", JSON.stringify(options.contextTerms))
  if (typeof options.cleanup === "boolean") form.append("cleanup", String(options.cleanup))

  const headers: Record<string, string> = {}
  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`

  const res = await fetch(`${base}/transcribe`, {
    method: "POST",
    headers,
    body: form,
    signal: options.signal,
  })

  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const err = (await res.json()) as { detail?: string }
      if (err.detail) detail = err.detail
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(detail)
  }

  return (await res.json()) as TranscribeResponse
}

export interface MicSession {
  /** Returns normalized real-time microphone RMS amplitude in [0, 1]. */
  getLevel: () => number
  /** Stops recording, releases the mic track, and resolves to the recorded audio Blob. */
  stop: () => Promise<Blob>
  /** Aborts recording immediately without returning audio. */
  cancel: () => void
}

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"]
  return candidates.find((t) => MediaRecorder.isTypeSupported(t))
}

/**
 * Starts browser microphone capture with a Web Audio AnalyserNode for real-time
 * volume metering (drives the GlyphMoundVoiceInput mound amplitude).
 */
export async function startMicSession(): Promise<MicSession> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const audioCtx = new AudioContext()
  const source = audioCtx.createMediaStreamSource(stream)
  const analyser = audioCtx.createAnalyser()
  analyser.fftSize = 256
  source.connect(analyser)
  const samples = new Uint8Array(analyser.fftSize)

  const mimeType = pickSupportedMimeType()
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data)
  }

  const cleanup = () => {
    stream.getTracks().forEach((t) => t.stop())
    void audioCtx.close().catch(() => {})
  }

  recorder.start()

  return {
    getLevel: () => {
      analyser.getByteTimeDomainData(samples)
      let sumSq = 0
      for (let i = 0; i < samples.length; i++) {
        const centered = (samples[i] - 128) / 128
        sumSq += centered * centered
      }
      const rms = Math.sqrt(sumSq / samples.length)
      // Boost normal speech RMS (~0.02-0.25) into a lively [0, 1] visual range
      return Math.min(1, rms * 5.2)
    },
    stop: () =>
      new Promise<Blob>((resolve, reject) => {
        recorder.onerror = () => {
          cleanup()
          reject(new Error("Microphone recording error"))
        }
        recorder.onstop = () => {
          cleanup()
          resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" }))
        }
        if (recorder.state !== "inactive") recorder.stop()
        else {
          cleanup()
          resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" }))
        }
      }),
    cancel: () => {
      recorder.onstop = null
      if (recorder.state !== "inactive") recorder.stop()
      cleanup()
    },
  }
}
