import { createContext, useContext, useEffect, useReducer, useState, useCallback } from 'react'
import { initialState } from '../data/seed'
import { stockLevel, nowHM, uid, dayIndex, money, moneyC, r2, hoyISO, buildAlertasVencimiento } from '../utils/format'
import { unlockAudio, normalizePrefs, EVENTOS, VOICE_EVENTOS, stopSpeaking } from '../utils/sound'
import { mensaje, mensajeRiesgo } from '../utils/messages'

const KEY = 'botica_state_v1'
const Ctx = createContext(null)
const ALERT_TYPES = new Set(['critico', 'bajo', 'vencimiento'])

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const asObject = (value) => (isObject(value) ? value : {})
const asArray = (value, fallback) => (Array.isArray(value) ? value.filter(isObject) : fallback)
const asNumber = (value, fallback) => {
    const number = Number(value)
    return Number.isFinite(number) ? number : fallback
}
const asText = (value, fallback) => (typeof value === 'string' ? value : fallback)
const asBoolean = (value, fallback) => (typeof value === 'boolean' ? value : fallback)

function normalizeCart(raw, products) {
    if (!Array.isArray(raw) || !Array.isArray(products)) return []
    return raw.reduce((items, item) => {
        if (!isObject(item) || item.id == null) return items
        const product = products.find((p) => String(p.id) === String(item.id))
        if (!product || product.stock <= 0) return items
        if (items.some((x) => String(x.id) === String(product.id))) return items
        const qty = Math.min(product.stock, Math.max(1, Math.floor(asNumber(item.qty, 1))))
        if (qty < 1) return items
        items.push({ id: product.id, qty })
        return items
    }, [])
}

function normalizeNotifications(raw) {
    if (!Array.isArray(raw)) return []
    return raw
        .filter((item) => isObject(item) && item.id != null && typeof item.titulo === 'string')
        .slice(0, 50)
        .map((item) => ({
            id: item.id,
            tipo: asText(item.tipo, 'general'),
            titulo: asText(item.titulo, 'Notificación'),
            detalle: asText(item.detalle, ''),
            fecha: typeof item.fecha === 'number' && Number.isFinite(item.fecha)
                ? new Date(item.fecha).toISOString()
                : asText(item.fecha, ''),
            ruta: asText(item.ruta, '/'),
            usuario: asText(item.usuario, 'Sistema'),
            leidoPor: Array.isArray(item.leidoPor) ? item.leidoPor.filter((id) => id != null) : [],
        }))
}

function withExpiryAlerts(alerts, products, dismissed = []) {
    const dismissedSet = new Set((Array.isArray(dismissed) ? dismissed : []).map(String))
    const baseAlerts = (Array.isArray(alerts) ? alerts : []).filter((alert) => (
        alert.tipo !== 'vencimiento' && !String(alert.id).startsWith('venc-')
    ))
    const expiryAlerts = buildAlertasVencimiento(products)
        .filter((alert) => !dismissedSet.has(String(alert.id)))
    return [...expiryAlerts, ...baseAlerts]
}

