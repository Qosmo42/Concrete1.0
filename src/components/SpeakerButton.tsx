type Props = {
  label: string
  speaking?: boolean
  onSpeak: () => void
}

export function SpeakerButton({ label, speaking = false, onSpeak }: Props) {
  return (
    <button
      type="button"
      aria-label={`Hear ${label}`}
      aria-pressed={speaking}
      onClick={(event) => {
        event.stopPropagation()
        onSpeak()
      }}
      className={`absolute right-2 top-2 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-white text-2xl shadow-md ring-2 ${
        speaking ? 'speaker-speaking ring-[#2F80ED]' : 'ring-[#1F2A44]/10'
      }`}
    >
      {speaking ? '🔉' : '🔊'}
    </button>
  )
}
