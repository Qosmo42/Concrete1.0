import { SpeakerButton } from '../components/SpeakerButton'
import { StarIcon } from '../components/StarIcon'
import { iconSrc } from '../data/catalog'
import { ASKING_CARDS, FEELING_CARDS, READ_ALOUD_PHRASES } from '../data/talk'
import { useAppState } from '../state/AppState'

function TalkCard({
  icon,
  title,
  phrase,
}: {
  icon: string
  title: string
  phrase: string
}) {
  const { speakText, speakingPhrase } = useAppState()
  return (
    <article className="relative rounded-[28px] border-[6px] border-[#1F2A44] bg-white p-4 text-center shadow-sm">
      <button type="button" onClick={() => speakText(phrase)} className="w-full">
        <img src={iconSrc(icon)} alt="" className="mx-auto h-28 w-28 rounded-2xl object-cover" />
        <h3 className="mt-3 text-2xl font-black">{title}</h3>
      </button>
      <SpeakerButton label={title} speaking={speakingPhrase === phrase} onSpeak={() => speakText(phrase)} />
    </article>
  )
}

export function TalkView() {
  const { state, speakText, addStar, setTargetWord, celebrateDone, speakingPhrase } = useAppState()

  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-4xl font-black">Talk & Speech Practice</h1>
        <p className="mt-2 text-lg font-bold text-[#5B6785]">Tap a card to hear clear English.</p>
      </section>

      <section>
        <h2 className="mb-3 text-3xl font-black">Feelings</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {FEELING_CARDS.map((card) => (
            <TalkCard key={card.key} icon={card.icon} title={card.title} phrase={card.phrase} />
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-3xl font-black">Asking</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {ASKING_CARDS.map((card) => (
            <TalkCard key={card.key} icon={card.icon} title={card.title} phrase={card.phrase} />
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-3xl font-black">Read-Aloud Speech Practice</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {READ_ALOUD_PHRASES.map((item) => {
            const stars = state.practicedStars[item.id] ?? 0
            return (
              <article key={item.id} className="rounded-[28px] bg-white p-4 shadow-sm">
                <div className="flex items-center gap-4">
                  <img src={iconSrc(item.icon)} alt="" className="h-20 w-20 rounded-2xl object-cover" />
                  <p className="text-2xl font-black leading-tight sm:text-3xl">{item.phrase}</p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => speakText(item.phrase, 0.7)}
                    className={`min-h-12 rounded-2xl px-4 text-lg font-black ${
                      speakingPhrase === item.phrase ? 'bg-[#2F80ED] text-white' : 'bg-[#FFF1DE]'
                    }`}
                  >
                    Hear slowly
                  </button>
                  <button
                    type="button"
                    onClick={() => speakText(item.phrase, 0.92)}
                    className={`min-h-12 rounded-2xl px-4 text-lg font-black text-white ${
                      speakingPhrase === item.phrase ? 'bg-[#2F80ED]' : 'bg-[#1F2A44]'
                    }`}
                  >
                    Hear normal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      addStar(item.id)
                      celebrateDone()
                    }}
                    className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-[#FFC20E] px-4 text-lg font-black"
                  >
                    <StarIcon className="h-6 w-6" />
                    I said it
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {Array.from({ length: Math.min(stars, 8) }).map((_, index) => (
                    <StarIcon key={index} className="h-6 w-6" />
                  ))}
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <section className="rounded-[32px] bg-white p-5 shadow-sm">
        <h2 className="text-3xl font-black">This Week’s 5 Target Words</h2>
        <p className="mt-2 text-lg font-bold text-[#5B6785]">Mama can type the words from Ski’s speech therapist.</p>
        <div className="mt-4 grid gap-3">
          {Array.from({ length: 5 }).map((_, index) => {
            const word = state.targetWords[index] ?? ''
            const starId = `target-${index}`
            const stars = state.practicedStars[starId] ?? 0
            return (
              <div key={starId} className="flex flex-col gap-2 rounded-[24px] bg-[#FFF6EB] p-3 sm:flex-row sm:items-center">
                <input
                  value={word}
                  onChange={(event) => setTargetWord(index, event.target.value)}
                  className="min-h-14 flex-1 rounded-2xl border-2 border-[#E7D3BE] bg-white px-4 text-2xl font-black"
                  aria-label="Target word"
                />
                <button
                  type="button"
                  onClick={() => word && speakText(word, 0.72)}
                  className="min-h-12 rounded-2xl bg-white px-4 text-lg font-black"
                >
                  Hear slowly
                </button>
                <button
                  type="button"
                  onClick={() => word && speakText(word, 0.92)}
                  className="min-h-12 rounded-2xl bg-[#1F2A44] px-4 text-lg font-black text-white"
                >
                  Hear normal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!word) return
                    addStar(starId)
                    celebrateDone()
                  }}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#FFC20E] px-4 text-lg font-black"
                >
                  <StarIcon className="h-6 w-6" />
                  Star
                </button>
                <div className="flex gap-1">
                  {Array.from({ length: Math.min(stars, 5) }).map((_, starIndex) => (
                    <StarIcon key={starIndex} className="h-6 w-6" />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
