import { crearPrefs } from '../utils/sound'

export const DEMO_USERS = [
  { id: 1, email: 'admin@boticasalud.pe', pass: 'admin123' },
  { id: 2, email: 'vendedor@boticasalud.pe', pass: 'vendedor123' },
]

export const DEMO = DEMO_USERS[0]

export const CATEGORIAS = ['Analgésicos', 'Antibióticos', 'Antialérgicos', 'Gastroprotectores', 'Pediátricos', 'Otros']
export const METODOS = ['Efectivo', 'Yape', 'Plin', 'Tarjeta']

const P = (id, nombre, presentacion, fabricante, stock, lotes, venc, min, precio, codigo, lote, categoria) => ({
  id, nombre, presentacion, fabricante, stock, lotes, venc, min, precio, codigo, lote, categoria,
  barras: `77500000${String(id).padStart(5, '0')}`,
})

export const initialState = {
  auth: false,
  remember: true,
  user: {
    id: 1,
    nombre: 'Rildo C.',
    primero: 'Rildo',
    rol: 'Administrador',
    email: 'admin@boticasalud.pe',
    verReportes: true,
    avisoInicialVisto: false,
    prefs: crearPrefs(),
  },
  users: [
    {
      id: 1,
      nombre: 'Rildo C.',
      primero: 'Rildo',
      rol: 'Administrador',
      email: 'admin@boticasalud.pe',
      pass: 'admin123',
      verReportes: true,
      estado: 'Activo',
      avisoInicialVisto: false,
      prefs: crearPrefs(),
    },
    {
      id: 2,
      nombre: 'Vendedora 1',
      primero: 'Vendedora',
      rol: 'Vendedor',
      email: 'vendedor@boticasalud.pe',
      pass: 'vendedor123',
      verReportes: false,
      estado: 'Activo',
      avisoInicialVisto: false,
      prefs: crearPrefs(),
    },
  ],
  products: [
    P(1, 'Paracetamol 500 mg', 'Caja x 100', 'MK', 48, 3, '2026-10-21', 20, 9.0, 'DIG-0045', 'L-2231', 'Analgésicos'),
    P(2, 'Ibuprofeno 400 mg', 'Caja x 50', 'Genfar', 20, 2, '2026-11-08', 25, 6.5, 'DIG-0112', 'L-1980', 'Analgésicos'),
    P(3, 'Loratadina 10 mg', 'Caja x 30', 'Portugal', 8, 1, '2027-03-12', 12, 3.1, 'DIG-0230', 'L-1190', 'Antialérgicos'),
    P(4, 'Amoxicilina 500 mg', 'Caja x 100', 'MK', 6, 2, '2026-10-30', 15, 12.4, 'DIG-0190', 'L-2210', 'Antibióticos'),
    P(5, 'Omeprazol 20 mg', 'Caja x 28', 'Bayer', 75, 2, '2026-12-16', 20, 8.8, 'DIG-0310', 'L-3002', 'Gastroprotectores'),
    P(6, 'Paracetamol infantil 120 mg/5 ml', 'Jarabe 120 ml', 'Portugal', 6, 1, '2027-02-18', 15, 7.5, 'DIG-0377', 'L-4410', 'Pediátricos'),
  ],
  providers: [
    { id: 1, nombre: 'Droguería Salud Perú', ruc: '20548796512', contacto: 'María Quiroz', catalogo: 24, estado: 'Activo' },
    { id: 2, nombre: 'Distribuidora Médica SAC', ruc: '20419283746', contacto: 'Carlos Ruiz', catalogo: 18, estado: 'Activo' },
    { id: 3, nombre: 'Laboratorios Andinos', ruc: '20198765432', contacto: 'José Vargas', catalogo: 12, estado: 'Activo' },
  ],
  manufacturers: [
    { id: 1, nombre: 'MK', pais: 'Colombia', productos: 42 },
    { id: 2, nombre: 'Genfar', pais: 'Colombia', productos: 28 },
    { id: 3, nombre: 'Portugal', pais: 'Perú', productos: 16 },
    { id: 4, nombre: 'Bayer', pais: 'Alemania', productos: 12 },
  ],
  clients: [
    { id: 1, nombre: 'María Salazar', tipoDoc: 'DNI', doc: '40123876', telefono: '987 456 102', compras: 8, total: 246.8 },
    { id: 2, nombre: 'Jorge Ramírez', tipoDoc: 'DNI', doc: '70124589', telefono: '956 120 884', compras: 5, total: 138.5 },
    { id: 3, nombre: 'Ana Torres', tipoDoc: 'DNI', doc: '44870123', telefono: '915 632 771', compras: 12, total: 420.2 },
    { id: 4, nombre: 'Luis Mendoza', tipoDoc: 'DNI', doc: '72984561', telefono: '944 120 306', compras: 3, total: 64.9 },
  ],
  sales: [
    { id: 'a', hora: '14:32', boleta: 'B001-000123', unidades: 3, metodo: 'Efectivo', total: 31.2 },
    { id: 'b', hora: '14:21', boleta: 'B001-000122', unidades: 1, metodo: 'Yape', total: 8.0 },
    { id: 'c', hora: '14:09', boleta: 'B001-000121', unidades: 2, metodo: 'Efectivo', total: 12.5 },
    { id: 'd', hora: '13:58', boleta: 'B001-000120', unidades: 4, metodo: 'Tarjeta', total: 45.9 },
  ],
  boleta: 124,
  sessionSales: 0,
  alerts: [
    { id: 1, tipo: 'critico', productoId: 4, producto: 'Amoxicilina 500 mg', detalle: '6 unidades disponibles' },
    { id: 3, tipo: 'bajo', productoId: 3, producto: 'Loratadina 10 mg', detalle: '8 unidades disponibles' },
  ],
  faltantes: [],
  cart: [],
  notifications: [],
  caja: {
    abierta: true,
    desde: '08:02',
    responsable: 'Rildo C.',
    inicial: 100,
    ventas: 37,
    ventasTotal: 1248.5,
    ganancia: 312.4,
    porMetodo: { Efectivo: 742.5, Yape: 318, Plin: 120, Tarjeta: 68 },
  },
  weekly: [620, 850, 500, 980, 700, 980, 800],
  audit: [
    { id: 1, fecha: 'Hoy, 14:32', usuario: 'Rildo C.', accion: 'Venta registrada', detalle: 'B001-000123', valor: 'S/ 31.20' },
    { id: 2, fecha: 'Hoy, 12:18', usuario: 'Rildo C.', accion: 'Stock actualizado', detalle: 'Paracetamol 500 mg', valor: '+24 u.' },
    { id: 3, fecha: 'Hoy, 10:04', usuario: 'Vendedora 1', accion: 'Cliente editado', detalle: 'María Salazar', valor: '—' },
    { id: 4, fecha: 'Ayer, 18:42', usuario: 'Rildo C.', accion: 'Cierre de caja', detalle: 'Turno tarde', valor: 'S/ 1,248.50' },
  ],
  settings: {
    negocio: {
      nombre: 'Botica Salud',
      ruc: '20512345678',
      direccion: 'Av. Principal 123',
      igv: 18,
      metaDiaria: 0,
      prefsNuevos: crearPrefs(),
    },
  },
}
