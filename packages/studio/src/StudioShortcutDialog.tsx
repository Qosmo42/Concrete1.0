import { useState } from 'react'
import { resolveKey, DEFAULT_KEYBOARD, type KeyboardConfig } from './KeyboardInput.js'
import { saveKeyboardConfig } from './keyboardStore.js'

interface Props {
  config: KeyboardConfig
  onClose: () => void
  onApply: (config: KeyboardConfig) => void
}

interface Item {
  label: string
  value: string
  set: (c: KeyboardConfig, v: string) => KeyboardConfig
}
const keep: Item['set'] = c => c

function fmt(key: string): string {
  if (key === ' ') return '空格'
  if (key === 'Escape') return 'Escape'
  return key.toUpperCase()
}

export default function StudioShortcutDialog({ config, onClose, onApply }: Props) {
  const [cfg, setCfg] = useState<KeyboardConfig>(config)
  const [group, setGroup] = useState(0)
  const [query, setQuery] = useState('')
  const [recording, setRecording] = useState<string | null>(null)

  const [warning, warn] = useState('')
  function durationItem(label: string, type: KeyboardConfig['durationKeys'][string]): Item {
    const key = Object.keys(cfg.durationKeys).find(k => cfg.durationKeys[k] === type)
    return {
      label, value: key ? fmt(key) : '未设置',
      set: (c, v) => {
        const durationKeys = { ...c.durationKeys }
        if (key) delete durationKeys[key]
        durationKeys[v] = type
        return { ...c, durationKeys }
      },
    }
  }

  const groups: { name: string; items: Item[] }[] = [
    { name: '选择光标', items: [
      { label: '上一个音符/歌词', value: '←', set: keep },
      { label: '下一个音符/歌词', value: '→', set: keep },
      { label: '下一个小节/歌词', value: 'Tab', set: keep },
    ] },
    { name: '音符', items: [
      durationItem('全音符', 'whole'),
      durationItem('二分音符', 'half'),
      durationItem('四分音符', 'quarter'),
      durationItem('八分音符', 'eighth'),
      durationItem('十六分音符', '16th'),
      { label: '附点', value: fmt(cfg.dotKey), set: (c, v) => ({ ...c, dotKey: v }) },
      { label: '增时线', value: fmt(cfg.lineKey), set: (c, v) => ({ ...c, lineKey: v }) },
      { label: '休止符', value: fmt(cfg.restKey), set: (c, v) => ({ ...c, restKey: v }) },
    ] },
    { name: '音高', items: [
      { label: '音级 1-7', value: Object.keys(cfg.degreeKeys).map(fmt).join(' '), set: keep },
      { label: '半音升降', value: cfg.sharpKeys.map(fmt).join(' '), set: keep },
      { label: '切换升降符号', value: fmt(cfg.accidentalToggleKey), set: (c, v) => ({ ...c, accidentalToggleKey: v }) },
    ] },
    { name: '文本', items: [
      { label: '歌词输入', value: '点击文本', set: keep },
    ] },
    { name: '播放', items: [
      { label: '播放/暂停', value: fmt(cfg.playKey), set: (c, v) => ({ ...c, playKey: v }) },
      { label: '从头播放', value: fmt(cfg.playFromStartKey), set: (c, v) => ({ ...c, playFromStartKey: v.toLowerCase() }) },
    ] },
    { name: '其它', items: [
      { label: '撤销', value: '⌘+Z', set: keep },
      { label: '重做', value: '⌘+⇧+Z', set: keep },
      { label: '退出多选', value: fmt(cfg.escapeKey), set: (c, v) => ({ ...c, escapeKey: v }) },
    ] },
    { name: '八度', items: [
      { label: '降低八度', value: cfg.octaveDownKeys.map(fmt).join(' '), set: keep },
      { label: '升高八度', value: cfg.octaveUpKeys.map(fmt).join(' '), set: keep },
    ] },
  ]

  const commit = (item: Item, e: React.KeyboardEvent) => {
    if (recording !== item.label) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') { setRecording(null); warn(''); return }
    if (e.key.length !== 1 || e.metaKey || e.ctrlKey || e.altKey || e.repeat) {
      warn('请按单个字符键，Esc 取消')
      return
    }
    const v = e.key.toLowerCase()
    if (fmt(v) !== item.value && resolveKey(v, cfg, { ctrl: false, meta: false, shift: false }).type !== 'none') {
      warn('此键已被占用，请换一个键或按 Esc 取消')
      return
    }
    warn('')
    setCfg(item.set(cfg, v))
    setRecording(null)
  }

  const apply = () => {
    saveKeyboardConfig(cfg)
    onApply(cfg)
    onClose()
  }

  const visible = query.trim() ? groups.flatMap(g => g.items).filter(i => i.label.includes(query.trim())) : groups[group].items

  return (
    <div className="studio-sd-mask" onMouseDown={onClose} onKeyDown={e => {e.stopPropagation(); if (e.key === 'Escape' && !recording) onClose()}}>
      <div className="studio-sd" onMouseDown={e => e.stopPropagation()}>
        <div className="studio-sd-head">
          <strong>快捷键设置</strong>
          <button className="studio-sd-x" onClick={onClose} title="关闭">×</button>
        </div>
        <p className="studio-sd-sub">{warning || '点击可改的键位，按下新键，再点保存。Esc 取消录入。'}</p>
        <input className="studio-sd-search" placeholder="搜索快捷键名称" value={query} onChange={e => {setQuery(e.target.value); setRecording(null); warn('')}} />
        <div className="studio-sd-body">
          <div className="studio-sd-cats">
            {groups.map((g, i) => (
              <button key={g.name} className={i === group ? 'active' : ''} onClick={() => {setGroup(i); setQuery(''); setRecording(null); warn('')}}>{g.name}</button>
            ))}
          </div>
          <div className="studio-sd-list">
            <h4>{query.trim() ? '搜索结果' : groups[group].name}</h4>
            {!visible.length && <p>未找到对应操作</p>}
            {visible.map(item => (
              <div className="studio-sd-row" key={item.label}>
                <span>{item.label}</span>
                <button
                  className={recording === item.label ? 'recording' : ''}
                  disabled={item.set === keep || item.label === '退出多选'}
                  onClick={() => {warn(''); setRecording(item.label)}}
                  onKeyDown={e => commit(item, e)}
                >{recording === item.label ? '按键…' : item.value}</button>
              </div>
            ))}
          </div>
        </div>
        <div className="studio-sd-foot">
          <button className="studio-sd-close" onClick={onClose}>关闭</button>
          <button className="studio-sd-close" onClick={() => { setCfg(DEFAULT_KEYBOARD); setRecording(null); warn('') }}>恢复默认</button>
          <button className="studio-sd-custom" disabled={!!recording} onClick={apply}>保存</button>
        </div>
      </div>
    </div>
  )
}
