export const brand = {
  name: 'CHUKITO',
  division: 'Cycles',
  locale: 'es-CO',
  currency: 'COP',
  whatsapp: (import.meta.env.VITE_WHATSAPP as string | undefined) || '573000000000',
  email: 'cycles@chukito.co',
} as const
