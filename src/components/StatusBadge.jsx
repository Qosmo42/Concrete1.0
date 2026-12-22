import { LEVELS, stockLevel } from '../utils/format'

const STYLES = {
  normal: 'bg-[#e5f7ec] text-success',
  aviso: 'bg-[#fff3d6] text-[#92400e]',
  critico: 'bg-[#fde8e8] text-danger',
}

export default function StatusBadge({ producto }) {
  const lvl = stockLevel(producto)
  return <span className={`inline-flex h-6 w-fit items-center gap-2 self-start rounded-full px-2 text-[10px] font-bold ${STYLES[lvl]}`}><i aria-hidden="true" className="h-2 w-2 rounded-full bg-current" /> {LEVELS[lvl]}</span>
}
