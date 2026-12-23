import { useEffect, useState } from 'react'
import { ExternalLink, MapPin } from 'lucide-react'

/** Mapa do Google Maps a partir do nome do estabelecimento + cidade (sem chave de API). */
export function MapPreview({ name, city }: { name?: string | null; city?: string | null }) {
  const raw = [name, city].map((x) => (x ?? '').trim()).filter(Boolean).join(', ')
  const [q, setQ] = useState(raw)
  useEffect(() => {
    const t = setTimeout(() => setQ(raw), 700)
    return () => clearTimeout(t)
  }, [raw])

  if (!(name ?? '').trim() || q.length < 4)
    return (
      <div className="small muted row" style={{ gap: 6 }}>
        <MapPin size={14} /> Preencha o nome e a cidade para ver o local no mapa.
      </div>
    )

  const enc = encodeURIComponent(q)
  return (
    <div>
      <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
        <iframe
          title={`Mapa: ${q}`}
          src={`https://maps.google.com/maps?q=${enc}&hl=pt-BR&z=16&output=embed`}
          width="100%"
          height="230"
          style={{ border: 0, display: 'block' }}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
      <div className="row small" style={{ justifyContent: 'space-between', marginTop: 6, gap: 8 }}>
        <span className="muted">Confira se o Google achou o lugar certo; se não, ajuste o nome ou a cidade.</span>
        <a href={`https://www.google.com/maps/search/?api=1&query=${enc}`} target="_blank" rel="noreferrer" className="link" style={{ whiteSpace: 'nowrap' }}>
          <ExternalLink size={12} style={{ verticalAlign: -1 }} /> Abrir no Google Maps
        </a>
      </div>
    </div>
  )
}
