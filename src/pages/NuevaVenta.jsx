import { useEffect, useMemo, useState } from 'react'
import { Search, Package, Plus, Minus, Trash2, ShoppingCart, ChevronRight, ShieldCheck, Banknote, Smartphone, CreditCard, Check, Download, FileText, Sparkles, ClipboardList } from 'lucide-react'
import { useStore } from '../store/StoreContext'
import { METODOS } from '../data/seed'
import { money, nowHM, r2, download, normalizar } from '../utils/format'
import { mensaje } from '../utils/messages'
import PageHead from '../components/PageHead'
import Modal from '../components/Modal'
import Stepper from '../components/Stepper'
import StatusBadge from '../components/StatusBadge'

const ICONOS = { Efectivo: Banknote, Yape: Smartphone, Plin: Smartphone, Tarjeta: CreditCard }
const inputCls = 'h-10 min-h-[44px] min-w-[44px] w-full rounded-lg border border-line bg-white px-4 text-[13px] transition placeholder:text-placeholder focus:border-primary md:min-h-0 md:min-w-0'
const btnPrimary = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-transparent bg-primary px-4 text-xs font-bold text-white shadow-[0_6px_14px_rgba(37,99,255,0.28)] transition hover:bg-primary-dark active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'
const btnGhost = 'inline-flex h-10 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-white px-4 text-xs font-bold text-ink transition hover:bg-[#f6f8fd] active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0'