function normalizeState(raw) {
    if (!isObject(raw)) return initialState

    const base = initialState
    const settings = asObject(raw.settings)
    const negocioRaw = asObject(settings.negocio)
    const prefsNuevos = normalizePrefs(negocioRaw.prefsNuevos, base.settings.negocio.prefsNuevos)
    const negocio = {
        ...base.settings.negocio,
        ...negocioRaw,
        nombre: asText(negocioRaw.nombre, base.settings.negocio.nombre),
        ruc: asText(negocioRaw.ruc, base.settings.negocio.ruc),
        direccion: asText(negocioRaw.direccion, base.settings.negocio.direccion),
        igv: Math.max(0, asNumber(negocioRaw.igv, base.settings.negocio.igv)),
        metaDiaria: Math.max(0, asNumber(negocioRaw.metaDiaria, base.settings.negocio.metaDiaria)),
        prefsNuevos,
    }

    const legacyFallback = normalizePrefs({
        ...prefsNuevos,
        sonido: {
            ...prefsNuevos.sonido,
            activado: asBoolean(settings.sonido, prefsNuevos.sonido.activado),
        },
        recordatorio: {
            activado: asBoolean(settings.aviso, prefsNuevos.recordatorio.activado),
            minutos: asNumber(settings.minutos, prefsNuevos.recordatorio.minutos),
            visual: asBoolean(settings.visual, prefsNuevos.recordatorio.visual),
        },
    }, prefsNuevos)

    const rawUsers = asArray(raw.users, [])
    const usersBase = rawUsers.length ? rawUsers : base.users
    const usersMerged = [
        ...usersBase,
        ...base.users.filter((baseUser) => !usersBase.some((u) => (
            String(u.id) === String(baseUser.id)
            || (typeof u.email === 'string' && u.email.toLowerCase() === baseUser.email.toLowerCase())
        ))),
    ]
    const users = usersMerged.map((u) => {
        const rol = asText(u.rol, 'Vendedor')
        const email = asText(u.email, '')
        const demo = base.users.find((baseUser) => baseUser.email.toLowerCase() === email.toLowerCase())
        return {
            ...u,
            nombre: asText(u.nombre, 'Usuario'),
            primero: asText(u.primero, asText(u.nombre, 'Usuario').split(' ')[0]),
            rol,
            email,
            pass: asText(u.pass, demo?.pass || 'demo123'),
            verReportes: asBoolean(u.verReportes, demo ? demo.verReportes : rol === 'Administrador'),
            estado: asText(u.estado, 'Activo'),
            avisoInicialVisto: asBoolean(u.avisoInicialVisto, false),
            prefs: normalizePrefs(u.prefs, legacyFallback),
        }
    })

    const rawUser = asObject(raw.user)
    const matched = users.find((u) => String(u.id) === String(rawUser.id))
        || users.find((u) => typeof rawUser.email === 'string' && u.email.toLowerCase() === rawUser.email.toLowerCase())
        || users[0]
        || base.user
    const user = {
        ...matched,
        ...rawUser,
        id: matched.id,
        nombre: asText(rawUser.nombre, matched.nombre),
        primero: asText(rawUser.primero, matched.primero),
        rol: asText(rawUser.rol, matched.rol),
        email: asText(rawUser.email, matched.email),
        verReportes: asBoolean(rawUser.verReportes, matched.verReportes),
        avisoInicialVisto: asBoolean(rawUser.avisoInicialVisto, matched.avisoInicialVisto),
        prefs: normalizePrefs(rawUser.prefs ?? matched.prefs, legacyFallback),
    }
    const usersSynced = users.map((u) => (String(u.id) === String(user.id) ? { ...u, ...user } : u))

    const caja = asObject(raw.caja)
    const porMetodo = asObject(caja.porMetodo)
    const products = asArray(raw.products, base.products).filter((product) => product.id != null && typeof product.nombre === 'string')
    const cart = normalizeCart(raw.cart, products)
    const notifications = normalizeNotifications(raw.notifications)
    const rawAlerts = Array.isArray(raw.alerts)
        ? raw.alerts.filter((alert) => (
            isObject(alert)
            && alert.id != null
            && ALERT_TYPES.has(alert.tipo)
            && typeof alert.producto === 'string'
        ))
        : base.alerts
    const dismissedAlerts = Array.isArray(raw.dismissedAlerts) ? raw.dismissedAlerts.map(String) : []
    const alerts = withExpiryAlerts(rawAlerts, products, dismissedAlerts)
    const faltantes = asArray(raw.faltantes, base.faltantes || [])
        .filter((faltante) => faltante.id != null && typeof faltante.producto === 'string')
        .map((faltante) => ({
            ...faltante,
            productoId: faltante.productoId ?? null,
            producto: asText(faltante.producto, 'Producto'),
            fecha: asText(faltante.fecha, ''),
            hora: asText(faltante.hora, ''),
            usuario: asText(faltante.usuario, 'Usuario'),
            estado: faltante.estado === 'Repuesto' ? 'Repuesto' : 'Pendiente',
        }))

    return {
        ...base,
        ...raw,
        auth: raw.auth === true,
        remember: asBoolean(raw.remember, base.remember),
        user,
        users: usersSynced,
        products,
        providers: asArray(raw.providers, base.providers),
        manufacturers: asArray(raw.manufacturers, base.manufacturers),
        clients: asArray(raw.clients, base.clients),
        sales: asArray(raw.sales, base.sales),
        alerts,
        dismissedAlerts,
        faltantes,
        cart,
        notifications,
        boleta: asNumber(raw.boleta, base.boleta),
        sessionSales: asNumber(raw.sessionSales, base.sessionSales),
        caja: {
            ...base.caja,
            ...caja,
            abierta: asBoolean(caja.abierta, base.caja.abierta),
            desde: asText(caja.desde, base.caja.desde),
            responsable: asText(caja.responsable, base.caja.responsable),
            inicial: asNumber(caja.inicial, base.caja.inicial),
            ventas: asNumber(caja.ventas, base.caja.ventas),
            ventasTotal: asNumber(caja.ventasTotal, base.caja.ventasTotal),
            ganancia: asNumber(caja.ganancia, base.caja.ganancia),
            porMetodo: Object.fromEntries(
                Object.keys(base.caja.porMetodo).map((metodo) => [
                    metodo,
                    asNumber(porMetodo[metodo], base.caja.porMetodo[metodo]),
                ])
            ),
        },
        weekly: Array.isArray(raw.weekly)
            && raw.weekly.length === base.weekly.length
            && raw.weekly.every((value) => Number.isFinite(Number(value)))
            ? raw.weekly.map(Number)
            : base.weekly,
        audit: asArray(raw.audit, base.audit),
        settings: {
            ...base.settings,
            ...settings,
            negocio,
        },
    }
}

