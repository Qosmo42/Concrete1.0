import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Sem as variáveis do Supabase, o painel roda em "modo demonstração" (dados salvos só neste navegador). */
export const DEMO_MODE = !url || !key

export const supabase: SupabaseClient | null = DEMO_MODE ? null : createClient(url!, key!)
