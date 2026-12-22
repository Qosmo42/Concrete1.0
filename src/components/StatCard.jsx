const TONES = {
  green: 'bg-[#e5f7ec] text-success',
  blue: 'bg-[#e8f0ff] text-primary',
  yellow: 'bg-[#fff4de] text-[#b45309]',
  purple: 'bg-[#f1e8ff] text-[#6d28d9]',
}

export default function StatCard({ icon: Icon, tone, label, value, sub, subClass }) {
  return (
    <div className="card-pad flex h-full items-center gap-4 rounded-2xl border border-line bg-white shadow-card">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}><Icon size={18} /></span>
      <div>
        <p className="text-[9px] font-bold tracking-[0.08em] text-muted">{label}</p>
        <strong className="my-2 block text-[22px] font-bold tracking-[-0.02em]">{value}</strong>
        <small className={subClass || 'text-muted'}>{sub}</small>
      </div>
    </div>
  )
}