function load() {
    try {
        const raw = localStorage.getItem(KEY)
        return raw ? normalizeState(JSON.parse(raw)) : normalizeState(initialState)
    } catch {
        return normalizeState(initialState)
    }
}

const unirDetalle = (detalle, valor) => {
    const d = typeof detalle === 'string' ? detalle.trim() : ''
    const v = typeof valor === 'string' ? valor.trim() : ''
    if (d && v && v !== '—') return `${d} · ${v}`
    return d || v || ''
}

function buildNotification(accion, detalle, valor) {
    const texto = unirDetalle(detalle, valor)
    switch (accion) {
        case 'Venta registrada':
            return { tipo: 'venta', titulo: 'Venta registrada', detalle: texto, ruta: '/caja' }
        case 'Venta anulada':
            return { tipo: 'venta', titulo: 'Venta anulada', detalle: texto, ruta: '/caja' }
        case 'Stock actualizado':
            return { tipo: 'stock', titulo: 'Stock actualizado', detalle: texto, ruta: '/inventario' }
        case 'Producto creado':
            return { tipo: 'producto', titulo: 'Producto creado', detalle: texto, ruta: '/inventario' }
        case 'Cliente creado':
            return { tipo: 'cliente', titulo: 'Cliente creado', detalle: 'Se registró un nuevo cliente.', ruta: '/clientes' }
        case 'Proveedor creado':
            return { tipo: 'proveedor', titulo: 'Proveedor creado', detalle: texto, ruta: '/inventario/proveedores' }
        case 'Fabricante creado':
            return { tipo: 'fabricante', titulo: 'Fabricante creado', detalle: texto, ruta: '/fabricantes' }
        case 'Apertura de caja':
            return { tipo: 'caja', titulo: 'Caja abierta', detalle: texto, ruta: '/caja' }
        case 'Cierre de caja':
            return { tipo: 'caja', titulo: 'Caja cerrada', detalle: texto, ruta: '/caja' }
        case 'Ajustes guardados':
            return { tipo: 'ajustes', titulo: 'Ajustes guardados', detalle: texto, ruta: '/ajustes/negocio' }
        case 'Usuario creado':
            return { tipo: 'usuario', titulo: 'Usuario creado', detalle: texto, ruta: '/ajustes/usuarios' }
        case 'Faltante registrado':
            return { tipo: 'faltante', titulo: 'Faltante registrado', detalle: texto, ruta: '/inventario/faltantes' }
        default:
            if (accion.startsWith('Movimiento de caja')) {
                return { tipo: 'caja', titulo: 'Movimiento de caja', detalle: texto, ruta: '/caja' }
            }
            return null
    }
}

const audit = (s, a, accion, detalle, valor = '—') => {
    const entrada = { id: a.id, fecha: `Hoy, ${a.hora}`, usuario: s.user.nombre, accion, detalle, valor }
    const meta = buildNotification(accion, detalle, valor)
    const actuales = Array.isArray(s.notifications) ? s.notifications : []
    const notifications = meta
        ? [{
            id: a.id,
            ...meta,
            fecha: typeof a.timestamp === 'number' && Number.isFinite(a.timestamp)
                ? new Date(a.timestamp).toISOString()
                : new Date().toISOString(),
            usuario: s.user.nombre,
            leidoPor: [],
        }, ...actuales].slice(0, 50)
        : actuales
    return {
        ...s,
        audit: [entrada, ...s.audit],
        notifications,
    }
}

const saldo = (c) => c.inicial + Object.values(c.porMetodo).reduce((x, y) => x + y, 0)

