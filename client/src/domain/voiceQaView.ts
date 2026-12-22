export function formatVoiceTime(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  return `${Math.floor(total / 60).toString().padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}`
}

export function voiceVolumePercent(value: number): number {
  return Math.round(Math.max(0, Math.min(value, 1)) * 100)
}
