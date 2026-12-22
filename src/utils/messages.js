import { stockLevel, vencimientoProximo } from './format'

const limpiar = (value, cercano) => {
  const texto = String(value ?? '')
  return cercano ? texto : texto.replace(/[¡!]/g, '').replace(/\s{2,}/g, ' ').trim()
}

export function mensaje(evento, datos = {}, prefs) {
  const cercano = prefs?.mensajes?.estilo !== 'sobrio'
  const felicita = cercano && prefs?.mensajes?.felicitaciones !== false
  const nombre = datos.nombre || ''
  const resultado = (titulo, texto) => ({ titulo: limpiar(titulo, cercano), texto: limpiar(texto, cercano) })

  switch (evento) {
    case 'bienvenida':
      return felicita
        ? resultado(`¡Qué gusto verte, ${nombre}!`, 'Tu panel de trabajo está listo.')
        : resultado(`Bienvenido, ${nombre}.`, 'Tu panel de trabajo está listo.')

    case 'venta_completada':
      return felicita
        ? resultado(`¡Buen trabajo, ${nombre}!`, 'La venta quedó registrada.')
        : resultado('Venta registrada.', 'El inventario se actualizó.')

    case 'exito':
      return resultado(
        datos.titulo || (felicita ? '¡Listo!' : 'Guardado.'),
        datos.texto || 'Los cambios se guardaron.'
      )

    case 'felicitacion_hito':
      return felicita
        ? resultado(datos.titulo || '¡Buen trabajo!', datos.texto || 'Sigue así.')
        : resultado('Hito alcanzado.', 'Objetivo completado.')

    case 'venta_pendiente':
      return resultado(
        datos.titulo || 'Tienes una venta sin finalizar',
        datos.texto || (cercano
          ? 'Hay productos en el carrito esperando el cobro.'
          : 'Venta pendiente de cobro.')
      )

    case 'advertencia':
      return resultado(
        datos.titulo || (cercano ? 'Revisa el stock' : 'Stock bajo'),
        datos.texto || (datos.cantidad != null
          ? (cercano
            ? `Quedan solo ${datos.cantidad} unidades de este producto.`
            : `Stock bajo: ${datos.cantidad} unidades.`)
          : (cercano ? 'Hay algo que necesita tu atención.' : 'Revisa el inventario.'))
      )

    case 'alerta_critica':
      return resultado(
        datos.titulo || 'Stock crítico',
        datos.texto || (cercano
          ? 'Este producto necesita reposición pronto.'
          : 'Reposición necesaria.')
      )

    case 'error':
      return resultado(
        datos.titulo || 'No se pudo completar',
        datos.texto || (cercano ? 'Corregir es 1 toque.' : 'Revisa los datos e inténtalo de nuevo.')
      )

    case 'quitar_item':
      return resultado(
        datos.titulo || 'Producto quitado',
        datos.texto || (cercano ? 'Lo quitamos del carrito.' : 'Producto retirado del carrito.')
      )

    default:
      return resultado(datos.titulo || '', datos.texto || '')
  }
}

export function mensajeRiesgo(producto, prefs) {
  if (!producto) return null
  const nivel = stockLevel(producto)

  if (nivel === 'critico') {
    return {
      tipo: 'error',
      evento: 'alerta_critica',
      ...mensaje('alerta_critica', {
        titulo: `Stock crítico: ${producto.nombre}`,
        texto: `Quedan ${producto.stock} unidades disponibles.`,
      }, prefs),
    }
  }

  if (nivel === 'aviso') {
    return {
      tipo: 'warn',
      evento: 'advertencia',
      ...mensaje('advertencia', { cantidad: producto.stock }, prefs),
    }
  }

  if (vencimientoProximo(producto.venc)) {
    return {
      tipo: 'warn',
      evento: 'advertencia',
      ...mensaje('advertencia', {
        titulo: 'Vencimiento próximo',
        texto: `${producto.nombre} vence pronto.`,
      }, prefs),
    }
  }

  return null
}
