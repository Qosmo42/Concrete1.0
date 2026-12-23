export type Base = { id: string; created_at: string; created_by?: string | null }

export type ClientStatus = 'ativo' | 'pausado' | 'encerrado'
export type Client = Base & {
  name: string
  contact_name: string
  segment: string
  phone: string
  email: string
  instagram: string
  city: string
  services: string[]
  monthly_fee: number
  setup_fee: number
  start_date: string | null
  billing_day: number | null
  status: ClientStatus
  site_url: string
  owner: string | null
  notes: string
}

export type NfcSale = Base & {
  client_id: string | null
  customer_name: string
  date: string
  quantity: number
  model: string
  unit_price: number
  unit_cost: number
  payment_status: 'pago' | 'pendente'
  payment_method: string
  seller: string | null
  notes: string
}

export type IdeaStatus = 'nova' | 'avaliando' | 'aprovada' | 'feita' | 'arquivada'
export type Idea = Base & {
  title: string
  description: string
  category: string
  status: IdeaStatus
  pinned: boolean
  votes: string[]
  remind_on: string | null
}

export type Task = Base & {
  title: string
  description: string
  due_date: string | null
  due_time: string | null
  assignee: string | null // partner id ou 'todos'
  priority: 'baixa' | 'media' | 'alta'
  category: string
  done: boolean
  done_at: string | null
}

export type FinanceEntry = Base & {
  type: 'entrada' | 'saida'
  description: string
  category: string
  amount: number
  due_date: string
  paid: boolean
  recurring: boolean
  recurring_end: string | null
  parent_id: string | null // origem de uma ocorrência recorrente (id do lançamento ou 'client:<id>')
  client_id: string | null
}

export type Investment = Base & {
  title: string
  description: string
  target_amount: number
  saved_amount: number
  target_date: string | null
  priority: 'baixa' | 'media' | 'alta'
  status: 'planejado' | 'juntando' | 'realizado'
}

export type LeadStage = 'novo' | 'contatado' | 'respondeu' | 'proposta' | 'fechado' | 'perdido'
export type Lead = Base & {
  business: string
  segment: string
  contact_name: string
  phone: string
  instagram: string
  stage: LeadStage
  estimated_value: number
  next_action_date: string | null
  owner: string | null
  notes: string
}

export type Activity = Base & {
  actor: string
  action: string
  entity: string
  label: string
}

export type SiteStatus = 'prototipo' | 'desenvolvimento' | 'aprovacao' | 'no_ar' | 'pausado'
export type Site = Base & {
  name: string
  client_id: string | null
  segment: string
  status: SiteStatus
  site_url: string
  client_panel_url: string
  admin_panel_url: string
  repo_url: string
  owner: string | null
  notes: string
}

export type Setting = Base & { key: string; value: string }

export type Tables = {
  clients: Client
  nfc_sales: NfcSale
  ideas: Idea
  tasks: Task
  finance_entries: FinanceEntry
  investments: Investment
  leads: Lead
  sites: Site
  activity: Activity
  settings: Setting
}
export type TableName = keyof Tables
