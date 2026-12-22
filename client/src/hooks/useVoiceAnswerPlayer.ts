import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { controlledResourceUrl } from '../domain/controlledResource'
import { safeVoiceQaError } from '../domain/voiceQa'

type PlayerState = {
  activeTurnId: string | null
  playing: boolean
  currentTime: number
  duration: number
  error: string | null
}

const initialState: PlayerState = {
  activeTurnId: null,
  playing: false,
  currentTime: 0,
  duration: 0,
  error: null,
}

const AUTOPLAY_KEY = 'knowledge.voice-qa.autoplay.v1'

function restoreAutoplay(): boolean {
  return globalThis.localStorage?.getItem(AUTOPLAY_KEY) !== 'false'
}

/** Browser-audio facade with one controlled active response at a time. */
export function useVoiceAnswerPlayer() {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [state, setState] = useState<PlayerState>(initialState)
  const [autoplay, setAutoplayState] = useState(restoreAutoplay)

  const stop = useCallback(() => {
    const current = audio.current
    if (current) {
      current.pause()
      current.currentTime = 0
      audio.current = null
    }
    setState(initialState)
  }, [])

  useEffect(() => stop, [stop])

  const setAutoplay = useCallback((enabled: boolean) => {
    setAutoplayState(enabled)
    globalThis.localStorage?.setItem(AUTOPLAY_KEY, String(enabled))
  }, [])

  const play = useCallback(async (turnId: string, options?: { restart?: boolean }) => {
    const previous = audio.current
    if (previous && state.activeTurnId === turnId) {
      if (options?.restart) previous.currentTime = 0
      try {
        await previous.play()
        setState((current) => ({ ...current, playing: true, error: null }))
      } catch {
        setState((current) => ({ ...current, playing: false, error: '无法自动播放回答语音，请点击播放重试。' }))
      }
      return
    }
    stop()
    try {
      const audioKey = await invoke<string>('get_voice_answer_audio', { turnId })
      const url = controlledResourceUrl(audioKey, 'voice-audio')
      const next = new Audio(url)
      next.addEventListener('timeupdate', () => {
        setState((current) => current.activeTurnId === turnId ? {
          ...current,
          currentTime: next.currentTime,
          duration: Number.isFinite(next.duration) ? next.duration : 0,
        } : current)
      })
      next.addEventListener('loadedmetadata', () => {
        setState((current) => current.activeTurnId === turnId ? {
          ...current,
          duration: Number.isFinite(next.duration) ? next.duration : 0,
        } : current)
      })
      next.addEventListener('ended', () => {
        setState((current) => current.activeTurnId === turnId ? { ...current, playing: false, currentTime: 0 } : current)
      })
      next.addEventListener('error', () => {
        setState((current) => current.activeTurnId === turnId ? { ...current, playing: false, error: '回答语音播放失败，可稍后手动重试。' } : current)
      })
      next.preload = 'auto'
      audio.current = next
      setState({ activeTurnId: turnId, playing: false, currentTime: 0, duration: 0, error: null })
      next.load()
      try {
        await next.play()
        setState((current) => ({ ...current, playing: true, error: null }))
      } catch {
        setState((current) => ({
          ...current,
          playing: false,
          error: '自动播放被系统阻止，请点击“继续播放”。',
        }))
      }
    } catch (reason) {
      setState({ ...initialState, activeTurnId: turnId, error: safeVoiceQaError(reason) })
    }
  }, [state.activeTurnId, stop])

  const pause = useCallback(() => {
    audio.current?.pause()
    setState((current) => ({ ...current, playing: false }))
  }, [])

  return { ...state, autoplay, setAutoplay, play, pause, stop }
}
