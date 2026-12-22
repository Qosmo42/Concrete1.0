/**
 * La gama CHUKITO Cycles. Cada bici se dibuja en código a partir de su geometría
 * real (en metros y grados), así que agregar un modelo es agregar un objeto aquí.
 */
export type Style = 'diamante' | 'baja' | 'doble' | 'bmx' | 'cargo' | 'plegable'
export type Bars = 'ruta' | 'gravel' | 'plano' | 'riser' | 'crono' | 'bmx' | 'urbano' | 'pista'

export interface Geometry {
  /** radio de rueda con llanta, en metros */
  wheel: number
  /** ancho de la llanta */
  tire: number
  /** radio de la rueda trasera si es distinta */
  wheelRear?: number
  chainstay: number
  bbDrop: number
  seatTube: number
  seatAngle: number
  headAngle: number
  stack: number
  reach: number
  headTube: number
  forkOffset: number
  /** altura del sillín sobre el eje del pedal */
  saddle: number
  /** grosor de los tubos */
  tube: number
}

export interface Bike {
  id: string
  name: string
  family: 'Ruta' | 'Gravel' | 'Montaña' | 'Ciudad' | 'Eléctrica' | 'Especial'
  tagline: string
  style: Style
  bars: Bars
  geo: Geometry
  suspension?: { fork: number; rear?: number }
  electric?: boolean
  fenders?: boolean
  rack?: boolean
  discRear?: boolean
  deepRims?: boolean
  spokes: number
  price: number
  specs: { label: string; value: string }[]
  defaults: { frame: string; accent: string }
}

const road: Geometry = { wheel: 0.345, tire: 0.028, chainstay: 0.408, bbDrop: 0.072, seatTube: 0.5, seatAngle: 73.5, headAngle: 73, stack: 0.555, reach: 0.385, headTube: 0.14, forkOffset: 0.045, saddle: 0.72, tube: 0.019 }
const mtb: Geometry = { wheel: 0.37, tire: 0.06, chainstay: 0.435, bbDrop: 0.03, seatTube: 0.43, seatAngle: 76, headAngle: 65.5, stack: 0.625, reach: 0.47, headTube: 0.11, forkOffset: 0.044, saddle: 0.7, tube: 0.024 }

