import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AtSign, MessageCircle, Plus, Trash2, UserPlus, Clock } from 'lucide-react'
import { PageHead } from '../components/Layout'
import { Avatar, Field, Modal, PartnerSelect, useForm, useRun } from '../components/ui'
import { insert, remove, update, useTable } from '../lib/db'
import { brl, relDay, today, waLink } from '../lib/format'
import { LEAD_STAGES, SEGMENTS } from '../lib/options'
import { useAuth } from '../lib/auth'
import type { Lead, LeadStage } from '../lib/types'
import { ClientForm } from './Clientes'

export function Prospeccao() {
  const { rows } = useTable('leads')
  const run = useRun()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<Lead | 'new' | null>(null)
  const [convert, setConvert] = useState<Lead | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [showLost, setShowLost] = useState(false)

  useEffect(() => {
    const id = params.get('id')
    if (id && rows.length) {
      const c = rows.find((r) => r.id === id)
      if (c) setEditing(c)
      setParams({}, { replace: true })
    }
  }, [params, rows, setParams])

  const stages = LEAD_STAGES.filter((s) => showLost || s.id !== 'perdido')
  const open = rows.filter((l) => !['fechado', 'perdido'].includes(l.stage))
  const pipeline = open.reduce((a, l) => a + Number(l.estimated_value || 0), 0)
  const closed = rows.filter((l) => l.stage === 'fechado').length
  const conv = rows.length ? Math.round((closed / rows.length) * 100) : 0

  const move = async (id: string, stage: LeadStage) => {
    const l = rows.find((x) => x.id === id)
    if (!l || l.stage === stage) return
    await run(() => update('leads', id, { stage }, `moveu para ${LEAD_STAGES.find((s) => s.id === stage)?.label}`))
    if (stage === 'fechado' && confirm(`🎉 Fechou com ${l.business}! Cadastrar como cliente ativo agora?`)) setConvert(l)
  }

  return (
    <>
      <PageHead
        title="Prospecção"
        sub="Funil de vendas: arraste os cards entre as etapas. Ao fechar, vire cliente com um clique."
        actions={
          <>
            <label className="check small">
              <input type="checkbox" checked={showLost} onChange={(e) => setShowLost(e.target.checked)} /> Mostrar perdidos
            </label>
            <button className="btn primary" onClick={() => setEditing('new')}>
              <Plus size={17} /> Novo lead
            </button>
          </>
        }
      />
      <div className="row wrap small" style={{ gap: 20, marginBottom: 16 }}>
        <span className="text-2">
          Em negociação: <b style={{ color: 'var(--text)' }}>{open.length}</b>
        </span>
        <span className="text-2">
          Valor potencial: <b className="gold-text">{brl(pipeline)}</b>
        </span>
        <span className="text-2">
          Taxa de fechamento: <b style={{ color: 'var(--text)' }}>{conv}%</b>
        </span>
      </div>
      <div className="kanban">
        {stages.map((s) => {
          const list = rows
            .filter((l) => l.stage === s.id)
            .sort((a, b) => (a.next_action_date ?? '9').localeCompare(b.next_action_date ?? '9'))
          return (
            <div
              key={s.id}
              className={`kcol${over === s.id ? ' over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setOver(s.id)
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                setOver(null)
                move(e.dataTransfer.getData('text/plain'), s.id as LeadStage)
              }}
            >
              <header>
                {s.label} <span className="badge">{list.length}</span>
                <span className="spacer" />
                <span className="small muted" style={{ letterSpacing: 0, textTransform: 'none', fontWeight: 600 }}>
                  {brl(list.reduce((a, l) => a + Number(l.estimated_value || 0), 0))}
                </span>
              </header>
              {list.map((l) => (
                <div key={l.id} className="kcard" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', l.id)} onClick={() => setEditing(l)}>
                  <b>{l.business}</b>
                  <div className="small muted">{[l.segment, l.contact_name].filter(Boolean).join(' · ')}</div>
                  <div className="row wrap" style={{ marginTop: 10, gap: 6 }}>
                    {Number(l.estimated_value) > 0 && <span className="badge gold">{brl(l.estimated_value)}</span>}
                    {l.next_action_date && (
                      <span className={`badge ${l.next_action_date < today() ? 'bad' : l.next_action_date === today() ? 'warn' : ''}`}>
                        <Clock size={11} /> {relDay(l.next_action_date)}
                      </span>
                    )}
                    <span className="spacer" />
                    <span onClick={(e) => e.stopPropagation()} className="row" style={{ gap: 4 }}>
                      {l.phone && (
                        <a className="btn icon sm ghost" href={waLink(l.phone)} target="_blank" rel="noreferrer" title="WhatsApp">
                          <MessageCircle size={14} />
                        </a>
                      )}
                      {l.instagram && (
                        <a className="btn icon sm ghost" href={`https://instagram.com/${l.instagram.replace('@', '')}`} target="_blank" rel="noreferrer" title="AtSign">
                          <AtSign size={14} />
                        </a>
                      )}
                    </span>
                    <Avatar id={l.owner} sm />
                  </div>
                  {/* mover sem arrastar (celular) */}
                  <select
                    className="input small"
                    style={{ marginTop: 8, padding: '4px 8px' }}
                    value={l.stage}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => move(l.id, e.target.value as LeadStage)}
                    aria-label="Mover etapa"
                  >
                    {LEAD_STAGES.map((x) => (
                      <option key={x.id} value={x.id}>
                        → {x.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )
        })}
      </div>
      {editing && <LeadForm lead={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onConvert={(l) => setConvert(l)} />}
      {convert && (
        <ClientForm
          client={null}
          onClose={() => setConvert(null)}
          prefill={{ name: convert.business, segment: convert.segment, contact_name: convert.contact_name, phone: convert.phone, instagram: convert.instagram, owner: convert.owner, setup_fee: Number(convert.estimated_value) || 0, notes: convert.notes }}
        />
      )}
    </>
  )
}

function LeadForm({ lead, onClose, onConvert }: { lead: Lead | null; onClose: () => void; onConvert: (l: Lead) => void }) {
  const run = useRun()
  const { partner } = useAuth()
  const { v, set, bind } = useForm<Partial<Lead>>(
    lead ?? { business: '', segment: '', contact_name: '', phone: '', instagram: '', stage: 'novo', estimated_value: 0, next_action_date: today(), owner: partner?.id ?? null, notes: '' },
  )
  const save = async () => {
    if (!v.business?.trim()) return
    const payload = { ...v, estimated_value: Number(v.estimated_value) || 0, next_action_date: v.next_action_date || null }
    if (await run(() => (lead ? update('leads', lead.id, payload) : insert('leads', payload)), lead ? 'Lead atualizado' : 'Lead adicionado')) onClose()
  }
  return (
    <Modal
      title={lead ? lead.business : 'Novo lead'}
      onClose={onClose}
      footer={
        <>
          {lead && (
            <>
              <button
                className="btn danger"
                onClick={async () => {
                  if (confirm('Excluir este lead?') && (await run(() => remove('leads', lead.id), 'Lead excluído'))) onClose()
                }}
              >
                <Trash2 size={16} />
              </button>
              <button
                className="btn"
                style={{ marginRight: 'auto' }}
                onClick={() => {
                  onConvert(lead)
                  onClose()
                }}
              >
                <UserPlus size={16} /> Virar cliente
              </button>
            </>
          )}
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={save} disabled={!v.business?.trim()}>
            Salvar
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Empresa *">
          <input autoFocus {...bind('business')} />
        </Field>
        <Field label="Segmento">
          <select {...bind('segment')}>
            <option value="">—</option>
            {SEGMENTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Contato">
          <input {...bind('contact_name')} />
        </Field>
        <Field label="WhatsApp">
          <input inputMode="tel" {...bind('phone')} />
        </Field>
        <Field label="AtSign">
          <input placeholder="@" {...bind('instagram')} />
        </Field>
        <Field label="Valor estimado (R$)">
          <input type="number" min={0} step="0.01" {...bind('estimated_value', 'number')} />
        </Field>
        <Field label="Etapa">
          <select {...bind('stage')}>
            {LEAD_STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Próximo contato">
          <input type="date" value={v.next_action_date ?? ''} onChange={(e) => set('next_action_date')(e.target.value || null)} />
        </Field>
        <Field label="Responsável">
          <PartnerSelect value={v.owner ?? null} onChange={set('owner')} allowNone />
        </Field>
        <Field label="Anotações" full>
          <textarea placeholder="O que observou no AtSign, mensagens enviadas, objeções…" {...bind('notes')} />
        </Field>
      </div>
    </Modal>
  )
}
