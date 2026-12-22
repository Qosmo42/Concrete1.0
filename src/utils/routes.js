import { matchPath } from 'react-router-dom'

export const ROOT_LABEL = 'Botica Salud'

const decodeParam = (value) => {
  if (typeof value !== 'string') return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export const ROUTES = [
  { path: '/', label: ROOT_LABEL, parent: null },
  { path: '/nueva-venta', label: 'Nueva venta', parent: '/' },
  { path: '/inventario', label: 'Inventario', parent: '/' },
  { path: '/inventario/proveedores', label: 'Proveedores', parent: '/inventario' },
  { path: '/inventario/faltantes', label: 'Faltantes', parent: '/inventario' },
  {
    path: '/inventario/producto/:id',
    label: 'Producto',
    parent: '/inventario',
    resolveLabel: ({ params, state }) => (
      state?.products?.find((product) => String(product.id) === String(params.id))?.nombre || 'Producto'
    ),
  },
  { path: '/clientes', label: 'Clientes', parent: '/' },
  { path: '/fabricantes', label: 'Fabricantes', parent: '/' },
  {
    path: '/fabricantes/:nombre',
    label: 'Fabricante',
    parent: '/fabricantes',
    resolveLabel: ({ params }) => decodeParam(params.nombre) || 'Fabricante',
  },
  { path: '/reportes', label: 'Reportes', parent: '/' },
  { path: '/reportes/sanitario', label: 'Informe sanitario', parent: '/reportes' },
  { path: '/reportes/cierre', label: 'Cierre por método de pago', parent: '/reportes' },
  { path: '/caja', label: 'Caja', parent: '/' },
  { path: '/auditoria', label: 'Auditoría', parent: '/' },
  { path: '/ajustes', label: 'Ajustes', parent: '/' },
  { path: '/ajustes/avisos', label: 'Mis avisos', parent: '/ajustes' },
  { path: '/ajustes/usuarios', label: 'Usuarios y roles', parent: '/ajustes' },
  { path: '/ajustes/negocio', label: 'Negocio', parent: '/ajustes' },
]

const normalizePathname = (pathname) => {
  if (typeof pathname !== 'string' || !pathname) return '/'
  const [path] = pathname.split(/[?#]/)
  if (!path || path === '/') return '/'
  return path.replace(/\/+$/, '') || '/'
}

const findRoute = (pathname) => {
  const path = normalizePathname(pathname)
  for (const route of ROUTES) {
    const match = matchPath({ path: route.path, end: true }, path)
    if (match) return { route, params: match.params || {} }
  }
  return null
}

export function getBreadcrumbs(pathname, state) {
  const matched = findRoute(pathname)
  if (!matched) return [{ label: ROOT_LABEL, to: null, current: true }]

  const chain = [matched]
  let parentPath = matched.route.parent
  while (parentPath) {
    const parentRoute = ROUTES.find((route) => route.path === parentPath)
    if (!parentRoute) break
    chain.unshift({ route: parentRoute, params: {} })
    parentPath = parentRoute.parent
  }

  return chain.map(({ route, params }, index) => {
    const current = index === chain.length - 1
    const resolved = route.resolveLabel ? route.resolveLabel({ params, state }) : route.label
    const label = typeof resolved === 'string' && resolved.trim() ? resolved : route.label
    return {
      label,
      to: current ? null : route.path,
      current,
    }
  })
}