export const fleet: Bike[] = [
  {
    id: 'aero-08', name: 'AERO 08', family: 'Ruta', tagline: 'Aerodinámica de carbono para ir rápido en plano',
    style: 'diamante', bars: 'ruta', geo: road, spokes: 24, deepRims: true, price: 18900000,
    specs: [{ label: 'Peso', value: '6,9 kg' }, { label: 'Grupo', value: '2×12 electrónico' }, { label: 'Ruedas', value: 'Carbono 50 mm' }, { label: 'Llantas', value: '700×28c' }],
    defaults: { frame: 'plata', accent: 'naranja' },
  },
  {
    id: 'climb-06', name: 'CLIMB 06', family: 'Ruta', tagline: 'La más liviana de la gama, para las subidas largas',
    style: 'diamante', bars: 'ruta', geo: { ...road, tube: 0.016, stack: 0.565, reach: 0.38 }, spokes: 20, price: 16400000,
    specs: [{ label: 'Peso', value: '6,6 kg' }, { label: 'Grupo', value: '2×12 electrónico' }, { label: 'Ruedas', value: 'Carbono 35 mm' }, { label: 'Llantas', value: '700×26c' }],
    defaults: { frame: 'negro', accent: 'amarillo' },
  },
  {
    id: 'crono-tt', name: 'CRONO TT', family: 'Ruta', tagline: 'Contrarreloj y triatlón, con rueda lenticular',
    style: 'diamante', bars: 'crono', geo: { ...road, seatAngle: 78, stack: 0.5, reach: 0.43, tube: 0.022 }, spokes: 18, deepRims: true, discRear: true, price: 24800000,
    specs: [{ label: 'Peso', value: '8,4 kg' }, { label: 'Grupo', value: '1×12 electrónico' }, { label: 'Ruedas', value: 'Lenticular + 80 mm' }, { label: 'Uso', value: 'Contrarreloj' }],
    defaults: { frame: 'negro', accent: 'magenta' },
  },
  {
    id: 'pista-fix', name: 'PISTA FIX', family: 'Ruta', tagline: 'Piñón fijo y sin frenos, para el velódromo',
    style: 'diamante', bars: 'pista', geo: { ...road, chainstay: 0.385, seatAngle: 75, headAngle: 74.5, stack: 0.53 }, spokes: 32, price: 5900000,
    specs: [{ label: 'Peso', value: '7,8 kg' }, { label: 'Transmisión', value: 'Piñón fijo 48×15' }, { label: 'Frenos', value: 'Ninguno (pista)' }, { label: 'Marco', value: 'Aluminio 7005' }],
    defaults: { frame: 'cian', accent: 'blanco' },
  },
  {
    id: 'grvl-x', name: 'GRVL X', family: 'Gravel', tagline: 'Carretera, destapado y viajes largos',
    style: 'diamante', bars: 'gravel', geo: { ...road, wheel: 0.355, tire: 0.042, chainstay: 0.425, headAngle: 71, stack: 0.585, reach: 0.38, forkOffset: 0.05 }, spokes: 24, price: 12700000,
    specs: [{ label: 'Peso', value: '8,9 kg' }, { label: 'Grupo', value: '1×12 mecánico' }, { label: 'Llantas', value: '700×42c' }, { label: 'Montajes', value: 'Parrilla y 3 caramañolas' }],
    defaults: { frame: 'verde', accent: 'naranja' },
  },
  {
    id: 'xc-100', name: 'XC 100', family: 'Montaña', tagline: 'Rígida de rin 29 para carreras de cross country',
    style: 'diamante', bars: 'plano', geo: { ...mtb, headAngle: 68, reach: 0.45, seatAngle: 74 }, suspension: { fork: 0.1 }, spokes: 28, price: 11200000,
    specs: [{ label: 'Peso', value: '9,8 kg' }, { label: 'Suspensión', value: 'Delantera 100 mm' }, { label: 'Rin', value: '29"' }, { label: 'Grupo', value: '1×12' }],
    defaults: { frame: 'amarillo', accent: 'negro' },
  },
  {
    id: 'trail-140', name: 'TRAIL 140', family: 'Montaña', tagline: 'Doble suspensión para la montaña de todos los días',
    style: 'doble', bars: 'riser', geo: mtb, suspension: { fork: 0.14, rear: 0.14 }, spokes: 32, price: 17500000,
    specs: [{ label: 'Peso', value: '13,9 kg' }, { label: 'Suspensión', value: '140 / 140 mm' }, { label: 'Rin', value: '29"' }, { label: 'Tija', value: 'Telescópica 170 mm' }],
    defaults: { frame: 'magenta', accent: 'negro' },
  },
  {
    id: 'enduro-170', name: 'ENDURO 170', family: 'Montaña', tagline: 'Recorrido largo para bajar rápido',
    style: 'doble', bars: 'riser', geo: { ...mtb, wheelRear: 0.35, headAngle: 63.5, reach: 0.48, tube: 0.028, tire: 0.064 }, suspension: { fork: 0.17, rear: 0.17 }, spokes: 32, price: 21900000,
    specs: [{ label: 'Peso', value: '16,2 kg' }, { label: 'Suspensión', value: '170 / 170 mm' }, { label: 'Rin', value: 'Mullet 29" / 27,5"' }, { label: 'Frenos', value: '4 pistones, 220 mm' }],
    defaults: { frame: 'negro', accent: 'cian' },
  },
  {
    id: 'fat-48', name: 'FAT 4.8', family: 'Montaña', tagline: 'Llantas de 4,8 pulgadas para arena y barro',
    style: 'diamante', bars: 'riser', geo: { ...mtb, wheel: 0.375, tire: 0.12, headAngle: 69, chainstay: 0.45, tube: 0.026 }, spokes: 32, price: 9800000,
    specs: [{ label: 'Peso', value: '15,1 kg' }, { label: 'Llantas', value: '26×4,8"' }, { label: 'Suspensión', value: 'Rígida' }, { label: 'Grupo', value: '1×11' }],
    defaults: { frame: 'naranja', accent: 'negro' },
  },
  {
    id: 'urbana', name: 'URBANA', family: 'Ciudad', tagline: 'Marco bajo, guardabarros y parrilla',
    style: 'baja', bars: 'urbano', geo: { ...road, wheel: 0.35, tire: 0.04, headAngle: 70, stack: 0.68, reach: 0.34, seatAngle: 72, tube: 0.022 }, fenders: true, rack: true, spokes: 32, price: 3900000,
    specs: [{ label: 'Peso', value: '14,5 kg' }, { label: 'Cambios', value: '8 internos' }, { label: 'Extras', value: 'Luces y canasta' }, { label: 'Marco', value: 'Aluminio paso bajo' }],
    defaults: { frame: 'blanco', accent: 'magenta' },
  },
  {
    id: 'e-city', name: 'E-CITY', family: 'Eléctrica', tagline: 'Eléctrica urbana con 90 km de autonomía',
    style: 'baja', bars: 'urbano', geo: { ...road, wheel: 0.35, tire: 0.045, headAngle: 70, stack: 0.68, reach: 0.35, seatAngle: 72, tube: 0.028 }, electric: true, fenders: true, rack: true, spokes: 32, price: 9600000,
    specs: [{ label: 'Motor', value: 'Central 250 W, 75 Nm' }, { label: 'Batería', value: '625 Wh integrada' }, { label: 'Autonomía', value: 'Hasta 90 km' }, { label: 'Peso', value: '24 kg' }],
    defaults: { frame: 'gris', accent: 'cian' },
  },
  {
    id: 'e-trail', name: 'E-TRAIL', family: 'Eléctrica', tagline: 'Montaña eléctrica para subir lo que antes caminabas',
    style: 'doble', bars: 'riser', geo: { ...mtb, tube: 0.032, tire: 0.064 }, suspension: { fork: 0.15, rear: 0.15 }, electric: true, spokes: 32, price: 26500000,
    specs: [{ label: 'Motor', value: 'Central 250 W, 85 Nm' }, { label: 'Batería', value: '750 Wh' }, { label: 'Suspensión', value: '150 / 150 mm' }, { label: 'Peso', value: '23,8 kg' }],
    defaults: { frame: 'verde', accent: 'amarillo' },
  },
  {
    id: 'cargo-l', name: 'CARGO L', family: 'Eléctrica', tagline: 'Cola larga para llevar dos niños o el mercado',
    style: 'cargo', bars: 'urbano', geo: { ...road, wheel: 0.33, wheelRear: 0.29, tire: 0.055, chainstay: 0.78, headAngle: 70, stack: 0.66, reach: 0.36, tube: 0.032 }, electric: true, fenders: true, spokes: 36, price: 15800000,
    specs: [{ label: 'Carga', value: 'Hasta 200 kg en total' }, { label: 'Motor', value: 'Central 250 W, 85 Nm' }, { label: 'Batería', value: '2 × 500 Wh' }, { label: 'Peso', value: '34 kg' }],
    defaults: { frame: 'amarillo', accent: 'negro' },
  },
  {
    id: 'pliega-16', name: 'PLIEGA 16', family: 'Ciudad', tagline: 'Se dobla en 20 segundos y entra al metro',
    style: 'plegable', bars: 'plano', geo: { ...road, wheel: 0.2, tire: 0.035, chainstay: 0.4, bbDrop: -0.02, headAngle: 72, stack: 0.5, reach: 0.38, seatTube: 0.3, saddle: 0.7, tube: 0.026 }, spokes: 28, price: 4600000,
    specs: [{ label: 'Peso', value: '10,8 kg' }, { label: 'Rin', value: '16"' }, { label: 'Plegada', value: '58 × 56 × 27 cm' }, { label: 'Cambios', value: '6' }],
    defaults: { frame: 'magenta', accent: 'negro' },
  },
  {
    id: 'bmx-park', name: 'BMX PARK', family: 'Especial', tagline: 'Rin 20 de cromoly para el skatepark',
    style: 'bmx', bars: 'bmx', geo: { ...road, wheel: 0.255, tire: 0.058, chainstay: 0.33, bbDrop: -0.03, seatTube: 0.24, seatAngle: 71, headAngle: 75, stack: 0.46, reach: 0.48, headTube: 0.11, saddle: 0.42, tube: 0.022 }, spokes: 36, price: 2900000,
    specs: [{ label: 'Peso', value: '11,2 kg' }, { label: 'Rin', value: '20"' }, { label: 'Marco', value: 'Cromoly 4130' }, { label: 'Tubo superior', value: '20,75"' }],
    defaults: { frame: 'negro', accent: 'magenta' },
  },
  {
    id: 'mini-16', name: 'MINI 16', family: 'Especial', tagline: 'La primera de verdad, para niños de 4 a 6 años',
    style: 'baja', bars: 'riser', geo: { ...road, wheel: 0.205, tire: 0.045, chainstay: 0.3, bbDrop: -0.01, seatTube: 0.24, seatAngle: 71, headAngle: 70, stack: 0.4, reach: 0.27, headTube: 0.09, saddle: 0.42, tube: 0.02 }, fenders: true, spokes: 20, price: 1290000,
    specs: [{ label: 'Peso', value: '6,4 kg' }, { label: 'Rin', value: '16"' }, { label: 'Edad', value: '4 a 6 años' }, { label: 'Frenos', value: 'V-brake de mano chica' }],
    defaults: { frame: 'cian', accent: 'amarillo' },
  },
]

export const families = ['Ruta', 'Gravel', 'Montaña', 'Ciudad', 'Eléctrica', 'Especial'] as const
export const bikeById = (id: string) => fleet.find((b) => b.id === id) ?? fleet[0]
