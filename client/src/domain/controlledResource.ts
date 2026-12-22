import { convertFileSrc } from '@tauri-apps/api/core'

export type ControlledResourceProtocol =
  | 'voice-audio'
  | 'recording-audio'
  | 'secure-export'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const RECORDING_KEY_PATTERN = /^audio-upload-[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** Build a platform-specific WebView URL without exposing arbitrary file paths. */
export function controlledResourceUrl(
  opaqueKey: string,
  protocol: ControlledResourceProtocol,
): string {
  const valid = protocol === 'recording-audio'
    ? RECORDING_KEY_PATTERN.test(opaqueKey)
    : UUID_PATTERN.test(opaqueKey)
  if (!valid) throw new Error('受控资源标识无效')
  return convertFileSrc(opaqueKey, protocol)
}
