import { Link } from 'react-router-dom'
import { citationTranscriptPath, similarityPercent } from '../../domain/qa'
import { voiceLifecycleLabel, type VoiceQaTurn } from '../../domain/voiceQa'
import { VoiceAnswerPlayer } from './VoiceAnswerPlayer'

type Props = {
  turns: VoiceQaTurn[]
  activeTurnId: string | null
  playing: boolean
  currentTime: number
  duration: number
  playerError: string | null
  onPlay: (turnId: string, restart?: boolean) => void
  onPause: () => void
  onStopForNavigation: () => void
  onRetry: (turnId: string) => void
  onCancel: (turnId: string) => void
}

export function VoiceQaHistory({ turns, activeTurnId, playing, currentTime, duration, playerError, onPlay, onPause, onStopForNavigation, onRetry, onCancel }: Props) {
  if (turns.length === 0) return <div className="empty-state">还没有语音问答轮次。录制后会由服务端显示真实处理状态。</div>
  return (
    <section className="voice-qa-history">
      <h2>最近语音对话</h2>
      {[...turns].reverse().map((turn) => (
        <article className="voice-qa-turn-card" key={turn.id}>
          <header>
            <strong>语音问题</strong>
            <span className={`voice-qa-lifecycle lifecycle-${turn.status}`}>{voiceLifecycleLabel(turn.status)}</span>
          </header>
          <p>问题录音：{Math.ceil(turn.question_duration_ms / 1000)} 秒</p>
          {turn.status === 'succeeded' && turn.citation_count === 0 ? (
            <div className="empty-state">当前正式知识中没有足够可靠的证据；系统未展示推测性答案。</div>
          ) : turn.citation_count > 0 && (
            <>
              <p>引用 {turn.citation_count} 条</p>
              {turn.answer_audio_sha256 && (
                <VoiceAnswerPlayer
                  active={activeTurnId === turn.id}
                  playing={activeTurnId === turn.id && playing}
                  currentTime={activeTurnId === turn.id ? currentTime : 0}
                  duration={activeTurnId === turn.id ? duration : 0}
                  error={activeTurnId === turn.id ? playerError : null}
                  onPlay={() => onPlay(turn.id)}
                  onPause={onPause}
                  onRestart={() => onPlay(turn.id, true)}
                />
              )}
              {turn.citations.map((citation) => (
                <Link
                  className="voice-citation-link"
                  key={citation.knowledge_index_id}
                  to={citationTranscriptPath(citation)}
                  onClick={onStopForNavigation}
                >
                  打开引用分段（相似度 {similarityPercent(citation.similarity)}）
                </Link>
              ))}
            </>
          )}
          {turn.error_code && <p className="voice-turn-error">处理失败：{turn.error_code}</p>}
          <footer>
            {turn.retryable && <button type="button" onClick={() => onRetry(turn.id)}>重试处理</button>}
            {['recorded', 'transcribing', 'searching', 'answering', 'synthesizing'].includes(turn.status) && (
              <button className="danger-button" type="button" onClick={() => onCancel(turn.id)}>取消处理</button>
            )}
          </footer>
        </article>
      ))}
    </section>
  )
}
