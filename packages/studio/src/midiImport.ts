import { strFromU8, Unzip, UnzipInflate } from 'fflate'

export async function mxlFileToXml(buffer: ArrayBuffer): Promise<string> {
  if (buffer.byteLength > 8_000_000) throw Error('MXL 文件超过 8 MB')
  const files = new Map<string, Uint8Array>()
  const pending = new Set<string>()
  let count = 0
  let total = 0
  const reader = new Unzip(file => {
    if (++count > 256) throw Error('MXL 文件条目过多')
    const name = file.name
    if (!/\.(?:xml|musicxml)$/i.test(name)) return
    if (files.has(name) || pending.has(name)) throw Error('MXL 中存在同名 XML')
    const limit = name === 'META-INF/container.xml' ? 65536 : 8_000_000
    if ((file.originalSize ?? 0) > limit) throw Error('MXL 内的 XML 超过大小限制')
    pending.add(name)
    const chunks: Uint8Array[] = []
    let size = 0
    file.ondata = (err, data, final) => {
      if (err) throw err
      total += data.length
      size += data.length
      if (size > limit || total > 12_000_000) throw Error('MXL 解压数据超过限制')
      if (data.length) chunks.push(data.slice())
      if (final) {
        const output = new Uint8Array(size)
        let offset = 0
        for (const chunk of chunks) {
          output.set(chunk, offset)
          offset += chunk.length
        }
        files.set(name, output)
        pending.delete(name)
      }
    }
    file.start()
  })
  reader.register(UnzipInflate)
  const bytes = new Uint8Array(buffer)
  for (let offset=0;offset<bytes.length;offset+=4096)
    reader.push(bytes.subarray(offset,offset+4096),offset+4096>=bytes.length)
  if(pending.size) throw Error('MXL 文件不完整')
  const container = files.get('META-INF/container.xml')
  let path: string | null | undefined
  if (container) {
    const manifest = strFromU8(container)
    if (/<!ENTITY\s/i.test(manifest)) throw Error('不支持 XML 实体声明')
    path = new DOMParser().parseFromString(manifest,'application/xml').getElementsByTagNameNS('*','rootfile')[0]?.getAttribute('full-path')
    if(!path) throw Error('MXL 缺少根文件路径')
  } else path = files.has('score.xml')?'score.xml':[...files.keys()].find(key=>!/^META-INF\//i.test(key))
  const entry = path && !/^META-INF\//i.test(path) && files.get(path)
  if (!entry) throw new Error('.mxl 中没有找到乐谱 XML')
  return strFromU8(entry)
}

interface RawNote {
  start: number
  end: number
  midi: number
}

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

function readVarLen(bytes: Uint8Array, offset: number): { value: number; next: number } {
  let value = 0
  let index = offset
  while (index < bytes.length) {
    if (index-offset>=4) throw Error("MIDI 事件长度异常")
    const byte = bytes[index++]
    value = (value << 7) | (byte & 0x7f)
    if (!(byte & 0x80)) break
  }
  return { value, next: index }
}

function readInt(bytes: Uint8Array, offset: number, size: number): number {
  let value = 0
  for (let index = 0; index < size; index++) value = (value << 8) | bytes[offset + index]
  return value
}

export function midiNotes(buffer: ArrayBuffer): RawNote[] {
  const bytes = new Uint8Array(buffer)
  if (readInt(bytes, 0, 4) !== 0x4d546864) throw new Error('不是标准 MIDI 文件')
  const headerLength = readInt(bytes, 4, 4)
  if(headerLength<6 || 8+headerLength>bytes.length) throw Error('MIDI 文件头不完整')
  const ticksPerQuarter = readInt(bytes, 12, 2) || 480
  void ticksPerQuarter
  const tracks = readInt(bytes, 10, 2)
  let offset = 8 + headerLength
  const active = new Map<number, { start: number; midi: number }>()
  const notes: RawNote[] = []

  for (let track = 0; track < tracks && offset + 8 <= bytes.length; track++) {
    const tag = readInt(bytes, offset, 4)
    const length = readInt(bytes, offset + 4, 4)
    const end = offset + 8 + length
    if(length<0||end>bytes.length) throw Error('MIDI 音轨长度异常')
    if (tag !== 0x4d54726b) { offset = end; continue }
    let tick = 0
    let running = 0
    let index = offset + 8
    while (index < end) {
      const delta = readVarLen(bytes, index)
      tick += delta.value
      index = delta.next
      let status = bytes[index]
      if (status & 0x80) { running = status; index++ } else status = running
      const type = status & 0xf0
      if (status === 0xff) {
        index++
        const size = readVarLen(bytes, index)
        index = size.next + size.value
        continue
      }
      if(status===0xf0 || status===0xf7){
        const size=readVarLen(bytes,index)
        index=size.next+size.value
        continue
      }
      if (type === 0x90 || type === 0x80) {
        const note = bytes[index]
        const velocity = bytes[index + 1] ?? 0
        index += 2
        const key = (status & 0x0f) * 128 + note
        if(status===0xf0 || status===0xf7){
        const size=readVarLen(bytes,index)
        index=size.next+size.value
        continue
      }
      if (type === 0x90 && velocity > 0) {
          active.set(key, { start: tick, midi: note })
        } else {
          const begun = active.get(key)
          if (begun) {
            active.delete(key)
            if(notes.length>=30000)throw Error('MIDI 音符数量超过限制')
            notes.push({ start: begun.start, end: tick, midi: begun.midi })
          }
        }
        continue
      }
      if (type === 0xc0 || type === 0xd0) { index++; continue }
      index += 2
    }
    offset = end
  }
  return notes.sort((a, b) => a.start - b.start || a.midi - b.midi)
}

const TYPE_FOR_DURATION: { limit: number; label: string }[] = [
  { limit: 0.13, label: '64th' }, { limit: 0.26, label: '32nd' }, { limit: 0.51, label: '16th' },
  { limit: 1.01, label: 'eighth' }, { limit: 2.01, label: 'quarter' }, { limit: 4.01, label: 'half' },
]

export function midiFileToXml(buffer: ArrayBuffer, beats = 4, beatType = 4): string {
  const notes = midiNotes(buffer)
  if (!notes.length) throw new Error('MIDI 文件中没有可识别的音符')
  const header = readInt(new Uint8Array(buffer), 12, 2) || 480
  const divisions = 480
  const beatsPerMeasure = beats * (4 / beatType)
  const tickPerMeasure = header * beatsPerMeasure
  const bars = Math.max(1, Math.ceil((notes[notes.length - 1].end || 1) / tickPerMeasure))
  if (!Number.isSafeInteger(bars)||bars>1000) throw Error('MIDI 小节数超过限制')
  const measureXml = Array.from({ length: bars }, (_, barIndex) => {
    const inBar = notes.filter(note => note.start >= barIndex * tickPerMeasure && note.start < (barIndex + 1) * tickPerMeasure)
    const noteXml = inBar.map(note => {
      const duration = Math.max(1, Math.round((note.end - note.start) / header * divisions))
      const beatLength = duration / divisions
      const label = TYPE_FOR_DURATION.find(item => beatLength <= item.limit)?.label || 'whole'
      const name = NAMES[note.midi % 12]
      const alter = name.includes('#') ? 1 : 0
      const octave = Math.floor(note.midi / 12) - 1
      return `<note><pitch><step>${name[0]}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch><duration>${duration}</duration><type>${label}</type></note>`
    }).join('')
    const attributes = barIndex === 0
      ? `<attributes><divisions>${divisions}</divisions><key><fifths>0</fifths></key><time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`
      : ''
    return `<measure number="${barIndex + 1}">${attributes}${noteXml || `<note><rest/><duration>${divisions * beatsPerMeasure}</duration><type>whole</type></note>`}</measure>`
  }).join('')

  return `<?xml version="1.0" encoding="utf-8"?><score-partwise version="4.0"><work><work-title>MIDI 导入</work-title></work><part-list><score-part id="P1"><part-name>MIDI 旋律</part-name></score-part></part-list><part id="P1">${measureXml}</part></score-partwise>`
}
