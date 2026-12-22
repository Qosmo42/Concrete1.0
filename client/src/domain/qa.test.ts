import { describe, expect, it } from 'vitest'
import {
  citationTranscriptPath,
  parseQaResult,
  similarityPercent,
} from './qa'

const response = {
  answer: '会议决定先完成真实索引。',
  citations: [{
    knowledge_index_id: 'index-1', knowledge_object_id: 'object-1',
    meeting_id: 'meeting/1', candidate_id: 'candidate-1', segment_id: 'segment 1', similarity: 0.876,
  }],
  confidence: 0.65, insufficient_evidence: false, needs_confirmation: true,
  warnings: ['需要确认'], mode: 'model', generated_at: '2026-08-05T00:00:00Z',
}

describe('knowledge QA client contract', () => {
  it('parses a real answer and similarity percentage', () => {
    const result = parseQaResult(response)
    expect(result.answer).toBe('会议决定先完成真实索引。')
    expect(similarityPercent(result.citations[0].similarity)).toBe('87.6%')
  })

  it('does not invent an answer when the server reports insufficient evidence', () => {
    const result = parseQaResult({ ...response, answer: '', citations: [], confidence: 0, insufficient_evidence: true })
    expect(result.insufficient_evidence).toBe(true)
    expect(result.answer).toBe('')
    expect(result.citations).toEqual([])
  })

  it('builds an encoded transcript source locator', () => {
    const citation = parseQaResult(response).citations[0]
    expect(citationTranscriptPath(citation)).toBe('/meetings/meeting%2F1/transcript?segment_id=segment%201')
  })

})
