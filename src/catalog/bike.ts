/**
 * Todo el contenido de la página vive aquí: secciones, especificaciones y
 * opciones del configurador. Para lanzar otro modelo se duplica este archivo.
 */
export type Vec3 = [number, number, number]

export interface Shot {
  /** Posición de cámara y punto de mira en el espacio de la escena. */
  cam: Vec3
  look: Vec3
  /** Giro de la bici en el eje vertical. */
  spin: number
}

export interface StorySection {
  id: string
  title: string
  side: 'left' | 'right'
  image: string
  shot: Shot
  blocks: { heading: string; text: string }[]
}

export const model = {
  name: 'AERO 08',
  tagline: 'Rápida de verdad. Hecha para subir.',
  edition: 'Edición limitada de 100 unidades',
  units: 100,
  basePrice: 18900000,
  url: `${import.meta.env.BASE_URL}models/${import.meta.env.VITE_BIKE_FILE ?? 'bici.glb'}`,
}

/** Encuadres por etapa de la historia. */
export const shots: Record<string, Shot> = {
  caja: { cam: [0.3, 1.25, 6.2], look: [0, 0.6, 0], spin: -0.35 },
  hero: { cam: [0.4, 1.0, 5.4], look: [0.1, 0.62, 0], spin: -0.3 },
  config: { cam: [-0.9, 1.0, 4.6], look: [-0.2, 0.62, 0], spin: -0.45 },
  gama: { cam: [0.7, 1.05, 5.0], look: [0.15, 0.6, 0], spin: -0.3 },
  ficha: { cam: [0.2, 0.95, 5.2], look: [0, 0.6, 0], spin: -0.2 },
  preorden: { cam: [3.2, 1.4, 3.8], look: [0.2, 0.6, 0], spin: 0.25 },
}

export const story: StorySection[] = [
  {
    id: 'cockpit',
    title: 'Cockpit',
    side: 'right',
    image: 'images/cockpit.webp',
    shot: { cam: [1.35, 1.55, 1.25], look: [0.4, 1.12, 0], spin: 0 },
    blocks: [
      { heading: 'Manubrio integrado de carbono', text: 'Una sola pieza con paredes más gruesas donde trabaja la fuerza. Los cables van por dentro: menos resistencia al viento y un frente limpio.' },
      { heading: 'Ajuste con una sola herramienta', text: 'Cambias alto y ancho en minutos, sin espaciadores ni cortar la dirección.' },
      { heading: 'Cinta con gel', text: 'Espuma EVA con gel para que las manos aguanten la salida larga.' },
    ],
  },
  {
    id: 'transmision',
    title: 'Transmisión',
    side: 'left',
    image: 'images/transmision.webp',
    shot: { cam: [0.35, 0.72, 1.35], look: [-0.25, 0.47, 0.05], spin: 0 },
    blocks: [
      { heading: 'Grupo CHK 12 velocidades', text: 'Cambios electrónicos inalámbricos, rápidos con lluvia o con barro.' },
      { heading: 'Potenciómetro en la biela', text: 'Mide tus vatios en tiempo real y se conecta con tu GPS por Bluetooth y ANT+.' },
      { heading: 'Cadena de perfil plano', text: 'Más silenciosa y más resistente, con rodillos cromados que duran más.' },
    ],
  },
  {
    id: 'sillin',
    title: 'Sillín',
    side: 'right',
    image: 'images/sillin.webp',
    shot: { cam: [-1.05, 1.5, 1.2], look: [-0.15, 1.12, 0], spin: 0 },
    blocks: [
      { heading: 'Nariz corta, canal central', text: 'Ergonomía unisex que alivia la presión en posiciones agresivas.' },
      { heading: 'Tija aerodinámica de carbono', text: 'Perfil aerodinámico, cierre más bajo y doble cámara que absorbe vibración.' },
    ],
  },
  {
    id: 'ruedas',
    title: 'Ruedas',
    side: 'left',
    image: 'images/ruedas.webp',
    shot: { cam: [1.2, 0.75, 1.5], look: [0.62, 0.44, 0], spin: 0 },
    blocks: [
      { heading: 'Perfil de 50 mm sin cámara', text: 'Rines de carbono anchos para correr llantas de 28 mm a menor presión y con más agarre.' },
      { heading: 'Frenos de disco hidráulicos', text: 'Frenado constante en bajada, también en mojado.' },
    ],
  },
]

