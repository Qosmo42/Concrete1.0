import { describe, expect, it } from 'vitest'
import {
  formatBytes, formatDuration, mergeMeetings, parseMeeting, parseMeetingList, parseMeetingStatus,
} from './meeting'

const item = {
  id: 'meeting-1', project_id: 'project-1', started_at: '2026-08-08T09:00:00+08:00', ended_at: null,
  source_timezone: 'Asia/Shanghai', classification: 'L2', capture_state: 'sealed', sync_state: 'frozen',
  ingest_status: 'queued', audio_count: 1,
  latest_task: { task_id: 'task-1', task_type: 'transcribe', status: 'queued', progress: 0 },
  requires_review: false, updated_at: '2026-08-08T09:10:00Z',
}

describe('meeting client contracts', () => {
  it('parses a paginated meeting list with server states and latest task', () => {
    const result = parseMeetingList({ items: [item], next_cursor: 'opaque-cursor' })
    expect(result.items[0].audio_count).toBe(1)
    expect(result.items[0].latest_task?.status).toBe('queued')
    expect(result.next_cursor).toBe('opaque-cursor')
  })

  it('parses detailed audio metadata without inventing duration', () => {
    const result = parseMeeting({
      ...item,
      vault_id: 'vault-1', source_type: 'meeting', capture_device_id: 'device-1', client_version: '0.1.0',
      participant_refs: [], row_version: 1, created_at: '2026-08-08T09:00:00Z',
      audio_files: [{
        id: 'audio-1', meeting_id: 'meeting-1', original_filename: 'meeting.wav', content_type: 'audio/wav',
        size_bytes: 2048, duration_ms: 62_000, sha256: 'a'.repeat(64), created_at: '2026-08-08T09:01:00Z',
      }],
    })
    expect(result.audio_files[0].duration_ms).toBe(62_000)
    expect(formatBytes(result.audio_files[0].size_bytes)).toBe('2.0 KB')
    expect(formatDuration(result.audio_files[0].duration_ms)).toBe('01:02')
    expect(formatDuration(null)).toBe('未提供')
  })

  it('parses the server-owned review and task status', () => {
    const status = parseMeetingStatus({
      meeting_id: 'meeting-1', capture_state: 'sealed', sync_state: 'frozen', ingest_status: 'needs_review',
      display_status: 'needs_review', latest_task: null, requires_review: true, row_version: 2,
      updated_at: '2026-08-08T09:10:00Z',
    })
    expect(status.requires_review).toBe(true)
    expect(status.ingest_status).toBe('needs_review')
  })

  it('rejects incomplete server data and de-duplicates loaded pages', () => {
    expect(() => parseMeetingList({ items: [{}], next_cursor: null })).toThrow('id')
    const first = parseMeetingList({ items: [item], next_cursor: null }).items
    expect(mergeMeetings(first, [{ ...first[0], ingest_status: 'compiled' }])).toEqual([
      { ...first[0], ingest_status: 'compiled' },
    ])
  })
})