function cambiosImportantes(prev, next) {
    if (!prev) return true
    if (prev.sonido?.activado !== next.sonido.activado) return true
    if (prev.voz?.activada !== next.voz.activada) return true
    if (prev.voz?.volumen !== next.voz.volumen) return true
    if (prev.voz?.velocidad !== next.voz.velocidad) return true
    if (prev.voz?.voiceURI !== next.voz.voiceURI) return true
    if (prev.vibracion?.activada !== next.vibracion.activada) return true
    if (prev.mensajes?.felicitaciones !== next.mensajes.felicitaciones) return true
    if (prev.mensajes?.estilo !== next.mensajes.estilo) return true
    if (prev.recordatorio?.activado !== next.recordatorio.activado) return true
    if (prev.recordatorio?.minutos !== next.recordatorio.minutos) return true
    if (prev.recordatorio?.visual !== next.recordatorio.visual) return true
    if (VOICE_EVENTOS.some((evento) => (prev.voz?.eventos?.[evento] ?? false) !== next.voz.eventos[evento])) return true
    return EVENTOS.some((evento) => (prev.sonido?.eventos?.[evento] ?? true) !== next.sonido.eventos[evento])
}

function detalleCambios(prev, next) {
    const cambios = []
    if (prev?.sonido?.activado !== next.sonido.activado) cambios.push(next.sonido.activado ? 'Sonidos activados' : 'Sonidos silenciados')
    if (prev?.voz?.activada !== next.voz.activada) cambios.push(next.voz.activada ? 'Voz activada' : 'Voz desactivada')
    if (prev?.voz?.volumen !== next.voz.volumen) cambios.push(`Volumen de voz ${Math.round(next.voz.volumen)}%`)
    if (prev?.voz?.velocidad !== next.voz.velocidad) cambios.push(`Velocidad de voz ${Number(next.voz.velocidad).toFixed(2)}x`)
    if (prev?.voz?.voiceURI !== next.voz.voiceURI) cambios.push('Voz del sistema actualizada')
    if (prev?.mensajes?.felicitaciones !== next.mensajes.felicitaciones) cambios.push(next.mensajes.felicitaciones ? 'Felicitaciones activadas' : 'Felicitaciones desactivadas')
    if (prev?.mensajes?.estilo !== next.mensajes.estilo) cambios.push(`Estilo ${next.mensajes.estilo}`)
    if (prev?.vibracion?.activada !== next.vibracion.activada) cambios.push(next.vibracion.activada ? 'Vibración activada' : 'Vibración desactivada')
    if (prev?.recordatorio?.activado !== next.recordatorio.activado) cambios.push(next.recordatorio.activado ? 'Recordatorio activado' : 'Recordatorio desactivado')
    if (prev?.recordatorio?.minutos !== next.recordatorio.minutos) cambios.push(`Recordatorio ${next.recordatorio.minutos} min`)
    if (prev?.recordatorio?.visual !== next.recordatorio.visual) cambios.push(next.recordatorio.visual ? 'Aviso visual activado' : 'Aviso visual desactivado')
    if (VOICE_EVENTOS.some((evento) => (prev?.voz?.eventos?.[evento] ?? false) !== next.voz.eventos[evento])) cambios.push('Eventos de voz ajustados')
    if (EVENTOS.some((evento) => (prev?.sonido?.eventos?.[evento] ?? true) !== next.sonido.eventos[evento])) cambios.push('Eventos de sonido ajustados')
    return cambios.join(' · ') || 'Preferencias actualizadas'
}

