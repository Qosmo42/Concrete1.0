import { useEffect, useState } from 'react'
import { SpeakerButton } from '../components/SpeakerButton'
import { StarIcon } from '../components/StarIcon'
import { iconSrc } from '../data/catalog'
import { CALM_CARDS, DRESS_STEPS, POOP_STEPS, type HowToStep } from '../data/howto'
import { useAppState } from '../state/AppState'
import type { HowToId } from '../types'

function Arrow() {
  return (
    <div className="flex items-center justify-center py-1 text-4xl font-black text-[#14A3A3]" aria-hidden="true">
      →
    </div>
  )
}

function StepList({
  guide,
  steps,
  color,
}: {
  guide: HowToId
  steps: HowToStep[]
  color: string
}) {
  const { state, toggleHowTo, resetHowTo, speakText, praise, celebrateDone, speakingPhrase } = useAppState()
  const done = state.howToDone[guide]

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => resetHowTo(guide)}
          className="min-h-12 rounded-2xl bg-white px-4 text-lg font-black"
        >
          Start again
        </button>
      </div>
      <ol className="grid gap-3 md:grid-cols-2">
        {steps.map((step, index) => {
          const checked = Boolean(done[index])
          const last = index === steps.length - 1
          return (
            <li key={step.key} className="relative">
              <article
                className="relative overflow-hidden rounded-[28px] bg-white shadow-sm"
                style={{ border: `6px solid ${color}` }}
              >
                <button
                  type="button"
                  onClick={() => {
                    const willComplete = !checked
                    toggleHowTo(guide, index)
                    if (willComplete) {
                      if (last) {
                        speakText(step.phrase, 0.86, () => praise())
                      } else {
                        celebrateDone()
                        speakText(step.phrase)
                      }
                    }
                  }}
                  className="flex min-h-[180px] w-full items-center gap-4 p-4 text-left"
                >
                  <img src={iconSrc(step.icon)} alt="" className="h-28 w-28 rounded-2xl object-cover sm:h-32 sm:w-32" />
                  <div className="min-w-0 flex-1 pr-14">
                    <h3 className="text-2xl font-black leading-tight">{step.title}</h3>
                    {checked ? (
                      <span className="mt-2 inline-flex items-center gap-1 text-lg font-black text-[#C98A00]">
                        <StarIcon className="h-7 w-7" />
                        Done!
                      </span>
                    ) : (
                      <p className="mt-2 text-lg font-bold text-[#5B6785]">Tap when finished</p>
                    )}
                  </div>
                </button>
                <SpeakerButton
                  label={step.title}
                  speaking={speakingPhrase === step.phrase}
                  onSpeak={() => speakText(step.phrase)}
                />
                <div className="flex items-center justify-end px-4 pb-3">
                  {last ? <StarIcon className="h-10 w-10" /> : <Arrow />}
                </div>
              </article>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function CalmGuide() {
  const { state, toggleHowTo, speakText, praise, celebrateDone, speakingPhrase } = useAppState()
  const [phase, setPhase] = useState<'idle' | 'in' | 'out' | 'done'>('idle')
  const [breath, setBreath] = useState(0)
  const done = state.howToDone.calm

  useEffect(() => {
    if (phase !== 'in' && phase !== 'out') return
    const timer = window.setTimeout(() => {
      if (phase === 'in') {
        setPhase('out')
        speakText('Breathe out', 0.8)
        return
      }
      if (breath >= 2) {
        setPhase('done')
        praise()
        return
      }
      setBreath((value) => value + 1)
      setPhase('in')
      speakText('Breathe in', 0.8)
    }, 4000)
    return () => window.clearTimeout(timer)
  }, [breath, phase, praise, speakText])

  return (
    <div className="space-y-5">
      <section className="rounded-[32px] bg-white p-4 text-center shadow-sm sm:p-6">
        <img src={iconSrc('breathe')} alt="" className="mx-auto h-20 w-20 rounded-2xl object-cover sm:h-28 sm:w-28" />
        <h2 className="mt-3 text-3xl font-black">Calm Down: 3 Breaths</h2>
        <p className="mt-2 text-lg font-bold text-[#5B6785]">Watch the bubble. Breathe with Ski.</p>
        <div className="mx-auto mt-4 flex h-44 w-44 items-center justify-center sm:h-56 sm:w-56">
          <div
            className={`flex h-32 w-32 items-center justify-center rounded-full bg-[#BFE7FA] text-2xl font-black text-[#1F2A44] sm:h-40 sm:w-40 ${
              phase === 'in' ? 'bubble-in' : phase === 'out' ? 'bubble-out' : ''
            }`}
          >
            {phase === 'in' ? 'Breathe in' : phase === 'out' ? 'Breathe out' : phase === 'done' ? 'All done' : 'Ready'}
          </div>
        </div>
        <div className="mt-4 flex justify-center gap-2">
          {[0, 1, 2].map((slot) => (
            <StarIcon key={slot} className={`h-8 w-8 ${phase === 'done' || breath > slot || (phase !== 'idle' && breath === slot) ? '' : 'opacity-25'}`} />
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setBreath(0)
            setPhase('in')
            speakText('Breathe in', 0.8)
          }}
          className="mt-5 min-h-14 rounded-2xl bg-[#4FB3E8] px-6 text-xl font-black text-white"
        >
          Start breaths
        </button>
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        {CALM_CARDS.map((card, index) => {
          const checked = Boolean(done[index])
          return (
            <article key={card.key} className="relative rounded-[28px] border-[6px] border-[#4FB3E8] bg-white p-4 text-center shadow-sm">
              <button
                type="button"
                onClick={() => {
                  const willComplete = !checked
                  toggleHowTo('calm', index)
                  speakText(card.phrase)
                  if (willComplete) celebrateDone()
                }}
                className="w-full"
              >
                <img src={iconSrc(card.icon)} alt="" className="mx-auto h-28 w-28 rounded-2xl object-cover" />
                <h3 className="mt-3 text-2xl font-black">{card.title}</h3>
                {checked ? (
                  <span className="mt-2 inline-flex items-center gap-1 font-black text-[#C98A00]">
                    <StarIcon className="h-6 w-6" />
                    Done!
                  </span>
                ) : null}
              </button>
              <SpeakerButton
                label={card.title}
                speaking={speakingPhrase === card.phrase}
                onSpeak={() => speakText(card.phrase)}
              />
            </article>
          )
        })}
      </section>
    </div>
  )
}

export function HowToView() {
  const [guide, setGuide] = useState<HowToId | null>(null)

  if (guide === 'poop') {
    return (
      <div className="space-y-4">
        <button type="button" onClick={() => setGuide(null)} className="min-h-12 rounded-2xl bg-white px-4 text-lg font-black">
          Back
        </button>
        <h1 className="text-4xl font-black">How to Poop</h1>
        <p className="text-lg font-bold text-[#5B6785]">Follow the arrows. The gold star is the last step.</p>
        <StepList guide="poop" steps={POOP_STEPS} color="#14A3A3" />
      </div>
    )
  }

  if (guide === 'dress') {
    return (
      <div className="space-y-4">
        <button type="button" onClick={() => setGuide(null)} className="min-h-12 rounded-2xl bg-white px-4 text-lg font-black">
          Back
        </button>
        <h1 className="text-4xl font-black">How to Get Dressed</h1>
        <p className="text-lg font-bold text-[#5B6785]">School Day clothes, in order. Follow the arrows.</p>
        <StepList guide="dress" steps={DRESS_STEPS} color="#EC4899" />
      </div>
    )
  }

  if (guide === 'calm') {
    return (
      <div className="space-y-4">
        <button type="button" onClick={() => setGuide(null)} className="min-h-12 rounded-2xl bg-white px-4 text-lg font-black">
          Back
        </button>
        <CalmGuide />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <h1 className="text-4xl font-black">How-To Guides</h1>
      <div className="grid gap-4 md:grid-cols-3">
        <button type="button" onClick={() => setGuide('poop')} className="rounded-[32px] border-[6px] border-[#14A3A3] bg-white p-5 text-left shadow-sm">
          <img src={iconSrc('p1')} alt="" className="h-28 w-28 rounded-2xl object-cover" />
          <h2 className="mt-4 text-3xl font-black">How to Poop</h2>
          <p className="mt-2 text-lg font-bold text-[#5B6785]">Picture steps with arrows</p>
        </button>
        <button type="button" onClick={() => setGuide('dress')} className="rounded-[32px] border-[6px] border-[#EC4899] bg-white p-5 text-left shadow-sm">
          <img src={iconSrc('uniform')} alt="" className="h-28 w-28 rounded-2xl object-cover" />
          <h2 className="mt-4 text-3xl font-black">How to Get Dressed</h2>
          <p className="mt-2 text-lg font-bold text-[#5B6785]">School Day clothes</p>
        </button>
        <button type="button" onClick={() => setGuide('calm')} className="rounded-[32px] border-[6px] border-[#4FB3E8] bg-white p-5 text-left shadow-sm">
          <img src={iconSrc('breathe')} alt="" className="h-28 w-28 rounded-2xl object-cover" />
          <h2 className="mt-4 text-3xl font-black">Calm Down</h2>
          <p className="mt-2 text-lg font-bold text-[#5B6785]">3 breaths and a calm corner</p>
        </button>
      </div>
    </div>
  )
}
