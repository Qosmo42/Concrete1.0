import { useCallback, useEffect, useRef, useState } from 'react'
import { createSoloPlayer, type SoloNoteSequence } from '../lib/soloAudio'
import type { GeneratedSolo } from '../lib/theory/solo'

export function useSoloPlayer() {
  const playerRef = useRef<ReturnType<typeof createSoloPlayer> | null>(null)
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)

  const clearAutoStop = useCallback(() => {
    if (autoStopRef.current !== null) {
      clearTimeout(autoStopRef.current)
      autoStopRef.current = null
    }
  }, [])

  const playSolo = useCallback((solo: GeneratedSolo, tempo: number) => {
    if (!playerRef.current) {
      playerRef.current = createSoloPlayer()
    }

    const sequences: SoloNoteSequence[] = solo.notes.map((n) => ({
      semitone: n.semitone,
      octave: n.octave,
      duration: n.duration,
      delay: n.delay,
    }))

    playerRef.current.play(sequences, tempo)
    setIsPlaying(true)

    // Flip the UI back to "stopped" when the last note's tail has rung out.
    clearAutoStop()
    const lastNote = solo.notes.at(-1)
    const totalSeconds = lastNote
      ? (lastNote.delay + lastNote.duration) * (60 / tempo) + 0.5
      : 0
    autoStopRef.current = setTimeout(() => {
      autoStopRef.current = null
      setIsPlaying(false)
    }, totalSeconds * 1000)
  }, [clearAutoStop])

  const stop = useCallback(() => {
    clearAutoStop()
    playerRef.current?.stop()
    setIsPlaying(false)
  }, [clearAutoStop])

  useEffect(() => {
    return () => {
      clearAutoStop()
      playerRef.current?.dispose()
    }
  }, [clearAutoStop])

  return { playSolo, stop, isPlaying }
}