function reducer(s, a) {
    switch (a.type) {
        case 'LOGIN': {
            const account = s.users.find((u) => String(u.id) === String(a.userId)) || s.users[0]
            if (!account) return { ...s, auth: true, remember: a.remember, sessionSales: 0 }
            const prefs = normalizePrefs(account.prefs, s.settings.negocio.prefsNuevos)
            const user = { ...account, prefs, avisoInicialVisto: true }
            return {
                ...s,
                auth: true,
                remember: a.remember,
                sessionSales: 0,
                user,
                users: s.users.map((u) => (u.id === user.id ? user : u)),
            }
        }
        case 'LOGOUT':
            return { ...s, auth: false }

        case 'SET_PREFS': {
            const prefs = normalizePrefs(a.prefs, s.settings.negocio.prefsNuevos)
            const prev = s.user.prefs
            const next = {
                ...s,
                user: { ...s.user, prefs },
                users: s.users.map((u) => (u.id === s.user.id ? { ...u, prefs } : u)),
            }
            return cambiosImportantes(prev, prefs)
                ? audit(next, a, 'Preferencias de avisos actualizadas', a.detalle || detalleCambios(prev, prefs))
                : next
        }
        case 'MARCAR_AVISO_INICIAL':
            return {
                ...s,
                user: { ...s.user, avisoInicialVisto: true },
                users: s.users.map((u) => (u.id === s.user.id ? { ...u, avisoInicialVisto: true } : u)),
            }

        case 'ADD_PRODUCT': {
            const p = a.producto
            const products = [...s.products, p]
            return audit(
                {
                    ...s,
                    products,
                    alerts: withExpiryAlerts(s.alerts, products, s.dismissedAlerts),
                    manufacturers: s.manufacturers.map((m) => (m.nombre === p.fabricante ? { ...m, productos: m.productos + 1 } : m)),
                },
                a, 'Producto creado', p.nombre, `${p.stock} u.`
            )
        }
        case 'ADD_USER': {
            const usuario = a.usuario
            const email = asText(usuario.email, '').trim().toLowerCase()
            if (!email || s.users.some((u) => u.email.toLowerCase() === email)) return s
            const rol = asText(usuario.rol, 'Vendedor')
            const nombre = asText(usuario.nombre, 'Usuario')
            const nuevo = {
                ...usuario,
                id: usuario.id ?? a.id,
                nombre,
                primero: asText(usuario.primero, nombre.split(' ')[0]),
                rol,
                email,
                pass: asText(usuario.pass, 'demo123'),
                verReportes: asBoolean(usuario.verReportes, rol === 'Administrador'),
                estado: 'Activo',
                avisoInicialVisto: false,
                prefs: normalizePrefs(usuario.prefs, s.settings.negocio.prefsNuevos),
            }
            return audit({ ...s, users: [...s.users, nuevo] }, a, 'Usuario creado', nuevo.nombre, `${nuevo.rol} · ${nuevo.email}`)
        }
        case 'RESTOCK': {
            const products = s.products.map((p) => (p.id === a.productId ? { ...p, stock: p.stock + a.qty } : p))
            const p = products.find((x) => x.id === a.productId)
            const ok = stockLevel(p) === 'normal'
            return audit(
                {
                    ...s,
                    products,
                    alerts: withExpiryAlerts(
                        ok ? s.alerts.filter((x) => !(x.productoId === p.id && x.tipo !== 'vencimiento')) : s.alerts,
                        products,
                        s.dismissedAlerts
                    ),
                },
                a, 'Stock actualizado', p.nombre, `+${a.qty} u.`
            )
        }
        case 'ADD_FALTANTE': {
            const p = s.products.find((x) => String(x.id) === String(a.productoId))
            if (!p) return s
            if (s.faltantes.some((f) => String(f.productoId) === String(p.id) && f.estado === 'Pendiente')) return s
            const faltante = {
                id: a.id,
                productoId: p.id,
                producto: p.nombre,
                fecha: a.fecha || hoyISO(),
                hora: a.hora,
                usuario: s.user.nombre,
                estado: 'Pendiente',
            }
            return audit({ ...s, faltantes: [faltante, ...s.faltantes] }, a, 'Faltante registrado', p.nombre, 'Pendiente')
        }
        case 'FALTANTE_REPUESTO': {
            const faltante = s.faltantes.find((f) => String(f.id) === String(a.faltanteId))
            if (!faltante || faltante.estado === 'Repuesto') return s
            const faltantes = s.faltantes.map((f) => (
                String(f.id) === String(faltante.id)
                    ? { ...f, estado: 'Repuesto', repuestoPor: s.user.nombre, repuestoHora: a.hora }
                    : f
            ))
            return audit({ ...s, faltantes }, a, 'Faltante repuesto', faltante.producto, 'Repuesto')
        }
        case 'ADD_CLIENT':
            return audit({ ...s, clients: [...s.clients, a.cliente] }, a, 'Cliente creado', a.cliente.nombre)
        case 'CART_SET':
            return { ...s, cart: normalizeCart(a.cart, s.products) }
        case 'NOTIF_MARCAR': {
            const userId = s.user.id
            const notification = s.notifications.find((n) => String(n.id) === String(a.notificationId))
            if (!notification || (notification.leidoPor || []).some((id) => String(id) === String(userId))) return s
            return {
                ...s,
                notifications: s.notifications.map((n) => (
                    String(n.id) === String(notification.id)
                        ? { ...n, leidoPor: [...(n.leidoPor || []), userId] }
                        : n
                )),
            }
        }
        case 'NOTIF_MARCAR_TODAS': {
            const userId = s.user.id
            let cambio = false
            const notifications = s.notifications.map((n) => {
                if ((n.leidoPor || []).some((id) => String(id) === String(userId))) return n
                cambio = true
                return { ...n, leidoPor: [...(n.leidoPor || []), userId] }
            })
            return cambio ? { ...s, notifications } : s
        }
        case 'NOTIF_LIMPIAR':
            return s.notifications?.length ? { ...s, notifications: [] } : s
        case 'ADD_PROVIDER':
            return audit({ ...s, providers: [...s.providers, a.proveedor] }, a, 'Proveedor creado', a.proveedor.nombre)
        case 'ADD_MANUFACTURER':
            return audit({ ...s, manufacturers: [...s.manufacturers, a.fabricante] }, a, 'Fabricante creado', a.fabricante.nombre)

        case 'SALE': {
            const v = a.venta
            const qty = Object.fromEntries(v.items.map((i) => [i.id, i.qty]))
            const products = s.products.map((p) => (qty[p.id] ? { ...p, stock: p.stock - qty[p.id] } : p))
            let alerts = [...s.alerts]
            products.filter((p) => qty[p.id]).forEach((p) => {
                const lvl = stockLevel(p)
                if (lvl === 'normal') return
                alerts = alerts.filter((x) => !(x.productoId === p.id && x.tipo !== 'vencimiento'))
                alerts.unshift({
                    id: `${a.id}-${p.id}`,
                    tipo: lvl === 'critico' ? 'critico' : 'bajo',
                    productoId: p.id,
                    producto: p.nombre,
                    detalle: `${p.stock} unidades disponibles`,
                })
            })
            const unidades = v.items.reduce((t, i) => t + i.qty, 0)
            const caja = {
                ...s.caja,
                ventas: s.caja.ventas + 1,
                ventasTotal: r2(s.caja.ventasTotal + v.total),
                ganancia: r2(s.caja.ganancia + v.total * 0.25),
                porMetodo: { ...s.caja.porMetodo, [v.metodo]: r2(s.caja.porMetodo[v.metodo] + v.total) },
            }
            return audit(
                {
                    ...s, products, alerts: withExpiryAlerts(alerts, products, s.dismissedAlerts), caja, cart: [],
                    weekly: s.weekly.map((x, i) => (i === a.dia ? r2(x + v.total) : x)),
                    sales: [{ id: v.id, hora: v.hora, boleta: v.boleta, unidades, metodo: v.metodo, total: v.total }, ...s.sales],
                    boleta: s.boleta + 1,
                    sessionSales: s.sessionSales + 1,
                },
                a, 'Venta registrada', v.boleta, money(v.total)
            )
        }
        case 'DISMISS_ALERT': {
            const alerta = s.alerts.find((x) => String(x.id) === String(a.alertId))
            const auto = alerta && (alerta.tipo === 'vencimiento' || String(alerta.id).startsWith('venc-'))
            const dismissedAlerts = auto
                ? [...new Set([...(s.dismissedAlerts || []), String(alerta.id)])]
                : (s.dismissedAlerts || [])
            return {
                ...s,
                dismissedAlerts,
                alerts: withExpiryAlerts(
                    s.alerts.filter((x) => String(x.id) !== String(a.alertId)),
                    s.products,
                    dismissedAlerts
                ),
            }
        }
        case 'REFRESH_ALERTS': {
            const alerts = withExpiryAlerts(s.alerts, s.products, s.dismissedAlerts)
            return JSON.stringify(alerts) === JSON.stringify(s.alerts) ? s : { ...s, alerts }
        }

        case 'CAJA_CERRAR':
            return audit({ ...s, caja: { ...s.caja, abierta: false } }, a, 'Cierre de caja', 'Turno cerrado', moneyC(saldo(s.caja)))
        case 'CAJA_ABRIR':
            return audit(
                {
                    ...s,
                    caja: {
                        abierta: true, desde: a.hora, responsable: s.user.nombre, inicial: a.inicial, ventas: 0, ventasTotal: 0, ganancia: 0,
                        porMetodo: { Efectivo: 0, Yape: 0, Plin: 0, Tarjeta: 0 },
                    },
                },
                a, 'Apertura de caja', 'Nuevo turno', moneyC(a.inicial)
            )
        case 'CAJA_MOV': {
            const signo = a.tipo === 'Ingreso' ? 1 : -1
            return audit(
                { ...s, caja: { ...s.caja, porMetodo: { ...s.caja.porMetodo, [a.metodo]: r2(Math.max(0, s.caja.porMetodo[a.metodo] + signo * a.monto)) } } },
                a, `Movimiento de caja (${a.tipo.toLowerCase()})`, a.metodo, `${signo > 0 ? '+' : '-'}${money(a.monto)}`
            )
        }
        case 'SETTINGS': {
            const settings = {
                ...a.settings,
                negocio: {
                    ...a.settings.negocio,
                    prefsNuevos: normalizePrefs(a.settings.negocio?.prefsNuevos, s.settings.negocio.prefsNuevos),
                },
            }
            return audit({ ...s, settings }, a, 'Ajustes guardados', 'Configuración')
        }
        case 'LOG':
            return audit(s, a, a.accion, a.detalle, a.valor)
        case 'RESET':
            return normalizeState({ ...initialState, auth: true, remember: s.remember })
        default:
            return s
    }
}

