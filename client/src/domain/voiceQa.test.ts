import { describe, expect, it } from 'vitest'
import {
  clearVoiceQaRecovery,
  isVoiceTurnTerminal,
  mergeVoiceTurns,
  parseVoiceQaSession,
  parseVoiceQaTurn,
  restoreVoiceQaRecovery,
  saveVoiceQaRecovery,
  voicePollDelay,
  type VoiceQaTurn,
} from './voiceQa'

const ids = {
  session: '11111111-1111-4111-8111-111111111111',
  turn: '22222222-2222-4222-8222-222222222222',
  index: '33333333-3333-4333-8333-333333333333',
  object: '44444444-4444-4444-8444-444444444444',
  meeting: '55555555-5555-4555-8555-555555555555',
  candidate: '66666666-6666-4666-8666-666666666666',
  segment: '77777777-7777-4777-8777-777777777777',
}

function turn(overrides: Partial<VoiceQaTurn> = {}): VoiceQaTurn {
  return {
    id: ids.turn,
    session_id: ids.session,
    sequence: 1,
    status: 'transcribing',
    question_audio_sha256: 'a'.repeat(64),
    question_duration_ms: 800,
    asr_provider: null,
    asr_model: null,
    qa_mode: null,
    citation_count: 0,
    citations: [],
    answer_audio_sha256: null,
    answer_duration_ms: null,
    answer_content_type: null,
    tts_provider: null,
    tts_model: null,
    tts_voice: null,
    error_code: null,
    retryable: false,
    created_at: '2026-08-13T00:00:00Z',
    completed_at: null,
    ...overrides,
  }
}

describe('voice QA contracts', () => {
  it('parses the server-owned status and citations without answer plaintext', () => {
    const parsed = parseVoiceQaTurn({
      ...turn({ status: 'succeeded', citation_count: 1, answer_audio_sha256: 'b'.repeat(64) }),
      citations: [{
        knowledge_index_id: ids.index,
        knowledge_object_id: ids.object,
        meeting_id: ids.meeting,
        candidate_id: ids.candidate,
        segment_id: ids.segment,
        similarity: 0.91,
      }],
    })
    expect(parsed.status).toBe('succeeded')
    expect(parsed.citations).toHaveLength(1)
    expect(JSON.stringify(parsed)).not.toContain('回答正文')
  })

  it('uses bounded exponential polling and stops at terminal states', () => {
    expect([0, 1, 2, 3, 9].map(voicePollDelay)).toEqual([1000, 2000, 4000, 8000, 8000])
    expect(isVoiceTurnTerminal('succeeded')).toBe(true)
    expect(isVoiceTurnTerminal('failed')).toBe(true)
    expect(isVoiceTurnTerminal('transcribing')).toBe(false)
  })

  it('deduplicates updates and keeps only the five server-supported recent turns', () => {
    const initial = Array.from({ length: 6 }, (_, index) => turn({
      id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      sequence: index + 1,
    }))
    const merged = mergeVoiceTurns(initial, turn({ id: initial[5].id, sequence: 6, status: 'succeeded' }))
    expect(merged).toHaveLength(5)
    expect(merged.some((item) => item.id === initial[5].id && item.status === 'succeeded')).toBe(true)
  })

  it('persists only opaque identifiers for restart recovery', () => {
    const storage = new Map<string, string>()
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
      },
    })
    saveVoiceQaRecovery({ sessionId: ids.session, turnIds: [ids.turn] })
    expect(restoreVoiceQaRecovery()).toEqual({ sessionId: ids.session, turnIds: [ids.turn] })
    expect([...storage.values()].join()).not.toContain('回答')
    clearVoiceQaRecovery()
    expect(restoreVoiceQaRecovery()).toBeNull()
  })

  it('rejects a malformed server session rather than guessing a state', () => {
    expect(() => parseVoiceQaSession({ id: ids.session, status: 'running', recent_turns: [] })).toThrow('状态')
  })
})