export default function NuevaVenta() {
  const { state, notify, completeSale, closeToast, addFaltante, setCart } = useStore()
  const { products, caja, boleta, settings, user, faltantes = [], cart = [] } = state
  const prefs = user?.prefs

  const [q, setQ] = useState('')
  const [soloDisp, setSoloDisp] = useState(false)
  const [codigoOpen, setCodigoOpen] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [paso, setPaso] = useState(0) // 0 productos · 1 cobro · 2 comprobante
  const [metodo, setMetodo] = useState('Efectivo')
  const [recibido, setRecibido] = useState('')
  const [errorCobro, setErrorCobro] = useState('')
  const [recibo, setRecibo] = useState(null)

  const numeroBoleta = `B001-${String(boleta).padStart(6, '0')}`
  const mensajeVenta = mensaje('venta_completada', { nombre: user?.primero }, prefs)

  const lines = cart
    .map((c) => ({ ...products.find((p) => p.id === c.id), qty: c.qty }))
    .filter((l) => l.id)
  const total = r2(lines.reduce((t, l) => t + l.precio * l.qty, 0))
  const unidades = lines.reduce((t, l) => t + l.qty, 0)
  const base = r2(total / (1 + settings.negocio.igv / 100))
  const igv = r2(total - base)

  const lista = useMemo(() => {
    const t = normalizar(q)
    return products.filter((p) => {
      if (soloDisp && p.stock <= 0) return false
      if (!t) return true
      return [p.nombre, p.fabricante, p.codigo, p.barras, p.presentacion, p.categoria].some((x) => normalizar(x).includes(t))
    })
  }, [products, q, soloDisp])

  // Aviso de venta pendiente (configurable en Mis avisos)
  useEffect(() => {
    const recordatorio = prefs?.recordatorio
    if (!recordatorio?.activado || !recordatorio.visual || cart.length === 0 || paso === 2) return
    const t = setTimeout(() => {
      notify({
        tipo: 'warn',
        evento: 'venta_pendiente',
        ...mensaje('venta_pendiente', {}, prefs),
      })
    }, recordatorio.minutos * 60000)
    return () => clearTimeout(t)
  }, [cart, paso, prefs, notify])

  const enCarrito = (id) => cart.find((c) => c.id === id)?.qty || 0
  const pendienteFaltante = (id) => faltantes.some((f) => String(f.productoId) === String(id) && f.estado === 'Pendiente')

  const buscarCodigo = (texto) => {
    const t = normalizar(texto)
    if (!t) return null
    return products.find((x) => normalizar(x.codigo) === t || normalizar(x.barras) === t) || null
  }

  const agregar = (p) => {
    if (enCarrito(p.id) >= p.stock) {
      notify({
        tipo: 'error',
        evento: 'error',
        inmediato: true,
        ...mensaje('error', {
          titulo: p.stock <= 0 ? 'Sin stock' : 'Stock insuficiente',
          texto: p.stock <= 0 ? 'Este producto no tiene stock disponible.' : `Solo hay ${p.stock} unidades de este producto.`,
        }, prefs),
      })
      return false
    }
    closeToast()
    setCart(cart.some((x) => x.id === p.id) ? cart.map((x) => (x.id === p.id ? { ...x, qty: x.qty + 1 } : x)) : [...cart, { id: p.id, qty: 1 }])
    notify({
      tipo: 'ok',
      evento: 'exito',
      silencio: true,
      duracion: 1300,
      titulo: 'Producto agregado',
      texto: p.nombre,
    })
    return true
  }
  const cambiar = (p, delta) => {
    const n = enCarrito(p.id) + delta
    if (n > p.stock) {
      notify({
        tipo: 'error',
        evento: 'error',
        inmediato: true,
        ...mensaje('error', { titulo: 'Stock insuficiente', texto: `Solo hay ${p.stock} unidades de este producto.` }, prefs),
      })
      return
    }
    if (n < 1) return quitar(p.id)
    closeToast()
    setCart(cart.map((x) => (x.id === p.id ? { ...x, qty: n } : x)))
  }

  const mostrarUndo = (prevCart) => {
    if (!prevCart.length) return
    notify({
      tipo: 'ok',
      evento: 'quitar_item',
      variante: 'undo',
      inmediato: true,
      duracion: 5000,
      titulo: 'Producto eliminado',
      accion: { label: 'DESHACER', onClick: () => setCart(prevCart) },
    })
  }

  const quitar = (id) => {
    const prev = cart
    if (!prev.some((x) => x.id === id)) return
    setCart(prev.filter((x) => x.id !== id))
    mostrarUndo(prev)
  }

  const vaciar = () => {
    const prev = cart
    if (!prev.length) return
    setCart([])
    mostrarUndo(prev)
  }

  const registrarFaltante = (p) => {
    if (pendienteFaltante(p.id)) return
    addFaltante(p)
    notify({
      tipo: 'ok',
      evento: 'exito',
      inmediato: true,
      ...mensaje('exito', { titulo: 'Faltante registrado', texto: `${p.nombre} se agregó a Faltantes.` }, prefs),
    })
  }

  const porCodigo = (e) => {
    e.preventDefault()
    const p = buscarCodigo(codigo)
    if (!p) {
      return notify({
        tipo: 'error',
        evento: 'error',
        inmediato: true,
        ...mensaje('error', { titulo: 'Código no encontrado', texto: 'Revisa el código DIGEMID o de barras.' }, prefs),
      })
    }
    if (agregar(p)) setCodigo('')
  }

  const buscarConEnter = (e) => {
    if (e.key !== 'Enter') return
    const p = buscarCodigo(q)
    if (!p) return
    e.preventDefault()
    if (agregar(p)) setQ('')
  }

  const cobrar = () => {
    if (!caja.abierta) {
      return notify({
        tipo: 'error',
        evento: 'error',
        inmediato: true,
        ...mensaje('error', { titulo: 'La caja está cerrada', texto: 'Abre la caja desde el módulo Caja para vender.' }, prefs),
      })
    }
    if (!lines.length) return
    closeToast()
    setErrorCobro('')
    setRecibido('')
    setMetodo('Efectivo')
    setPaso(1)
  }

  const confirmar = () => {
    let rec = total
    if (metodo === 'Efectivo') {
      rec = parseFloat(recibido)
      if (Number.isNaN(rec) || rec < total) {
        setErrorCobro(`El monto recibido debe ser al menos ${money(total)}.`)
        notify({
          tipo: 'error',
          evento: 'error',
          inmediato: true,
          ...mensaje('error', { titulo: 'Monto insuficiente', texto: `El monto recibido debe ser al menos ${money(total)}.` }, prefs),
        })
        return
      }
    }
    const venta = {
      id: Date.now(), boleta: numeroBoleta, hora: nowHM(), metodo, total, recibido: rec, vuelto: r2(rec - total),
      items: lines.map((l) => ({ id: l.id, nombre: l.nombre, fabricante: l.fabricante, precio: l.precio, qty: l.qty })),
    }
    closeToast()
    completeSale(venta)
    setRecibo(venta)
    setPaso(2)
  }

  const nueva = () => {
    closeToast()
    setCart([]); setRecibo(null); setRecibido(''); setErrorCobro(''); setPaso(0)
  }

  const volver = () => {
    setPaso(0)
  }

  const bajarBoleta = () => {
    const l = recibo
    const txt = [
      `${settings.negocio.nombre} · RUC ${settings.negocio.ruc}`,
      settings.negocio.direccion,
      '--------------------------------',
      `BOLETA ${l.boleta}   ${l.hora}`,
      ...l.items.map((i) => `${i.qty} x ${i.nombre}  ${money(i.precio * i.qty)}`),
      '--------------------------------',
      `TOTAL: ${money(l.total)}`,
      `Pago: ${l.metodo}`,
      l.metodo === 'Efectivo' ? `Recibido: ${money(l.recibido)}  Vuelto: ${money(l.vuelto)}` : '',
      '',
      'Comprobante de demostración · Sin validez fiscal',
    ].join('\n')
    download(`boleta-${l.boleta}.txt`, txt)
  }

  return (
    <>
      <PageHead eyebrow="VENTAS" title="Nueva venta" sub="Agrega los productos, confirma el cobro y descarga la boleta.">
        <div className="rounded-lg border border-line bg-white px-4 py-2"><small className="text-[9px] text-muted">Boleta</small><strong>{numeroBoleta}</strong></div>
      </PageHead>

      <div className="mb-6 rounded-2xl border border-line bg-white p-4 shadow-card"><Stepper current={paso} /></div>

      {!caja.abierta && (
        <div className="mb-6 rounded-xl border border-[#fde2a7] bg-[#fff4de] p-4 text-xs font-semibold text-[#92400e]">La caja está cerrada. Abre la caja en el módulo Caja para registrar ventas.</div>
      )}

      <div className="sale-layout">
        <div className="min-w-0">
          <div className="mb-4 flex flex-col gap-4 sm:flex-row">
            <div className="flex h-10 min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-white px-4 text-muted focus-within:border-primary md:min-h-0">
              <Search size={15} aria-hidden="true" />
              <input className="min-h-[44px] min-w-0 flex-1 border-0 bg-transparent text-[13px] placeholder:text-placeholder md:min-h-0" placeholder="Busca por nombre, marca o código…" aria-label="Buscar productos" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={buscarConEnter} />
            </div>
            <button className={btnGhost} onClick={() => setCodigoOpen((o) => !o)}><Package size={14} /> Ingresar código</button>
          </div>

          {codigoOpen && (
            <form className="mb-4 flex flex-col gap-4 sm:flex-row" onSubmit={porCodigo}>
              <input className={inputCls} autoFocus placeholder="Código DIGEMID o de barras (Enter para agregar)" aria-label="Código DIGEMID o de barras" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
              <button className={btnPrimary}>Agregar</button>
            </form>
          )}

          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <strong className="text-[13px]">Productos frecuentes</strong>
              <small className="text-muted">{lista.length} productos encontrados</small>
            </div>
            <button className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center text-[10px] font-bold text-primary md:min-h-0 md:min-w-0" onClick={() => setSoloDisp((s) => !s)}>{soloDisp ? 'Solo disponibles' : 'Todos los productos'}</button>
          </div>

          <div className="product-list">
            {lista.map((p) => (
              <div className="card-pad flex flex-col items-start gap-4 rounded-2xl border border-line bg-white shadow-card sm:flex-row sm:items-center" key={p.id}>
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#e8f0ff] text-primary"><Package size={18} aria-hidden="true" /></span>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <strong className="text-[13px]">{p.nombre}</strong>
                  <small className="text-muted">{p.presentacion} · {p.fabricante}</small>
                  {p.stock <= 0 ? (
                    <span className="inline-flex h-6 w-fit items-center gap-2 self-start rounded-full bg-[#fde8e8] px-2 text-[10px] font-bold text-danger"><i aria-hidden="true" className="h-2 w-2 rounded-full bg-current" /> Sin stock</span>
                  ) : (
                    <StatusBadge producto={p} />
                  )}
                  <small className="text-xs">Stock: <b>{p.stock} u.</b></small>
                </div>
                <div className="flex w-full flex-col items-end gap-4 sm:w-auto">
                  <strong className="text-sm">{money(p.precio)}</strong>
                  {p.stock <= 0 ? (
                    <button className="inline-flex h-8 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-white px-4 text-xs font-bold text-ink transition hover:bg-[#f6f8fd] active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0 md:px-2" disabled={pendienteFaltante(p.id)} onClick={() => registrarFaltante(p)}>
                      <ClipboardList size={13} aria-hidden="true" /> {pendienteFaltante(p.id) ? 'Faltante registrado' : 'Registrar faltante'}
                    </button>
                  ) : (
                    <button className="inline-flex h-8 min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-white px-4 text-xs font-bold text-ink transition hover:bg-[#f6f8fd] active:translate-y-px disabled:opacity-50 md:min-h-0 md:min-w-0 md:px-2" disabled={p.stock <= enCarrito(p.id)} onClick={() => agregar(p)}>
                      <Plus size={13} aria-hidden="true" /> Agregar
                    </button>
                  )}
                </div>
              </div>
            ))}
            {lista.length === 0 && <div className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-white p-6 text-xs text-muted shadow-card">No se encontraron productos.</div>}
          </div>
        </div>

        <aside className="sale-cart rounded-2xl border border-line bg-white shadow-card">
          <div className="flex items-center gap-4 border-b border-line-soft px-4 py-4 text-primary md:px-6">
            <ShoppingCart size={16} />
            <div className="flex-1 text-ink">
              <strong className="block text-[13px]">Venta en curso</strong>
              <small className="text-muted">{unidades} unidad{unidades !== 1 ? 'es' : ''}</small>
            </div>
            {lines.length > 0 && <button className="ml-auto inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-xs font-bold text-red-600 md:min-h-0 md:min-w-0" onClick={vaciar}>Vaciar</button>}
          </div>

          {lines.length === 0 && <div className="flex items-center justify-center gap-2 p-6 text-xs text-muted">Agrega productos para iniciar la venta.</div>}

          {lines.map((l) => (
            <div className="flex animate-pop flex-col gap-2 border-b border-line-soft px-4 py-4 md:px-6" key={l.id}>
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <strong className="block text-xs">{l.nombre}</strong>
                  <small className="text-muted">{l.fabricante} · {money(l.precio)} c/u</small>
                </div>
                <button className="grid min-h-[44px] min-w-[44px] place-items-center rounded-lg border-0 bg-transparent p-2 text-muted hover:text-red-700 md:min-h-0 md:min-w-0" onClick={() => quitar(l.id)} aria-label={`Quitar ${l.nombre} del carrito`}><Trash2 size={14} aria-hidden="true" /></button>
              </div>
              <div className="flex items-center justify-between gap-4">
                <div className="inline-flex items-center overflow-hidden rounded-lg border border-line">
                  <button className="grid h-8 w-8 min-h-[44px] min-w-[44px] place-items-center border-0 bg-[#f6f8fd] md:min-h-0 md:min-w-0" onClick={() => cambiar(l, -1)} aria-label={`Disminuir cantidad de ${l.nombre}`}><Minus size={12} aria-hidden="true" /></button>
                  <span className="min-w-[34px] text-center text-xs font-bold">{l.qty}</span>
                  <button className="grid h-8 w-8 min-h-[44px] min-w-[44px] place-items-center border-0 bg-[#f6f8fd] md:min-h-0 md:min-w-0" onClick={() => cambiar(l, 1)} aria-label={`Aumentar cantidad de ${l.nombre}`}><Plus size={12} aria-hidden="true" /></button>
                </div>
                <strong>{money(l.precio * l.qty)}</strong>
              </div>
            </div>
          ))}

          <div className="flex flex-col gap-2 px-4 pt-4 pb-2 text-xs text-muted md:px-6">
            <div className="flex justify-between"><span>Subtotal</span><span>{money(base)}</span></div>
            <div className="flex justify-between"><span>IGV incluido</span><span>{money(igv)}</span></div>
            <div className="mt-2 flex justify-between border-t border-line-soft pt-4 text-base font-bold text-ink"><span>Total</span><span>{money(total)}</span></div>
          </div>
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(15,23,42,0.12)] md:static md:z-auto md:border-0 md:bg-transparent md:px-6 md:pt-4 md:pb-0 md:shadow-none print:hidden">
            <button className="flex h-12 min-h-[44px] min-w-[44px] w-full items-center justify-center gap-2 rounded-lg border border-transparent bg-primary px-6 text-[13px] font-bold text-white shadow-[0_6px_14px_rgba(37,99,255,0.28)] transition hover:bg-primary-dark active:translate-y-px disabled:opacity-50" disabled={!lines.length} onClick={cobrar}>
              Cobrar {money(total)} <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
          <p className="flex items-center justify-center gap-2 px-4 py-4 text-[10px] text-muted md:px-6"><ShieldCheck size={12} aria-hidden="true" /> Cobro de demostración y boleta descargable</p>
        </aside>
      </div>
      <div className="h-28 md:hidden" aria-hidden="true" />

      {paso === 1 && (
        <Modal title="Confirmar el cobro" subtitle={`Boleta ${numeroBoleta} · Cobro de demostración`} onClose={volver} width={460}>
          <div className="mb-4 rounded-xl border border-line p-2"><Stepper current={1} /></div>
          <div className="mb-4 flex items-center justify-between rounded-xl bg-gradient-to-r from-sidebar to-primary-dark px-4 py-4 text-xs font-semibold text-white md:px-6"><span>Total a cobrar</span><strong className="text-[22px]">{money(total)}</strong></div>

          <p className="mb-2 text-xs font-bold">Método de pago</p>
          <div className="mb-4 grid grid-cols-2 gap-2 md:gap-4">
            {METODOS.map((m) => {
              const Icon = ICONOS[m]
              return (
                <button key={m} className={`flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-lg border p-4 text-xs font-semibold md:min-h-0 md:min-w-0 ${metodo === m ? 'border-primary bg-[#f0f5ff] text-primary-dark' : 'border-line bg-white'}`} onClick={() => { setMetodo(m); setErrorCobro('') }} aria-pressed={metodo === m}>
                  <Icon size={14} aria-hidden="true" /> <span className="flex-1 text-left">{m}</span> {metodo === m && <Check size={14} className="text-primary-dark" aria-hidden="true" />}
                </button>
              )
            })}
          </div>

          {metodo === 'Efectivo' ? (
            <>
              <label className="flex flex-col gap-2">
                <span className="text-[11px] font-bold text-[#334155]">Monto recibido</span>
                <input className={inputCls} type="number" min="0" step="0.10" placeholder="0.00" value={recibido} autoFocus onChange={(e) => { setRecibido(e.target.value); setErrorCobro('') }} />
              </label>
              <p className="mt-4 text-xs font-semibold">
                {recibido && parseFloat(recibido) >= total
                  ? <>Vuelto: <b>{money(parseFloat(recibido) - total)}</b></>
                  : 'Ingresa el efectivo recibido para calcular el vuelto.'}
              </p>
            </>
          ) : (
            <p className="mt-4 text-xs font-semibold">Confirma cuando el cliente haya completado el pago con {metodo}.</p>
          )}
          {errorCobro && <p className="mt-2 text-[11px] font-normal not-italic text-red-600">{errorCobro}</p>}

          <div className="mt-6 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
            <button className={btnGhost} onClick={volver}>Volver al carrito</button>
            <button className={btnPrimary} onClick={confirmar}>Confirmar cobro <ChevronRight size={14} aria-hidden="true" /></button>
          </div>
        </Modal>
      )}

      {paso === 2 && recibo && (
        <Modal title="Comprobante listo" subtitle="Venta de demostración · Sin validez fiscal" onClose={nueva} width={440}>
          <div className="mb-4 rounded-xl border border-line p-2"><Stepper current={2} /></div>
          <div className="mb-4 rounded-2xl border border-[#c9ecd6] bg-[#eaf8ef] px-4 py-6 text-center text-[#14532d]">
            <span className="relative mx-auto mb-2 grid h-12 w-12 place-items-center rounded-full bg-[#166534] text-white"><Check size={22} /><Sparkles size={12} className="absolute -top-2 -right-2 text-[#22a85a]" /></span>
            <strong className="text-base">{mensajeVenta.titulo}</strong>
            <p className="mt-2 text-xs text-[#3f6b50]">{mensajeVenta.texto}</p>
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-line px-4 py-4 text-xs text-[#475569]">
            <div className="flex items-center justify-between gap-4 border-b border-line-soft pb-2 text-[13px] text-ink">
              <span className="inline-flex items-center gap-2 font-bold"><FileText size={13} /> {recibo.boleta}</span>
              <strong>{recibo.metodo}</strong>
            </div>
            {recibo.items.map((i) => (
              <div className="flex items-center justify-between gap-4" key={i.id}>
                <span>{i.qty} × {i.nombre}</span>
                <span>{money(i.precio * i.qty)}</span>
              </div>
            ))}
            <div className="mt-2 flex items-start justify-between gap-4 border-t border-line pt-4 text-ink">
              <strong>Total pagado</strong>
              <div className="text-right">
                <strong>{money(recibo.total)}</strong>
                <small className="font-normal text-muted">Vuelto: {money(recibo.vuelto)}</small>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
            <button className={btnGhost} onClick={bajarBoleta}><Download size={14} aria-hidden="true" /> Descargar boleta</button>
            <button className={btnPrimary} onClick={nueva}>Nueva venta <ChevronRight size={14} aria-hidden="true" /></button>
          </div>
        </Modal>
      )}
    </>
  )
}
