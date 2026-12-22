import { describe, expect, it, vi } from 'vitest'
import { recordingAudioUrl } from './recording'

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (path: string, protocol: string) => (
    `http://${protocol}.localhost/${encodeURIComponent(path)}`
  ),
}))

describe('controlled recording audio URLs', () => {
  it('uses an opaque idempotency key instead of a local file path', () => {
    expect(
      recordingAudioUrl({
        idempotency_key: 'audio-upload-123e4567-e89b-12d3-a456-426614174000',
      }),
    ).toBe(
      'http://recording-audio.localhost/audio-upload-123e4567-e89b-12d3-a456-426614174000',
    )
  })
})
