// Dados de EXEMPLO usados apenas no modo demonstração (sem Supabase configurado).
import type { TableName } from './types'
import { addMonths, isoDate, monthKey } from './format'

const d = (offsetDays: number) => {
  const x = new Date()
  x.setDate(x.getDate() + offsetDays)
  return isoDate(x)
}
const ts = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400000).toISOString()
const m = monthKey()
const base = (id: string, days = -3, by = 'guilherme') => ({ id, created_at: ts(days), created_by: by })

export function demoSeed(t: TableName): unknown[] {
  switch (t) {
    case 'clients':
      return [
        { ...base('c1', -60), name: 'Café Exemplo', contact_name: 'Ana', segment: 'Cafeteria', phone: '51999990001', email: '', instagram: '@cafeexemplo', city: 'Porto Alegre', services: ['site', 'nfc', 'manutencao'], monthly_fee: 149, setup_fee: 900, start_date: d(-60), billing_day: 10, status: 'ativo', site_url: 'https://exemplo.com', owner: 'guilherme', notes: 'Cliente de exemplo do modo demonstração.' },
        { ...base('c2', -30, 'eduardo'), name: 'Floricultura Exemplo', contact_name: 'Marcos', segment: 'Floricultura', phone: '51999990002', email: '', instagram: '@floresexemplo', city: 'Porto Alegre', services: ['site', 'catalogo'], monthly_fee: 199, setup_fee: 1200, start_date: d(-30), billing_day: 5, status: 'ativo', site_url: '', owner: 'eduardo', notes: '' },
        { ...base('c3', -12, 'joao'), name: 'Loja Modelo', contact_name: 'Carla', segment: 'Loja de roupas', phone: '51999990003', email: '', instagram: '@lojamodelo', city: 'Canoas', services: ['catalogo', 'nfc'], monthly_fee: 129, setup_fee: 700, start_date: d(-12), billing_day: 20, status: 'ativo', site_url: '', owner: 'joao', notes: '' },
      ]
    case 'nfc_sales':
      return [
        { ...base('n1', -2), client_id: 'c1', customer_name: 'Café Exemplo', date: d(-2), quantity: 3, model: 'google', unit_price: 59.9, unit_cost: 14, payment_status: 'pago', payment_method: 'Pix', seller: 'guilherme', notes: '' },
        { ...base('n2', -20, 'joao'), client_id: 'c3', customer_name: 'Loja Modelo', date: d(-20), quantity: 2, model: 'instagram', unit_price: 49.9, unit_cost: 14, payment_status: 'pago', payment_method: 'Pix', seller: 'joao', notes: '' },
        { ...base('n3', -40, 'eduardo'), client_id: null, customer_name: 'Barbearia (avulso)', date: d(-40), quantity: 5, model: 'multi', unit_price: 69.9, unit_cost: 16, payment_status: 'pendente', payment_method: 'Pix', seller: 'eduardo', notes: '' },
      ]
    case 'ideas':
      return [
        { ...base('i1', -5), title: 'Pacote "Presença Digital Completa"', description: 'Site + 3 plaquinhas NFC + Google Meu Negócio com preço fechado.', category: 'produto', status: 'avaliando', pinned: true, votes: ['guilherme', 'joao'], remind_on: d(7) },
        { ...base('i2', -1, 'eduardo'), title: 'Vídeo antes/depois dos sites', description: 'Reels mostrando o Instagram do cliente vs. o site pronto.', category: 'marketing', status: 'nova', pinned: false, votes: ['eduardo'], remind_on: null },
      ]
    case 'tasks':
      return [
        { ...base('t1', -1), title: 'Enviar proposta para lote de confeitarias', description: '', due_date: d(0), due_time: '15:00', assignee: 'guilherme', priority: 'alta', category: 'Comercial', done: false, done_at: null },
        { ...base('t2', -1, 'joao'), title: 'Reunião de sócios', description: 'Revisar metas do mês', due_date: d(2), due_time: '19:30', assignee: 'todos', priority: 'media', category: 'Reunião', done: false, done_at: null },
        { ...base('t3', -4, 'eduardo'), title: 'Renovar domínio do cliente exemplo', description: '', due_date: d(-1), due_time: null, assignee: 'eduardo', priority: 'alta', category: 'Cliente', done: false, done_at: null },
      ]
    case 'finance_entries':
      return [
        { ...base('f1', -30), type: 'saida', description: 'Hospedagem e domínios', category: 'Hospedagem / Domínios', amount: 89, due_date: `${addMonths(m, -1)}-15`, paid: true, recurring: true, recurring_end: null, parent_id: null, client_id: null },
        { ...base('f2', -10), type: 'saida', description: 'Lote de tags NFC (100 un.)', category: 'Material NFC', amount: 380, due_date: `${m}-25`, paid: false, recurring: false, recurring_end: null, parent_id: null, client_id: null },
        { ...base('f3', -8), type: 'entrada', description: 'Projeto site — Loja Modelo', category: 'Projeto / Site', amount: 700, due_date: `${m}-18`, paid: false, recurring: false, recurring_end: null, parent_id: null, client_id: 'c3' },
      ]
    case 'investments':
      return [
        { ...base('v1', -20), title: 'Impressora UV para plaquinhas', description: 'Produzir as placas internamente e baixar o custo.', target_amount: 6500, saved_amount: 1200, target_date: `${addMonths(m, 6)}-01`, priority: 'alta', status: 'juntando' },
        { ...base('v2', -15, 'joao'), title: 'Notebooks novos', description: '', target_amount: 9000, saved_amount: 0, target_date: `${addMonths(m, 10)}-01`, priority: 'media', status: 'planejado' },
      ]
    case 'leads':
      return [
        { ...base('l1', -3), business: 'Confeitaria Exemplo', segment: 'Confeitaria', contact_name: '', phone: '51999990010', instagram: '@confeitariaexemplo', stage: 'contatado', estimated_value: 900, next_action_date: d(1), owner: 'guilherme', notes: '' },
        { ...base('l2', -6, 'eduardo'), business: 'Restaurante Exemplo', segment: 'Restaurante', contact_name: 'Paulo', phone: '51999990011', instagram: '', stage: 'proposta', estimated_value: 1500, next_action_date: d(3), owner: 'eduardo', notes: '' },
      ]
    case 'sites':
      return [
        { ...base('w1', -20), name: 'Café Exemplo', client_id: 'c1', segment: 'Cafeteria', status: 'no_ar', site_url: 'https://exemplo.com', client_panel_url: 'https://exemplo.com/painel', admin_panel_url: 'https://exemplo.com/admin', repo_url: '', owner: 'guilherme', notes: 'Projeto de exemplo do modo demonstração.' },
        { ...base('w2', -4, 'eduardo'), name: 'Confeitaria Exemplo', client_id: null, segment: 'Confeitaria', status: 'prototipo', site_url: 'https://exemplo.com/confeitaria', client_panel_url: 'https://exemplo.com/confeitaria/painel', admin_panel_url: '', repo_url: '', owner: 'eduardo', notes: '' },
      ]
    case 'settings':
      return [
        { ...base('s1'), key: 'meta_mrr', value: '1500' },
        { ...base('s2'), key: 'reserva_minima', value: '3000' },
        { ...base('s3'), key: 'saldo_atual', value: '2400' },
      ]
    default:
      return []
  }
}
