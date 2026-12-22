import { useState } from 'react'
import { loadKeyboardConfig, resetKeyboardConfig, saveKeyboardConfig } from './keyboardStore.js'
import type { KeyboardConfig } from './KeyboardInput.js'

interface ShortcutPanelProps {
  onClose: () => void
  onApply: (config: KeyboardConfig) => void
}

const EDITABLE: { key: keyof KeyboardConfig; label: string }[] = [
  { key: 'restKey', label: '休止符' },
  { key: 'dotKey', label: '附点' },
  { key: 'lineKey', label: '增时线' },
  { key: 'accidentalToggleKey', label: '切换升降号' },
  { key: 'playKey', label: '播放/暂停' },
  { key: 'playFromStartKey', label: '从头播放' },
  { key: 'undoKey', label: '撤销' },
  { key: 'escapeKey', label: '退出多选' },
]

export default function ShortcutPanel({ onClose, onApply }: ShortcutPanelProps) {
  const [config, setConfig] = useState<KeyboardConfig>(() => loadKeyboardConfig())
  const [recording, setRecording] = useState<keyof KeyboardConfig | null>(null)

  const apply = () => {
    saveKeyboardConfig(config)
    onApply(config)
    onClose()
  }

  return (
    <div className="shortcut-panel">
      <div className="shortcut-head"><strong>自定义快捷键</strong><button onClick={onClose}>关闭</button></div>
      <p className="editor-sub">点「录制」后按任意键，自动检测与默认键位的冲突。</p>
      <div className="shortcut-list">
        {EDITABLE.map(item => {
          const value = config[item.key]
          const display = typeof value === 'string' ? value : JSON.stringify(value)
          const conflict = EDITABLE.some(other => other.key !== item.key && config[other.key] === value)
          return (
            <div key={String(item.key)} className="shortcut-row">
              <span>{item.label}</span>
              <button
                className={recording === item.key ? 'recording' : ''}
                onClick={() => setRecording(item.key)}
                onKeyDown={e => {
                  if (recording !== item.key) return
                  e.preventDefault()
                  setConfig({ ...config, [item.key]: e.key })
                  setRecording(null)
                }}
              >{recording === item.key ? '按键…' : display}</button>
              {conflict && <small className="shortcut-conflict">冲突</small>}
            </div>
          )
        })}
      </div>
      <div className="shortcut-defaults">
        <small>默认：A–J 录 1–7 · W/E/T/Y/U 半音 · [ ] 八度 · 1–5 时值 · 空格播放</small>
      </div>
      <div className="shortcut-actions">
        <button onClick={() => { setConfig(resetKeyboardConfig()); onApply(loadKeyboardConfig()) }}>恢复默认</button>
        <button onClick={apply}>保存并应用</button>
      </div>
    </div>
  )
}
