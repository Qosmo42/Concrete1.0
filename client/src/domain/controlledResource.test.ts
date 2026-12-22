import { describe, expect, it, vi } from 'vitest'
import { controlledResourceUrl } from './controlledResource'

const id = '123e4567-e89b-42d3-a456-426614174000'

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (path: string, protocol: string) => (
    `http://${protocol}.localhost/${encodeURIComponent(path)}`
  ),
}))

describe('controlled resource URLs', () => {
  it('uses the WebView2-compatible Windows origin for voice answers', () => {
    expect(controlledResourceUrl(id, 'voice-audio')).toBe(
      `http://voice-audio.localhost/${id}`,
    )
  })

  it('supports recording and export protocols without exposing paths', () => {
    expect(controlledResourceUrl(`audio-upload-${id}`, 'recording-audio')).toBe(
      `http://recording-audio.localhost/audio-upload-${id}`,
    )
    expect(controlledResourceUrl(id, 'secure-export')).toBe(
      `http://secure-export.localhost/${id}`,
    )
    expect(() => controlledResourceUrl('../private.wav', 'voice-audio')).toThrow('受控资源标识无效')
  })
})