export function StoreProvider({ children }) {
    const [state, dispatch] = useReducer(reducer, undefined, load)
    const [toasts, setToasts] = useState([])
    const toast = toasts[0] || null

    useEffect(() => {
        try {
            localStorage.setItem(KEY, JSON.stringify(state.remember ? state : { ...state, auth: false }))
        } catch { /* almacenamiento lleno o bloqueado */ }
    }, [state])

    useEffect(() => {
        const unlock = () => unlockAudio()
        window.addEventListener('pointerdown', unlock, { once: true, passive: true })
        window.addEventListener('keydown', unlock, { once: true })
        return () => {
            window.removeEventListener('pointerdown', unlock)
            window.removeEventListener('keydown', unlock)
        }
    }, [])

    useEffect(() => {
        const refrescar = () => dispatch({ type: 'REFRESH_ALERTS' })
        refrescar()
        const timer = window.setInterval(refrescar, 60000)
        window.addEventListener('focus', refrescar)
        return () => {
            window.clearInterval(timer)
            window.removeEventListener('focus', refrescar)
        }
    }, [])

    const notify = useCallback((t) => {
        if (!t) return
        const { silencio = false, evento, tipo: tipoRaw, inmediato = false, ...rest } = t
        const tipo = tipoRaw || 'ok'
        const eventoFinal = evento || (tipo === 'warn' ? 'advertencia' : tipo === 'error' ? 'error' : 'exito')
        const nuevo = { id: uid(), tipo, evento: eventoFinal, silencio, ...rest }
        const prioritario = inmediato || tipo === 'error' || eventoFinal === 'exito'
        setToasts((cola) => (prioritario ? [nuevo] : [...cola, nuevo]))
    }, [])

    const closeToast = useCallback(() => setToasts((cola) => cola.slice(1)), [])

    const act = (type, payload = {}) => dispatch({ type, id: uid(), hora: nowHM(), timestamp: Date.now(), ...payload })

    const setPrefs = useCallback((prefs) => {
        dispatch({ type: 'SET_PREFS', id: uid(), hora: nowHM(), prefs })
    }, [])

    const toggleSonido = useCallback(() => {
        const prefs = state.user.prefs
        const sonidoActivo = prefs.sonido?.activado !== false
        const vozActiva = prefs.voz?.activada !== false
        const activar = !(sonidoActivo || vozActiva)
        if (!activar) stopSpeaking()
        setPrefs({
            ...prefs,
            sonido: { ...prefs.sonido, activado: activar },
            voz: { ...(prefs.voz || {}), activada: activar },
        })
    }, [state.user.prefs, setPrefs])

    const login = useCallback((userId, remember) => {
        const account = state.users.find((u) => String(u.id) === String(userId)) || state.users[0]
        if (!account) return
        const primerIngreso = !account.avisoInicialVisto
        const prefs = normalizePrefs(account.prefs, state.settings.negocio.prefsNuevos)

        dispatch({ type: 'LOGIN', id: uid(), hora: nowHM(), userId: account.id, remember })
        notify({
            tipo: 'ok',
            evento: 'bienvenida',
            ...mensaje('bienvenida', { nombre: account.primero }, prefs),
        })

        if (primerIngreso) {
            const silenciar = () => {
                stopSpeaking()
                dispatch({
                    type: 'SET_PREFS',
                    id: uid(),
                    hora: nowHM(),
                    prefs: {
                        ...prefs,
                        sonido: { ...prefs.sonido, activado: false },
                        voz: { ...(prefs.voz || {}), activada: false },
                    },
                    detalle: 'Sonidos y voz silenciados desde el aviso inicial',
                })
            }
            notify({
                tipo: 'ok',
                silencio: true,
                duracion: 9000,
                titulo: 'Activamos sonidos y voz suaves',
                texto: 'Puedes ajustar sonidos y voz cuando quieras en Ajustes → Mis avisos',
                accion: { label: 'Silenciar', onClick: silenciar },
            })
        }
    }, [state.users, state.settings.negocio.prefsNuevos, notify])

    const completeSale = useCallback((venta) => {
        const prefs = state.user.prefs
        const nombre = state.user.primero || state.user.nombre || ''
        const primera = state.sessionSales === 0
        const meta = Number(state.settings.negocio.metaDiaria) || 0
        const totalAntes = state.caja.ventasTotal
        const alcanzaMeta = meta > 0 && totalAntes < meta && totalAntes + venta.total >= meta

        const riesgos = venta.items
            .map((item) => {
                const producto = state.products.find((p) => p.id === item.id)
                if (!producto) return null
                return mensajeRiesgo({ ...producto, stock: producto.stock - item.qty }, prefs)
            })
            .filter(Boolean)
        const critico = riesgos.find((r) => r.evento === 'alerta_critica')
        const advertencia = riesgos.find((r) => r.evento === 'advertencia')

        dispatch({ type: 'SALE', id: uid(), hora: nowHM(), timestamp: Date.now(), venta, dia: dayIndex() })

        notify({
            tipo: 'ok',
            evento: 'venta_completada',
            ...mensaje('venta_completada', { nombre }, prefs),
        })

        if (primera || alcanzaMeta) {
            notify({
                tipo: 'ok',
                evento: 'felicitacion_hito',
                ...mensaje('felicitacion_hito', {
                    texto: primera ? 'Primera venta de la jornada registrada.' : 'Meta diaria alcanzada.',
                }, prefs),
            })
        }

        if (critico) notify(critico)
        else if (advertencia) notify(advertencia)
    }, [state.user.prefs, state.user.primero, state.user.nombre, state.sessionSales, state.settings.negocio.metaDiaria, state.caja.ventasTotal, state.products, notify])

    const api = {
        state, toast, notify, closeToast, login, setPrefs, toggleSonido,
        setCart: (cart) => dispatch({ type: 'CART_SET', cart }),
        marcarLeida: (notificationId) => dispatch({ type: 'NOTIF_MARCAR', notificationId }),
        marcarTodasLeidas: () => dispatch({ type: 'NOTIF_MARCAR_TODAS' }),
        limpiar: () => dispatch({ type: 'NOTIF_LIMPIAR' }),
        logout: () => act('LOGOUT'),
        addProduct: (producto) => act('ADD_PRODUCT', { producto: { ...producto, id: uid() } }),
        addUser: (usuario) => act('ADD_USER', { usuario: { ...usuario, id: uid(), email: String(usuario.email || '').trim().toLowerCase() } }),
        restock: (productId, qty) => act('RESTOCK', { productId, qty }),
        addClient: (cliente) => act('ADD_CLIENT', { cliente: { ...cliente, id: uid(), compras: 0, total: 0 } }),
        addProvider: (proveedor) => act('ADD_PROVIDER', { proveedor: { ...proveedor, id: uid(), catalogo: 0, estado: 'Activo' } }),
        addManufacturer: (fabricante) => act('ADD_MANUFACTURER', { fabricante: { ...fabricante, id: uid(), productos: 0 } }),
        addFaltante: (producto) => act('ADD_FALTANTE', { productoId: producto.id, fecha: hoyISO() }),
        marcarFaltanteRepuesto: (faltanteId) => act('FALTANTE_REPUESTO', { faltanteId }),
        completeSale,
        dismissAlert: (alertId) => act('DISMISS_ALERT', { alertId }),
        cerrarCaja: () => act('CAJA_CERRAR'),
        abrirCaja: (inicial) => act('CAJA_ABRIR', { inicial }),
        movimiento: (tipo, metodo, monto) => act('CAJA_MOV', { tipo, metodo, monto }),
        saveSettings: (settings) => act('SETTINGS', { settings }),
        log: (accion, detalle, valor) => act('LOG', { accion, detalle, valor }),
        resetDemo: () => act('RESET'),
    }
    return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export const useStore = () => useContext(Ctx)
export { saldo }
