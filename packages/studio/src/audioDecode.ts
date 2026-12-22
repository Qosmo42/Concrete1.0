export interface DecodedAudio {
  waveform: number[]
  durationSec: number
  sourceUrl: string
}

export async function decodeAudioFile(file: File): Promise<DecodedAudio> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new AudioCtx()
  try {
    const arrayBuffer = await file.arrayBuffer()
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer)
    const channel = audioBuffer.getChannelData(0)
    const samples = 200
    const blockSize = Math.max(1, Math.floor(channel.length / samples))
    const waveform: number[] = []
    for (let i = 0; i < samples; i++) {
      let peak = 0
      for (let j = 0; j < blockSize; j++) {
        const value = Math.abs(channel[i * blockSize + j] || 0)
        if (value > peak) peak = value
      }
      waveform.push(peak)
    }
    return { waveform, durationSec: audioBuffer.duration, sourceUrl: URL.createObjectURL(file) }
  } finally {
    void ctx.close()
  }
}

export function formatTime(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}
