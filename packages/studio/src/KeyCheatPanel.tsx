import type { KeyboardConfig } from './KeyboardInput.js'

interface Props {
  config: KeyboardConfig
}

export default function KeyCheatPanel({ config }: Props) {
  const sharp = config.sharpKeys
  const deg = (n: number) => Object.entries(config.degreeKeys).find(([, v]) => v === n)?.[0]?.toUpperCase() || ''
  return (
    <div className="key-cheat-panel">
      <div className="key-cheat-inner">
        <div className="kc-left">
          <div className="kc-row kc-row-black">
            <div className="kc-black" data-k="1"><span>#1</span><b>{sharp[0]?.toUpperCase() || 'W'}</b></div>
            <div className="kc-black" data-k="2"><span>#2</span><b>{sharp[1]?.toUpperCase() || 'E'}</b></div>
            <div className="kc-gap" />
            <div className="kc-black" data-k="4"><span>#4</span><b>{sharp[2]?.toUpperCase() || 'T'}</b></div>
            <div className="kc-black" data-k="5"><span>#5</span><b>{sharp[3]?.toUpperCase() || 'Y'}</b></div>
            <div className="kc-black" data-k="6"><span>#6</span><b>{sharp[4]?.toUpperCase() || 'U'}</b></div>
          </div>
          <div className="kc-row kc-row-white">
            {[1, 2, 3, 4, 5, 6, 7].map(n => (
              <div className="kc-white" key={n}><span>{n}</span><b>{deg(n)}</b></div>
            ))}
          </div>
        </div>
        <div className="kc-right">
          <div className="kc-side"><span>-8va</span><b>{config.octaveDownKeys[0]?.toUpperCase() || '['}</b></div>
          <div className="kc-side"><span>+8va</span><b>{config.octaveUpKeys[0]?.toUpperCase() || ']'}</b></div>
          <div className="kc-side"><span>#/b</span><b>{config.accidentalToggleKey.toUpperCase()}</b></div>
          <div className="kc-side"><span>多音</span><b>Shift</b></div>
        </div>
      </div>
    </div>
  )
}
