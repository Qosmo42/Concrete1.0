import { voiceLifecycleLabel, type VoiceQaDisplayStatus } from '../../domain/voiceQa'

export function VoiceQaLifecycle({ status }: { status: VoiceQaDisplayStatus }) {
  return <span className={`voice-qa-lifecycle lifecycle-${status}`}>{voiceLifecycleLabel(status)}</span>
}
