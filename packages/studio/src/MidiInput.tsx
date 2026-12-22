import { useEffect, useState } from 'react'

interface MidiInputProps {
  onNote: (midi: number, velocity: number) => void
  enabled: boolean
  studio?: boolean
}

export default function MidiInput({ onNote, enabled, studio }: MidiInputProps) {
  const [status, setStatus] = useState('未连接')
  const [devices, setDevices] = useState<string[]>([])

  const supported = typeof navigator !== 'undefined' && typeof (navigator as Navigator & { requestMIDIAccess?: unknown }).requestMIDIAccess === 'function'

  useEffect(() => {
    if (!enabled || !supported) return
    const nav = navigator as Navigator & { requestMIDIAccess: () => Promise<MIDIAccess> }
    let access: MIDIAccess | null = null
    let cancelled = false
    const timer = setTimeout(() => {
      nav.requestMIDIAccess().then(a => {
        if (cancelled) return
        access = a
        const bind = () => {
          const names: string[] = []
          a.inputs.forEach(input => {
            names.push(input.name || 'MIDI 设备')
            input.onmidimessage = message => {
              const data = message.data
              if (!data || data.length < 3) return
              if ((data[0] & 0xf0) === 0x90 && data[2] > 0) onNote(data[1], data[2])
            }
          })
          setDevices(names)
          setStatus(names.length ? `已连接 ${names.length} 个设备` : '未检测到设备')
        }
        bind()
        a.onstatechange = bind
      }).catch(() => setStatus('MIDI 权限被拒绝'))
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
      if (access) access.onstatechange = null
    }
  }, [enabled, onNote, supported])

  if (!enabled) return null
  const text = supported
    ? (devices.length ? `已连接：${devices.join('、')}` : '暂无MIDI设备，请连接')
    : '浏览器不支持 Web MIDI'
  if (studio) return <div className="midi-bubble">{text}{devices.length ? '，弹奏即可录入' : '…'}</div>
  return (
    <div className="midi-input">
      <span>MIDI：{supported ? status : '浏览器不支持 Web MIDI'}{devices.length ? `（${devices.join('、')}）` : ''}</span>
      <small>连接后弹奏即可录入</small>
    </div>
  )
}
