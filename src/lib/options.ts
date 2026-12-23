// Listas de opções usadas nos formulários. Edite à vontade.
export const SERVICES = [
  { id: 'site', label: 'Site' },
  { id: 'nfc', label: 'Plaquinha NFC' },
  { id: 'google', label: 'Perfil no Google' },
  { id: 'cardapio', label: 'Cardápio digital' },
  { id: 'catalogo', label: 'Catálogo online' },
  { id: 'manutencao', label: 'Manutenção' },
  { id: 'trafego', label: 'Tráfego / Redes' },
  { id: 'sistema', label: 'Sistema sob medida' },
]
export const serviceLabel = (id: string) => SERVICES.find((s) => s.id === id)?.label ?? id

export const SEGMENTS = ['Cafeteria', 'Confeitaria', 'Restaurante', 'Loja de roupas', 'Floricultura', 'Salão / Estética', 'Saúde', 'Serviços', 'Outro']

export const NFC_MODELS = [
  { id: 'google', label: 'Avaliação Google' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'cardapio', label: 'Cardápio' },
  { id: 'wifi', label: 'Wi-Fi' },
  { id: 'pix', label: 'Pix' },
  { id: 'multi', label: 'Multilink (todos)' },
  { id: 'cartao', label: 'Cartão de visita NFC' },
  { id: 'outro', label: 'Personalizada' },
]
export const nfcModelLabel = (id: string) => NFC_MODELS.find((m) => m.id === id)?.label ?? id

export const PAYMENT_METHODS = ['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Cartão parcelado', 'Boleto', 'Transferência']

export const IDEA_CATEGORIES = [
  { id: 'produto', label: 'Produto' },
  { id: 'marketing', label: 'Marketing' },
  { id: 'vendas', label: 'Vendas' },
  { id: 'operacao', label: 'Operação' },
  { id: 'tecnologia', label: 'Tecnologia' },
  { id: 'outro', label: 'Outro' },
]
export const ideaCatLabel = (id: string) => IDEA_CATEGORIES.find((c) => c.id === id)?.label ?? id

export const IDEA_STATUS = [
  { id: 'nova', label: 'Nova' },
  { id: 'avaliando', label: 'Avaliando' },
  { id: 'aprovada', label: 'Aprovada' },
  { id: 'feita', label: 'Feita' },
  { id: 'arquivada', label: 'Arquivada' },
] as const

export const TASK_CATEGORIES = ['Cliente', 'Comercial', 'Financeiro', 'Desenvolvimento', 'Reunião', 'Pessoal', 'Outro']

export const FIN_CATEGORIES_IN = ['Mensalidade', 'Projeto / Site', 'Plaquinhas NFC', 'Consultoria', 'Outro']
export const FIN_CATEGORIES_OUT = ['Hospedagem / Domínios', 'Ferramentas / Assinaturas', 'Material NFC', 'Marketing / Anúncios', 'Impostos', 'Pró-labore', 'Equipamentos', 'Outro']

export const LEAD_STAGES = [
  { id: 'novo', label: 'Novo' },
  { id: 'contatado', label: 'Contatado' },
  { id: 'respondeu', label: 'Respondeu' },
  { id: 'proposta', label: 'Proposta' },
  { id: 'fechado', label: 'Fechado' },
  { id: 'perdido', label: 'Perdido' },
] as const

export const PRIORITIES = [
  { id: 'alta', label: 'Alta' },
  { id: 'media', label: 'Média' },
  { id: 'baixa', label: 'Baixa' },
] as const
