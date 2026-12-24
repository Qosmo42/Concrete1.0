import { useMemo, useState } from 'react'
import { RoutineCard } from '../components/RoutineCard'
import { StarIcon } from '../components/StarIcon'
import { CATEGORY_LABELS, CATEGORY_ORDER, ICON_LIBRARY, getCard, iconSrc } from '../data/catalog'
import { DAYS } from '../data/days'
import { PRESET_LABELS } from '../data/routines'
import { useAppState } from '../state/AppState'
import type { CategoryId, PresetId } from '../types'

export function RoutineView() {
  const {
    state,
    mamaEdit,
    setMamaEdit,
    setDay,
    setPreset,
    completedIds,
    toggleCard,
    resetDay,
    moveCard,
    removeCard,
    addCard,
    resetRoutine,
    speakText,
    praise,
    speakingPhrase,
  } = useAppState()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerCategory, setPickerCategory] = useState<CategoryId | 'all'>('all')
  const [celebrateId, setCelebrateId] = useState<string | null>(null)

  const cards = state.routines[state.preset]
  const doneCount = cards.filter((item) => completedIds.includes(item.id)).length

  const library = useMemo(() => {
    if (pickerCategory === 'all') return ICON_LIBRARY
    return ICON_LIBRARY.filter((card) => card.category === pickerCategory)
  }, [pickerCategory])

  return (
    <div className="space-y-5">
      <section className="rounded-[32px] bg-white p-3 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <img src={iconSrc('wave')} alt="Ski waving" className="h-12 w-12 rounded-2xl object-cover sm:h-16 sm:w-16" />
          <div>
            <p className="text-base font-bold text-[#5B6785] sm:text-lg">Ski & Mama</p>
            <h1 className="text-3xl font-black sm:text-4xl">Today is</h1>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-4 sm:grid-cols-4 lg:grid-cols-7">
          {DAYS.map((day) => {
            const selected = state.selectedDay === day.name
            return (
              <button
                key={day.name}
                type="button"
                onClick={() => setDay(day.name)}
                className={`min-h-12 rounded-2xl px-2 text-base font-black shadow-sm sm:min-h-14 sm:px-3 sm:text-lg ${selected ? 'ring-4 ring-[#1F2A44]' : ''}`}
                style={{ background: day.color, color: day.text }}
              >
                {day.name}
              </button>
            )
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-[32px] bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(PRESET_LABELS) as PresetId[]).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setPreset(preset)}
              className={`min-h-14 rounded-2xl px-3 text-base font-black sm:text-lg ${
                state.preset === preset ? 'bg-[#1F2A44] text-white' : 'bg-[#FFF1DE] text-[#1F2A44]'
              }`}
            >
              {PRESET_LABELS[preset]}
            </button>
          ))}
        </div>
        <div className="hidden max-w-full flex-wrap items-center gap-1 sm:flex">
          {cards.map((item) => (
            <StarIcon
              key={item.id}
              className={`h-6 w-6 ${completedIds.includes(item.id) ? '' : 'opacity-25'}`}
            />
          ))}
          <span className="sr-only">{doneCount} cards finished</span>
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[28px] bg-[#FFF1DE] px-4 py-3">
        <label className="flex min-h-12 items-center gap-3 text-lg font-extrabold">
          <span>Mama Edit</span>
          <button
            type="button"
            role="switch"
            aria-checked={mamaEdit}
            onClick={() => setMamaEdit(!mamaEdit)}
            className={`relative h-10 w-20 rounded-full transition ${mamaEdit ? 'bg-[#2FA84F]' : 'bg-[#C5CDD8]'}`}
          >
            <span
              className={`absolute top-1 h-8 w-8 rounded-full bg-white shadow ${mamaEdit ? 'left-11' : 'left-1'}`}
            />
          </button>
        </label>
        {mamaEdit ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="min-h-12 rounded-2xl bg-[#1F2A44] px-4 text-lg font-black text-white"
            >
              Add card
            </button>
            <button
              type="button"
              onClick={resetDay}
              className="min-h-12 rounded-2xl bg-white px-4 text-lg font-black"
            >
              Reset the day
            </button>
            <button
              type="button"
              onClick={resetRoutine}
              className="min-h-12 rounded-2xl bg-white px-4 text-lg font-black"
            >
              Reset this schedule
            </button>
          </div>
        ) : (
          <p className="text-base font-bold text-[#5B6785]">Tap a card when it is finished.</p>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {cards.map((item, index) => {
          const card = getCard(item.key)
          const done = completedIds.includes(item.id)
          return (
            <RoutineCard
              key={item.id}
              itemId={item.id}
              cardKey={item.key}
              done={done}
              mamaEdit={mamaEdit}
              canMoveUp={index > 0}
              canMoveDown={index < cards.length - 1}
              celebrate={celebrateId === item.id}
              speaking={speakingPhrase === card.phrase}
              onToggle={() => {
                const willComplete = !done
                toggleCard(item.id)
                if (willComplete) {
                  setCelebrateId(item.id)
                  praise()
                }
              }}
              onSpeak={() => speakText(card.phrase)}
              onMoveUp={() => moveCard(item.id, -1)}
              onMoveDown={() => moveCard(item.id, 1)}
              onRemove={() => removeCard(item.id)}
            />
          )
        })}
      </section>

      {pickerOpen ? (
        <div className="app-modal fixed inset-0 z-40 flex items-end justify-center bg-[#1F2A44]/40 sm:items-center">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-[32px] bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-[#1F2A44]/10 p-4">
              <h2 className="text-2xl font-black">Add a card</h2>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="min-h-12 rounded-2xl bg-[#FFF1DE] px-4 text-lg font-black"
              >
                Close
              </button>
            </div>
            <div className="flex gap-2 overflow-x-auto p-4">
              <button
                type="button"
                onClick={() => setPickerCategory('all')}
                className={`min-h-12 shrink-0 rounded-2xl px-4 font-black ${
                  pickerCategory === 'all' ? 'bg-[#1F2A44] text-white' : 'bg-[#FFF1DE]'
                }`}
              >
                All
              </button>
              {CATEGORY_ORDER.map((category) => (
                <button
                  key={category}
                  type="button"
                  onClick={() => setPickerCategory(category)}
                  className={`min-h-12 shrink-0 rounded-2xl px-4 font-black ${
                    pickerCategory === category ? 'bg-[#1F2A44] text-white' : 'bg-[#FFF1DE]'
                  }`}
                >
                  {CATEGORY_LABELS[category]}
                </button>
              ))}
            </div>
            <div className="grid max-h-[60vh] grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-3 md:grid-cols-4">
              {library.map((card) => (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => {
                    addCard(card.key)
                    setPickerOpen(false)
                  }}
                  className="rounded-[24px] border-4 bg-white p-3 text-center"
                  style={{ borderColor: '#E7D3BE' }}
                >
                  <img src={iconSrc(card.icon)} alt="" className="mx-auto h-24 w-24 rounded-2xl object-cover" />
                  <span className="mt-2 block text-base font-extrabold">{card.title}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
