import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { safeVoiceQaError, type VoiceRecordingResult, type VoiceRecordingStatus } from '../domain/voiceQa'

export type Microphone = { id: string; name: string; is_default: boolean }

const idleStatus: VoiceRecordingStatus = {
  recording: false,
  duration_ms: 0,
  volume: 0,
  max_duration_seconds: 60,
}

export function useVoiceQuestionRecorder() {
  const [devices, setDevices] = useState<Microphone[]>([])
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [status, setStatus] = useState<VoiceRecordingStatus>(idleStatus)
  const [busy, setBusy] = useState(false)
  const interval = useRef<number | null>(null)

  const stopMeter = useCallback(() => {
    if (interval.current !== null) window.clearInterval(interval.current)
    interval.current = null
  }, [])

  const refreshDevices = useCallback(async () => {
    const next = await invoke<Microphone[]>('list_audio_devices')
    setDevices(next)
    setDeviceId((current) => current ?? next.find((device) => device.is_default)?.id ?? next[0]?.id ?? null)
  }, [])

  const readStatus = useCallback(async () => {
    const next = await invoke<VoiceRecordingStatus>('get_voice_question_recording_status')
    setStatus(next)
    if (next.duration_ms >= next.max_duration_seconds * 1000) stopMeter()
    return next
  }, [stopMeter])

  useEffect(() => {
    void refreshDevices().catch(() => undefined)
    return stopMeter
  }, [refreshDevices, stopMeter])

  const start = useCallback(async (sessionId: string, turnId: string) => {
    if (busy || status.recording) return
    if (devices.length === 0) throw new Error('未检测到可用麦克风，请连接设备并检查权限。')
    setBusy(true)
    try {
      await invoke('start_voice_question_recording', { sessionId, turnId, deviceId })
      await readStatus()
      interval.current = window.setInterval(() => void readStatus().catch(() => undefined), 200)
    } catch (reason) {
      throw new Error(safeVoiceQaError(reason))
    } finally {
      setBusy(false)
    }
  }, [busy, deviceId, devices.length, readStatus, status.recording])

  const stop = useCallback(async (): Promise<VoiceRecordingResult> => {
    if (busy) throw new Error('正在处理上一项录音操作。')
    setBusy(true)
    try {
      const result = await invoke<VoiceRecordingResult>('stop_voice_question_recording')
      stopMeter()
      setStatus(idleStatus)
      return result
    } catch (reason) {
      throw new Error(safeVoiceQaError(reason))
    } finally {
      setBusy(false)
    }
  }, [busy, stopMeter])

  const cancel = useCallback(async () => {
    if (busy || !status.recording) return
    setBusy(true)
    try {
      await invoke('cancel_voice_question_recording')
      stopMeter()
      setStatus(idleStatus)
    } catch (reason) {
      throw new Error(safeVoiceQaError(reason))
    } finally {
      setBusy(false)
    }
  }, [busy, status.recording, stopMeter])

  return { devices, deviceId, setDeviceId, status, busy, refreshDevices, start, stop, cancel }
}
