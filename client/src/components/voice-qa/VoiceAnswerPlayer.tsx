import { formatVoiceTime } from '../../domain/voiceQaView'

type Props = {
  active: boolean
  playing: boolean
  currentTime: number
  duration: number
  error: string | null
  onPlay: () => void
  onPause: () => void
  onRestart: () => void
}

export function VoiceAnswerPlayer({ active, playing, currentTime, duration, error, onPlay, onPause, onRestart }: Props) {
  return (
    <div className="voice-answer-player">
      <div className="voice-player-controls">
        {playing ? (
          <button type="button" onClick={onPause}>暂停回答</button>
        ) : (
          <button type="button" onClick={onPlay}>{active ? '继续播放' : '播放回答语音'}</button>
        )}
        <button type="button" disabled={!active} onClick={onRestart}>从头播放</button>
      </div>
      <span>{formatVoiceTime(currentTime)} / {formatVoiceTime(duration)}</span>
      {error && <span className="voice-player-error">{error}</span>}
    </div>
  )
}