export const specs = [
  { label: 'Peso', value: '6,9 kg' },
  { label: 'Marco', value: 'Carbono T1000' },
  { label: 'Grupo', value: 'CHK 2×12 electrónico' },
  { label: 'Ruedas', value: 'Carbono 50 mm' },
  { label: 'Frenos', value: 'Disco hidráulico 160/140' },
  { label: 'Llantas', value: '700×28c sin cámara' },
]

export interface Option {
  id: string
  name: string
  price: number
  color?: string
}

export const frameColors: Option[] = [
  { id: 'plata', name: 'Plata líquida', price: 0, color: '#d7d8d9' },
  { id: 'negro', name: 'Negro carbono', price: 0, color: '#16171a' },
  { id: 'magenta', name: 'Magenta proceso', price: 650000, color: '#E6007E' },
  { id: 'cian', name: 'Cian proceso', price: 650000, color: '#00A0E3' },
  { id: 'amarillo', name: 'Amarillo proceso', price: 650000, color: '#FFE500' },
  { id: 'verde', name: 'Verde cafetal', price: 650000, color: '#1E4A33' },
  { id: 'blanco', name: 'Blanco tiza', price: 0, color: '#f2f2ef' },
  { id: 'gris', name: 'Gris grafito', price: 0, color: '#4a4e55' },
  { id: 'naranja', name: 'Naranja señal', price: 650000, color: '#ff6a13' },
]

export const accentColors: Option[] = [
  { id: 'naranja', name: 'Naranja', price: 0, color: '#ff8c00' },
  { id: 'magenta', name: 'Magenta', price: 0, color: '#E6007E' },
  { id: 'cian', name: 'Cian', price: 0, color: '#00A0E3' },
  { id: 'blanco', name: 'Blanco', price: 0, color: '#f4f4f4' },
  { id: 'negro', name: 'Negro', price: 0, color: '#0b0b0b' },
  { id: 'amarillo', name: 'Amarillo', price: 0, color: '#FFE500' },
]

export const groupsets: Option[] = [
  { id: 'ruta', name: 'CHK Ruta 2×12 mecánico', price: 0 },
  { id: 'pro', name: 'CHK Pro 2×12 electrónico', price: 4200000 },
  { id: 'pro-potencia', name: 'CHK Pro + potenciómetro', price: 6900000 },
]

export const wheels: Option[] = [
  { id: 'aluminio', name: 'Aluminio 30 mm', price: 0, color: '#c9ccd1' },
  { id: 'carbono-50', name: 'Carbono 50 mm', price: 3800000, color: '#1b1c1f' },
  { id: 'carbono-62', name: 'Carbono 62 mm', price: 5200000, color: '#101114' },
]

/** Tallas según estatura en cm. */
export const sizes = [
  { id: 'XS', min: 150, max: 162, frame: '47 cm' },
  { id: 'S', min: 162, max: 171, frame: '50 cm' },
  { id: 'M', min: 171, max: 180, frame: '54 cm' },
  { id: 'L', min: 180, max: 189, frame: '56 cm' },
  { id: 'XL', min: 189, max: 200, frame: '58 cm' },
]

export const sizeForHeight = (cm: number) => sizes.find((s) => cm >= s.min && cm < s.max) ?? (cm < 150 ? sizes[0] : sizes[sizes.length - 1])

/** Piezas del modelo que cambian con el configurador. */
export const parts = {
  frame: ['Frame'],
  accent: ['BrakeCableF', 'BrakeCableB', 'BrakeDetailF', 'BrakeDetailB', 'RimInnerF', 'RimInnerB'],
  rims: ['RimF', 'RimB'],
  wheelsF: 'F_Pneu',
  box: ['BoxFace1', 'BoxFace2', 'BoxFace3', 'BoxFace4'],
}
