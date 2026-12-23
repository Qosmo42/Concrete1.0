// Os 3 sócios da 3Sure — apenas estes e-mails conseguem entrar no painel.
// (A mesma lista também está no banco, em supabase/migrations/001_init.sql)
export type Partner = {
  id: string
  name: string
  short: string
  email: string
  initials: string
}

export const PARTNERS: Partner[] = [
  { id: 'guilherme', name: 'Guilherme Araujo', short: 'Guilherme', email: 'guilhermeabpeixoto@gmail.com', initials: 'GA' },
  { id: 'eduardo', name: 'Eduardo', short: 'Eduardo', email: 'zimmermanneduardo10@gmail.com', initials: 'ED' },
  { id: 'joao', name: 'João Pedro', short: 'João Pedro', email: 'jotaparena@gmail.com', initials: 'JP' },
]

export const partnerByEmail = (email?: string | null) =>
  PARTNERS.find((p) => p.email.toLowerCase() === (email ?? '').toLowerCase())

export const partnerById = (id?: string | null) => PARTNERS.find((p) => p.id === id)

export const isPartnerEmail = (email: string) => !!partnerByEmail(email)
