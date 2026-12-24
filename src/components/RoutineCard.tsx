import { CATEGORY_COLORS, getCard, iconSrc } from '../data/catalog'
import { SpeakerButton } from './SpeakerButton'
import { StarIcon } from './StarIcon'

type Props = {
  itemId: string
  cardKey: string
  done: boolean
  mamaEdit: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  celebrate: boolean
  speaking: boolean
  onToggle: () => void
  onSpeak: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
}

export function RoutineCard({
  cardKey,
  done,
  mamaEdit,
  canMoveUp,
  canMoveDown,
  celebrate,
  speaking,
  onToggle,
  onSpeak,
  onMoveUp,
  onMoveDown,
  onRemove,
}: Props) {
  const card = getCard(cardKey)
  const color = CATEGORY_COLORS[card.category]

  return (
    <article
      className={`relative rounded-[28px] bg-white shadow-[0_10px_24px_rgba(31,42,68,0.08)] ${
        done ? 'opacity-95' : ''
      }`}
      style={{ border: `6px solid ${color}` }}
    >
      <button
        type="button"
        onClick={mamaEdit ? undefined : onToggle}
        className="flex min-h-[180px] w-full flex-col items-center px-3 pb-4 pt-4 text-center sm:min-h-[220px] sm:pt-5"
        aria-pressed={done}
        aria-label={done ? `${card.title}, done` : card.title}
      >
        <img
          src={iconSrc(card.icon)}
          alt=""
          className="h-28 w-28 rounded-2xl object-cover sm:h-36 sm:w-36"
        />
        <h3 className="mt-3 text-xl font-extrabold leading-tight text-[#1F2A44] sm:text-2xl">{card.title}</h3>
        {done && !mamaEdit ? (
          <span className="mt-1 text-lg font-black text-[#C98A00]">Done!</span>
        ) : null}
      </button>
      {done && !mamaEdit ? (
        <span className={`absolute left-3 top-3 ${celebrate ? 'star-pop' : ''}`}>
          <StarIcon className="h-10 w-10" />
        </span>
      ) : null}
      <SpeakerButton label={card.title} speaking={speaking} onSpeak={onSpeak} />
      {done && !mamaEdit ? (
        <div className="pointer-events-none absolute inset-0 rounded-[22px] bg-[#FFC20E]/10" />
      ) : null}
      {mamaEdit ? (
        <div className="grid grid-cols-3 gap-2 border-t border-[#1F2A44]/10 bg-[#FFF6EB] p-2">
          <button
            type="button"
            disabled={!canMoveUp}
            onClick={onMoveUp}
            className="min-h-12 rounded-2xl bg-white text-lg font-extrabold disabled:opacity-40"
          >
            Up
          </button>
          <button
            type="button"
            disabled={!canMoveDown}
            onClick={onMoveDown}
            className="min-h-12 rounded-2xl bg-white text-lg font-extrabold disabled:opacity-40"
          >
            Down
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="min-h-12 rounded-2xl bg-[#FDECEC] text-lg font-extrabold text-[#B42318]"
          >
            Remove
          </button>
        </div>
      ) : null}
    </article>
  )
}
