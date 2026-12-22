import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { accentColors, frameColors, groupsets, model, sizeForHeight, sizes, specs, wheels, type Option, type StorySection } from '@/catalog/bike'
import { brand } from '@/brand/brand'
import { bikeById, families, fleet } from '@/catalog/fleet'
import { useBike } from '@/store/bike'
import { preorders, SOLD_SAMPLE } from '@/lib/leads'
import { formatMoney } from '@/lib/format'
import { goTo } from '@/lib/scroll'
import { GlassButton } from '@/ui/glass'
import { toast } from '@/ui/Toast'
import { IconBox, IconRuler, IconWhatsapp } from '@/ui/icons'

/** Precio de la configuración actual. */
export function usePrice() {
  const config = useBike((s) => s.config)
  const bikeId = useBike((s) => s.bikeId)
  return useMemo(() => {
    const pick = (list: Option[], id: string) => list.find((o) => o.id === id)?.price ?? 0
    const b = bikeById(bikeId)
    const lines = [
      { label: `${b.name} base`, amount: b.price },
      { label: 'Color del marco', amount: pick(frameColors, config.frame) },
      { label: 'Grupo', amount: pick(groupsets, config.groupset) },
      { label: 'Ruedas', amount: pick(wheels, config.wheels) },
    ]
    return { lines, total: lines.reduce((t, l) => t + l.amount, 0), bike: b }
  }, [config, bikeId])
}

const remaining = () => Math.max(0, model.units - SOLD_SAMPLE - preorders.list().length)

/** Tarjeta de texto que se acomoda al lado contrario de la bici. */
function Panel({ side, children, className = '' }: { side: 'left' | 'right'; children: ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ amount: 0.35, once: false }}
      transition={{ type: 'spring', stiffness: 120, damping: 20 }}
      className={`glass glass-strong w-full max-w-[460px] rounded-[32px] p-6 sm:p-8 ${side === 'right' ? 'md:ml-auto' : ''} ${className}`}
    >
      <div className="relative z-[2]">{children}</div>
    </motion.div>
  )
}

export function Hero() {
  const unboxed = useBike((s) => s.unboxed)
  const unbox = useBike((s) => s.unbox)
  const setStage = useBike((s) => s.setStage)
  const left = remaining()
  return (
    <section id="inicio" data-stage="caja" className="relative flex min-h-[100svh] items-end px-5 pb-10 pt-[50svh] sm:px-10 md:items-center md:pt-28">
      <div className="mx-auto w-full max-w-6xl">
        <div className="max-w-xl">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper">
            <span className="h-2 w-2 rounded-full bg-magenta" /> {model.edition}
          </p>
          <h1 className="display text-[clamp(4rem,13vw,9rem)]" aria-label={model.name}>
            <span className="block">AERO</span>
            <span className="block text-magenta">08</span>
          </h1>
          <p className="mt-4 max-w-md text-lg font-semibold">{model.tagline}</p>
          <p className="mt-1 text-sm text-ink/60">Quedan <strong className="text-ink tabular-nums">{left}</strong> de {model.units}. Desde {formatMoney(model.basePrice)}.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            {!unboxed ? (
              <GlassButton variant="ink" size="lg" onClick={() => { unbox(); setStage('hero') }}><IconBox /> Abrir la caja</GlassButton>
            ) : (
              <GlassButton variant="ink" size="lg" onClick={() => goTo('#cockpit')}>Recorrerla</GlassButton>
            )}
            <GlassButton size="lg" onClick={() => goTo('#configurar')}>Configurar la mía</GlassButton>
          </div>
        </div>
      </div>
      <p aria-hidden="true" className="absolute bottom-4 left-1/2 -translate-x-1/2 text-xs font-semibold text-ink/50 max-md:hidden">Baja para recorrerla</p>
    </section>
  )
}

