import { useState } from 'react'
import { StarIcon } from '../components/StarIcon'
import { iconSrc } from '../data/catalog'
import { EXERCISES } from '../data/exercises'
import {
  DISCIPLINE_PRACTICES,
  DISCIPLINE_SCRIPTS,
  OT_PROMPTS,
  SPEECH_PRACTICES,
  SPEECH_PROMPTS,
} from '../data/practices'
import { useAppState } from '../state/AppState'

async function lockApp() {
  await fetch('/lock', { method: 'POST', credentials: 'same-origin' })
  if ('caches' in window) {
    const keys = await caches.keys()
    await Promise.all(keys.map((key) => caches.delete(key)))
  }
  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations()
    await Promise.all(registrations.map((registration) => registration.unregister()))
  }
  window.location.assign('/')
}

export function MamaView() {
  const { state, toggleExercise, setNotes } = useAppState()
  const [openId, setOpenId] = useState<string | null>(EXERCISES[0]?.id ?? null)
  const checked = state.exerciseChecks[state.selectedDay] ?? []

  return (
    <div className="space-y-6">
      <section className="rounded-[32px] bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <img src={iconSrc('mama')} alt="Mama" className="h-16 w-16 rounded-2xl object-cover" />
          <div>
            <h1 className="text-4xl font-black">Mama’s Playbook</h1>
            <p className="text-lg font-bold text-[#5B6785]">Daily exercises, kind scripts, and therapy notes.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            void lockApp()
          }}
          className="mt-4 min-h-12 rounded-2xl bg-[#FFF1DE] px-4 text-lg font-black"
        >
          Lock
        </button>
      </section>

      <section>
        <h2 className="mb-3 text-3xl font-black">Best Daily Exercises</h2>
        <div className="space-y-3">
          {EXERCISES.map((exercise) => {
            const open = openId === exercise.id
            const done = checked.includes(exercise.id)
            return (
              <article key={exercise.id} className="overflow-hidden rounded-[28px] bg-white shadow-sm">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : exercise.id)}
                  className="flex w-full items-center gap-4 p-4 text-left"
                >
                  <img src={iconSrc(exercise.icon)} alt="" className="h-16 w-16 rounded-2xl object-cover" />
                  <div className="flex-1">
                    <h3 className="text-2xl font-black">{exercise.title}</h3>
                    <p className="font-bold text-[#5B6785]">{exercise.duration}</p>
                  </div>
                  {done ? <StarIcon className="h-8 w-8" /> : null}
                </button>
                {open ? (
                  <div className="space-y-4 border-t border-[#1F2A44]/10 px-4 pb-5 pt-4">
                    <p className="text-lg font-bold">{exercise.why}</p>
                    <div>
                      <h4 className="text-xl font-black">How to do it properly</h4>
                      <ol className="mt-2 list-decimal space-y-2 pl-6 text-lg font-bold">
                        {exercise.steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>
                    </div>
                    <div>
                      <h4 className="text-xl font-black">What to say</h4>
                      <ul className="mt-2 space-y-2 text-lg font-bold">
                        {exercise.say.map((line) => (
                          <li key={line} className="rounded-2xl bg-[#FFF6EB] px-3 py-2">
                            {line}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleExercise(exercise.id)}
                      className={`min-h-14 rounded-2xl px-5 text-lg font-black ${
                        done ? 'bg-[#2FA84F] text-white' : 'bg-[#1F2A44] text-white'
                      }`}
                    >
                      {done ? 'Done today' : 'Check off for today'}
                    </button>
                  </div>
                ) : null}
              </article>
            )
          })}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-3xl font-black">Best Practices: Speech Clarity</h2>
        <div className="grid gap-3">
          {SPEECH_PRACTICES.map((item) => (
            <article key={item.topic} className="rounded-[28px] bg-white p-4 shadow-sm">
              <h3 className="text-2xl font-black">{item.topic}</h3>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl bg-[#E8F8EE] p-4">
                  <p className="text-lg font-black text-[#1F7A3A]">Do</p>
                  <p className="mt-1 text-lg font-bold">{item.doThis}</p>
                </div>
                <div className="rounded-2xl bg-[#FDECEC] p-4">
                  <p className="text-lg font-black text-[#B42318]">Don’t</p>
                  <p className="mt-1 text-lg font-bold">{item.dontThis}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-3xl font-black">Firm, Calm Discipline</h2>
        <p className="mb-3 text-lg font-bold text-[#5B6785]">No babying. No palo. Warm voice, clear limit.</p>
        <div className="grid gap-3">
          {DISCIPLINE_PRACTICES.map((item) => (
            <article key={item.topic} className="rounded-[28px] bg-white p-4 shadow-sm">
              <h3 className="text-2xl font-black">{item.topic}</h3>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl bg-[#E8F8EE] p-4">
                  <p className="text-lg font-black text-[#1F7A3A]">Do</p>
                  <p className="mt-1 text-lg font-bold">{item.doThis}</p>
                </div>
                <div className="rounded-2xl bg-[#FDECEC] p-4">
                  <p className="text-lg font-black text-[#B42318]">Don’t</p>
                  <p className="mt-1 text-lg font-bold">{item.dontThis}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
        <div className="mt-4 grid gap-3">
          {DISCIPLINE_SCRIPTS.map((item) => (
            <article key={item.situation} className="rounded-[28px] bg-white p-4 shadow-sm">
              <h3 className="text-xl font-black">{item.situation}</h3>
              <p className="mt-2 text-lg font-bold">{item.script}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-[32px] bg-white p-5 shadow-sm">
        <h2 className="text-3xl font-black">OT & Speech Therapy Notes</h2>
        <p className="mt-2 text-lg font-bold text-[#5B6785]">
          These notes stay on this tablet. Bring them to the next session.
        </p>
        <div className="mt-4 grid gap-4">
          <label className="block">
            <span className="text-lg font-black">Weekly wins</span>
            <textarea
              value={state.therapyNotes.wins}
              onChange={(event) => setNotes({ wins: event.target.value })}
              className="mt-2 min-h-28 w-full rounded-2xl border-2 border-[#E7D3BE] p-3 text-lg font-bold"
            />
          </label>
          <label className="block">
            <span className="text-lg font-black">Tricky bulol words</span>
            <textarea
              value={state.therapyNotes.bulolWords}
              onChange={(event) => setNotes({ bulolWords: event.target.value })}
              className="mt-2 min-h-28 w-full rounded-2xl border-2 border-[#E7D3BE] p-3 text-lg font-bold"
            />
          </label>
          <label className="block">
            <span className="text-lg font-black">Therapist target words</span>
            <textarea
              value={state.therapyNotes.therapistWords}
              onChange={(event) => setNotes({ therapistWords: event.target.value })}
              className="mt-2 min-h-28 w-full rounded-2xl border-2 border-[#E7D3BE] p-3 text-lg font-bold"
            />
          </label>
          <label className="block">
            <span className="text-lg font-black">Notes for OT</span>
            <textarea
              value={state.therapyNotes.otNotes}
              onChange={(event) => setNotes({ otNotes: event.target.value })}
              className="mt-2 min-h-28 w-full rounded-2xl border-2 border-[#E7D3BE] p-3 text-lg font-bold"
            />
          </label>
          <label className="block">
            <span className="text-lg font-black">Notes for Speech Therapist</span>
            <textarea
              value={state.therapyNotes.speechNotes}
              onChange={(event) => setNotes({ speechNotes: event.target.value })}
              className="mt-2 min-h-28 w-full rounded-2xl border-2 border-[#E7D3BE] p-3 text-lg font-bold"
            />
          </label>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div>
            <h3 className="text-xl font-black">Ask Ski’s OT</h3>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-lg font-bold">
              {OT_PROMPTS.map((prompt) => (
                <li key={prompt}>{prompt}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-xl font-black">Ask Ski’s Speech Therapist</h3>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-lg font-bold">
              {SPEECH_PROMPTS.map((prompt) => (
                <li key={prompt}>{prompt}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  )
}
