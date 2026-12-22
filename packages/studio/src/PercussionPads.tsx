import { PERCUSSION_PADS, type PercussionKind } from './percussion.js'

interface PercussionPadsProps {
  kind: PercussionKind
  visible: boolean
  partName?: string
  onPad: (step: string, alter: number, octave: number) => void
}

export default function PercussionPads({ kind, visible, onPad, partName }: PercussionPadsProps) {
  if (!visible) return null
  const pads = kind === 'luogu-ensemble' && ['大锣', '小锣', '钹'].includes(partName || '')
    ? PERCUSSION_PADS[kind].filter(p => p.label === partName).map(p => ({ ...p, symbol: '×' }))
    : PERCUSSION_PADS[kind]
  return (
    <div className="percussion-pads" role="group" aria-label="打击乐键盘">
      <div className="percussion-pads-panel">
        <span className="percussion-pads-title">打击乐键盘</span>
        <div className="percussion-pads-row">
          {pads.map(pad => (
            <button key={pad.label} type="button" className="percussion-pad"
              title={pad.symbol ? `${pad.symbol} · ${pad.label}` : pad.label}
              onClick={() => onPad(pad.step, pad.alter, pad.octave)}>
              {pad.symbol ? `${pad.symbol} · ${pad.label}` : pad.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
