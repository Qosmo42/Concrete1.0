import { useEffect, useState } from 'react'
import type { VoiceRecordingResult } from '../../domain/voiceQa'
import { useVoiceQuestionRecorder } from '../../hooks/useVoiceQuestionRecorder'
import { formatVoiceTime } from '../../domain/voiceQaView'

type Props = {
  sessionId: string | null
  sessionEnded: boolean
  onRecorded: (recording: VoiceRecordingResult) => Promise<void>
  onError: (message: string) => void
}

export function VoiceQuestionPanel({ sessionId, sessionEnded, onRecorded, onError }: Props) {
  const recorder = useVoiceQuestionRecorder()
  const [turnId, setTurnId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const cannotRecord = sessionEnded || recorder.busy || submitting

  async function start() {
    if (!sessionId || cannotRecord) return
    const nextTurnId = crypto.randomUUID()
    try {
      await recorder.start(sessionId, nextTurnId)
      setTurnId(nextTurnId)
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : '无法开始录音。')
    }
  }

  async function stop() {
    if (!turnId || submitting) return
    setSubmitting(true)
    try {
      const result = await recorder.stop()
      await onRecorded(result)
      setTurnId(null)
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : '无法完成录音。')
    } finally {
      setSubmitting(false)
    }
  }

  async function cancel() {
    try {
      await recorder.cancel()
      setTurnId(null)
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : '无法取消录音。')
    }
  }

  useEffect(() => {
    if (!turnId) return
    if (recorder.status.duration_ms < recorder.status.max_duration_seconds * 1000) return
    void stop()
  }, [recorder.status.duration_ms, recorder.status.max_duration_seconds, recorder.status.recording, turnId])

  return (
    <section className="voice-question-panel">
      <div className="voice-panel-heading">
        <div>
          <h2>语音提问</h2>
          <p>问题音频仅保存到受控语音问答目录，不会混入会议录音历史。</p>
        </div>
        <button type="button" disabled={recorder.busy} onClick={() => void recorder.refreshDevices().catch((reason: unknown) => onError(String(reason)))}>刷新设备</button>
      </div>
      <label className="voice-device-picker">
        输入麦克风
        <select
          value={recorder.deviceId ?? ''}
          disabled={recorder.status.recording || recorder.busy || recorder.devices.length === 0}
          onChange={(event) => recorder.setDeviceId(event.target.value || null)}
        >
          {recorder.devices.length === 0 ? <option value="">未检测到设备</option> : recorder.devices.map((device) => (
            <option key={device.id} value={device.id}>{device.name}{device.is_default ? '（系统默认）' : ''}</option>
          ))}
        </select>
      </label>
      <div className="voice-recording-meter" aria-live="polite">
        <strong>{recorder.status.recording ? '正在录制语音问题' : '麦克风待命'}</strong>
        <span>{formatVoiceTime(recorder.status.duration_ms / 1000)} / 01:00</span>
        <progress aria-label="音量状态" max="1" value={recorder.status.volume} />
      </div>
      <div className="voice-recording-actions">
        {!recorder.status.recording ? (
          <button className="primary-button" type="button" disabled={!sessionId || cannotRecord || recorder.devices.length === 0} onClick={() => void start()}>
            开始提问
          </button>
        ) : (
          <>
            <button className="primary-button" type="button" disabled={cannotRecord} onClick={() => void stop()}>
              {submitting ? '正在提交…' : '结束提问'}
            </button>
            <button className="danger-button" type="button" disabled={recorder.busy || submitting} onClick={() => void cancel()}>
              取消录音
            </button>
          </>
        )}
      </div>
      {sessionEnded && <p className="hint-text">该会话已结束。如需继续语音提问，请新建会话。</p>}
    </section>
  )
}