export function StoryBlock({ section, index }: { section: StorySection; index: number }) {
  return (
    <section id={section.id} data-stage={section.id} className="flex min-h-[130svh] items-end px-5 pb-[12svh] sm:px-10 md:items-center md:pb-0">
      <div className="mx-auto w-full max-w-6xl">
        <Panel side={section.side}>
          <p className="text-xs font-semibold text-ink/50">Parte {index + 1} de 4</p>
          <h2 className="display mt-1 text-[clamp(2.6rem,6vw,4.5rem)]">{section.title}</h2>
          <dl className="mt-5 grid gap-4">
            {section.blocks.map((b) => (
              <div key={b.heading}>
                <dt className="font-bold">{b.heading}</dt>
                <dd className="mt-0.5 text-[15px] leading-relaxed text-ink/70">{b.text}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </section>
  )
}

function Swatches({ label, list, value, onChange }: { label: string; list: Option[]; value: string; onChange: (id: string) => void }) {
  const current = list.find((o) => o.id === value)
  return (
    <fieldset>
      <legend className="flex w-full justify-between text-sm"><span className="font-bold">{label}</span><span className="text-ink/60">{current?.name}{current?.price ? `, +${formatMoney(current.price)}` : ''}</span></legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {list.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-label={`${o.name}${o.price ? `, ${formatMoney(o.price)} más` : ''}`}
            aria-pressed={o.id === value}
            onClick={() => onChange(o.id)}
            className={`h-10 w-10 rounded-full border border-black/10 transition-transform duration-300 ease-[cubic-bezier(.3,1.6,.5,1)] hover:scale-110 ${o.id === value ? 'ring-2 ring-ink ring-offset-2 ring-offset-paper' : ''}`}
            style={{ background: o.color }}
          />
        ))}
      </div>
    </fieldset>
  )
}

function Choices({ label, list, value, onChange }: { label: string; list: Option[]; value: string; onChange: (id: string) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-bold">{label}</legend>
      <div className="mt-2 grid gap-1.5">
        {list.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={o.id === value}
            onClick={() => onChange(o.id)}
            className={`flex items-center justify-between rounded-2xl border-2 px-4 py-2.5 text-left text-sm transition-colors ${o.id === value ? 'border-ink bg-ink text-paper' : 'border-ink/10 hover:border-ink/40'}`}
          >
            <span className="font-semibold">{o.name}</span>
            <span className="tabular-nums opacity-70">{o.price ? `+${formatMoney(o.price)}` : 'Incluido'}</span>
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export function Gama() {
  const bikeId = useBike((s) => s.bikeId)
  const setBike = useBike((s) => s.setBike)
  const [family, setFamily] = useState<(typeof families)[number] | 'Todas'>('Todas')
  const b = bikeById(bikeId)
  const shown = family === 'Todas' ? fleet : fleet.filter((x) => x.family === family)
  return (
    <section id="gama" data-stage="gama" className="flex min-h-[100svh] items-end px-5 pb-10 pt-[46svh] sm:px-10 md:items-center md:py-28">
      <div className="mx-auto w-full max-w-6xl">
        <Panel side="left" className="max-w-[520px]">
          <h2 className="display text-[clamp(2.4rem,5vw,3.8rem)]">{fleet.length} bicis, una para cada camino</h2>
          <p className="mt-2 text-sm text-ink/60">Cada una está dibujada en 3D a partir de su geometría: ángulos, tallas, ruedas y suspensión.</p>
          <div role="group" aria-label="Tipo de bici" className="mt-5 flex flex-wrap gap-1.5">
            {(['Todas', ...families] as const).map((f) => (
              <button key={f} type="button" aria-pressed={family === f} onClick={() => setFamily(f)} className={`rounded-full border-2 px-3 py-1 text-[13px] font-semibold transition-colors ${family === f ? 'border-ink bg-ink text-paper' : 'border-ink/15 hover:border-ink'}`}>{f}</button>
            ))}
          </div>
          <ul className="scrollbar-thin mt-4 grid max-h-[24svh] gap-1 md:max-h-[34svh] overflow-y-auto pr-1" data-lenis-prevent>
            {shown.map((x) => (
              <li key={x.id}>
                <button type="button" aria-pressed={x.id === bikeId} onClick={() => setBike(x.id)} className={`flex w-full items-baseline justify-between gap-3 rounded-2xl px-4 py-2.5 text-left transition-colors ${x.id === bikeId ? 'bg-ink text-paper' : 'hover:bg-ink/5'}`}>
                  <span><span className="block font-bold">{x.name}</span><span className="block text-xs opacity-70">{x.tagline}</span></span>
                  <span className="shrink-0 text-sm tabular-nums opacity-80">{formatMoney(x.price)}</span>
                </button>
              </li>
            ))}
          </ul>
          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-ink/10 pt-4 text-sm">
            {b.specs.map((s) => (
              <div key={s.label}><dt className="text-xs text-ink/60">{s.label}</dt><dd className="font-semibold">{s.value}</dd></div>
            ))}
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <GlassButton variant="ink" onClick={() => goTo('#configurar')}>Configurar la {b.name}</GlassButton>
            <GlassButton onClick={() => goTo('#ficha')}>Ficha técnica</GlassButton>
          </div>
        </Panel>
      </div>
    </section>
  )
}

export function Configurator() {
  const config = useBike((s) => s.config)
  const set = useBike((s) => s.set)
  const price = usePrice()
  const size = sizeForHeight(config.height)
  return (
    <section id="configurar" data-stage="config" className="flex min-h-[100svh] items-end px-5 pb-10 pt-[46svh] sm:px-10 md:items-center md:py-28">
      <div className="mx-auto w-full max-w-6xl">
        <Panel side="left" className="max-w-[500px]">
          <h2 className="display text-[clamp(2.4rem,5vw,3.8rem)]">Hazla tuya</h2>
          <p className="mt-2 text-sm text-ink/60">Estás armando la <strong className="text-ink">{price.bike.name}</strong>. La bici cambia mientras eliges. <button type="button" className="font-semibold underline" onClick={() => goTo('#gama')}>Cambiar de modelo</button></p>
          <div className="mt-6 grid gap-5">
            <Swatches label="Marco" list={frameColors} value={config.frame} onChange={(v) => set('frame', v)} />
            <Swatches label="Detalles" list={accentColors} value={config.accent} onChange={(v) => set('accent', v)} />
            <Choices label="Grupo" list={groupsets} value={config.groupset} onChange={(v) => set('groupset', v)} />
            <Choices label="Ruedas" list={wheels} value={config.wheels} onChange={(v) => set('wheels', v)} />
            <div>
              <label htmlFor="estatura" className="flex justify-between text-sm"><span className="font-bold"><IconRuler className="mr-1 inline" width={16} height={16} />Tu estatura</span><span className="tabular-nums text-ink/60">{config.height} cm</span></label>
              <input id="estatura" type="range" min={150} max={200} step={1} value={config.height} onChange={(e) => set('height', Number(e.target.value))} className="range mt-2 w-full" style={{ ['--fill' as string]: `${((config.height - 150) / 50) * 100}%` }} />
              <p className="mt-2 text-sm">Tu talla es <strong>{size.id}</strong>, marco de {size.frame}.</p>
              <ol className="mt-2 flex gap-1" aria-label="Tallas disponibles">
                {sizes.map((s) => (
                  <li key={s.id} className={`flex-1 rounded-lg py-1 text-center text-xs font-bold ${s.id === size.id ? 'bg-ink text-paper' : 'bg-ink/5 text-ink/50'}`}>{s.id}</li>
                ))}
              </ol>
            </div>
          </div>
          <div className="mt-6 flex items-end justify-between gap-3 border-t border-ink/10 pt-5">
            <div>
              <p className="text-xs text-ink/60">Total</p>
              <p className="display text-3xl tabular-nums" aria-live="polite">{formatMoney(price.total)}</p>
            </div>
            <GlassButton variant="ink" size="lg" onClick={() => goTo('#reservar')}>Reservar</GlassButton>
          </div>
        </Panel>
      </div>
    </section>
  )
}

export function Specs() {
  const bikeId = useBike((s) => s.bikeId)
  const b = bikeById(bikeId)
  const list = b.id === 'aero-08' ? specs : b.specs
  return (
    <section id="ficha" data-stage="ficha" className="px-5 py-28 sm:px-10">
      <div className="mx-auto max-w-6xl">
        <h2 className="display text-[clamp(2.4rem,6vw,5rem)]">Ficha técnica</h2>
        <p className="mt-2 text-ink/60">{b.name}, {b.family.toLowerCase()}.</p>
        <dl className="mt-10 grid grid-cols-2 border-t-2 border-ink md:grid-cols-3">
          {list.map((s) => (
            <div key={s.label} className="border-b border-ink/15 py-6 pr-4">
              <dt className="text-sm text-ink/60">{s.label}</dt>
              <dd className="display mt-1 text-[clamp(1.5rem,3vw,2.4rem)]">{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

export function Preorder() {
  const config = useBike((s) => s.config)
  const price = usePrice()
  const [left, setLeft] = useState(remaining)
  const [done, setDone] = useState<string | null>(null)
  const size = sizeForHeight(config.height)

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const name = String(f.get('nombre') ?? '').trim()
    const phone = String(f.get('telefono') ?? '').replace(/\D/g, '')
    const city = String(f.get('ciudad') ?? '').trim()
    if (name.length < 2) return toast('Escribe tu nombre.', 'error')
    if (phone.length < 7) return toast('Revisa el número de celular.', 'error')
    if (!city) return toast('Escribe tu ciudad.', 'error')
    const p = preorders.add({ name, phone, city, size: size.id, kind: f.get('tipo') === 'prueba' ? 'prueba' : 'reserva', total: price.total, config: { ...config } })
    setLeft(remaining())
    setDone(p.id)
    toast(`Reserva ${p.id} recibida.`)
  }

  const wa = done
    ? `https://wa.me/${brand.whatsapp}?text=${encodeURIComponent(`Hola, hice la reserva ${done} de la ${price.bike.name}, talla ${size.id}, por ${formatMoney(price.total)}.`)}`
    : ''

  return (
    <section id="reservar" data-stage="preorden" className="flex min-h-[100svh] items-end px-5 pb-10 pt-[46svh] sm:px-10 md:items-center md:py-28">
      <div className="mx-auto w-full max-w-6xl">
        <Panel side="left">
          <h2 className="display text-[clamp(2.4rem,5vw,3.8rem)]">Reserva la tuya</h2>
          <p className="mt-2 text-sm text-ink/70">Quedan <strong className="tabular-nums text-ink">{left}</strong> de {model.units}. Separas con el 10 % y pagas el resto al recibirla.</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-label="Unidades vendidas" aria-valuemin={0} aria-valuemax={model.units} aria-valuenow={model.units - left}>
            <div className="h-full rounded-full bg-magenta" style={{ width: `${((model.units - left) / model.units) * 100}%` }} />
          </div>
          {done ? (
            <div className="mt-6 grid gap-3">
              <p className="font-semibold">Tu reserva es la <span className="tabular-nums">{done}</span>. Te escribimos en las próximas 24 horas.</p>
              <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-ink px-5 font-semibold text-paper"><IconWhatsapp /> Escribir por WhatsApp</a>
              <GlassButton onClick={() => setDone(null)}>Hacer otra reserva</GlassButton>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-6 grid gap-3" noValidate>
              <fieldset className="flex gap-2">
                <legend className="sr-only">Qué quieres hacer</legend>
                {[['reserva', 'Reservar'], ['prueba', 'Probarla primero']].map(([v, l]) => (
                  <label key={v} className="flex-1 cursor-pointer">
                    <input type="radio" name="tipo" value={v} defaultChecked={v === 'reserva'} className="peer sr-only" />
                    <span className="block rounded-full border-2 border-ink/10 py-2 text-center text-sm font-semibold peer-checked:border-ink peer-checked:bg-ink peer-checked:text-paper peer-focus-visible:outline peer-focus-visible:outline-cyan">{l}</span>
                  </label>
                ))}
              </fieldset>
              {[['nombre', 'Nombre', 'text', 'name'], ['telefono', 'Celular', 'tel', 'tel'], ['ciudad', 'Ciudad', 'text', 'address-level2']].map(([n, l, t, ac]) => (
                <label key={n} className="grid gap-1 text-sm font-semibold">
                  {l}
                  <input name={n} type={t} autoComplete={ac} required className="h-12 rounded-2xl border-2 border-ink/10 bg-paper/60 px-4 text-base font-normal outline-none focus:border-ink" />
                </label>
              ))}
              <p className="text-sm text-ink/60">{price.bike.name}, talla {size.id}, {formatMoney(price.total)}. Separas con {formatMoney(price.total * 0.1)}.</p>
              <GlassButton type="submit" variant="ink" size="lg" disabled={left === 0}>{left === 0 ? 'Agotada' : 'Enviar reserva'}</GlassButton>
            </form>
          )}
        </Panel>
      </div>
    </section>
  )
}

export function Footer() {
  return (
    <footer className="px-5 pb-10 pt-20 sm:px-10">
      <div className="mx-auto grid max-w-6xl gap-4 border-t-2 border-ink pt-6 text-sm text-ink/60 md:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <p className="font-bold text-ink">{brand.name} {brand.division}</p>
          <p className="mt-1">Marca ficticia hecha como portafolio. La AERO 08, sus precios y sus piezas no existen.</p>
          <p className="mt-1">Modelo 3D de la bici: <a className="underline" href="https://market.pmnd.rs/model/bike" target="_blank" rel="noreferrer">Poimandres Market</a>.</p>
        </div>
        <p className="self-end">© {new Date().getFullYear()} {brand.name}</p>
      </div>
    </footer>
  )
}
