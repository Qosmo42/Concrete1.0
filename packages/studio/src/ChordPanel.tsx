import { Fragment, useEffect, useState } from 'react'
import { chordRootToDegree, degreeToChordRoot, nameOfPc, pcOfName, scaleTones } from './chordData.js'
import type { ChordMark } from './bridge.js'

interface ChordPanelProps {
  acceptsShortcut: (event: KeyboardEvent) => boolean
  chord: ChordMark | null
  tonic: string

  display: 'named' | 'degree'
  onChange: (patch: Partial<ChordMark>) => void

  onCommit?: () => void
  onDelete: () => void
  onClose: () => void
}

type Tab = 'chord' | 'bass'

const CHORD_GROUPS: { label: string; base: string[]; all: string[] }[] = [
  {
    label: '三和弦',
    base: ['', 'm', 'aug', 'dim', 'sus2', 'sus'],
    all: ['', 'm', 'aug', 'dim', 'sus2', 'sus', 'sus4', '-5', 'm+5', '5', '(no3)', '6', '69', 'add9', '6sus2', 'm6', 'm69', 'madd9', 'add11', 'madd11'],
  },
  {
    label: '七和弦',
    base: ['M7', 'm7', '7', '7sus', 'ø7', '7-5'],
    all: ['M7', 'm7', '7', '7sus', '7sus2', 'M7sus', 'M7sus2', 'M7-5', 'M7+11', 'm7-5', 'ø7', 'm7+5', '7-5', '7no5', '7+5', '7-9', '7+9', '7-9+11', '7-9-13', '7+11', '7alt', 'dim7', 'o7', 'dimM7', 'mM7', 'aug7', 'augM7', '6M7'],
  },
  {
    label: '九、十一、十三和弦',
    base: ['9', '9sus', 'M9', 'm9', '11', '13'],
    all: ['9', '9sus', '9-5', 'M9', 'm9', 'M9+5', 'M9-5', '9+5', '11', 'M11', 'm11', '13', '13sus', '13-9', '13+11', 'M13', 'm13'],
  },
]

const DEGREES = [1, 2, 3, 4, 5, 6, 7]
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const LETTER_PCS = LETTERS.map(pcOfName)

export default function ChordPanel({ acceptsShortcut, chord, tonic, display, onChange, onCommit, onDelete, onClose }: ChordPanelProps) {
  const [tab, setTab] = useState<Tab>('chord')
  const [showAll, setShowAll] = useState(false)

  const [sel, setSel] = useState<{ index: number; alter: 0 | 1 | -1 } | null>(null)

  const value: ChordMark = chord || { root: '', quality: '', bass: '', display: 'named', rhythm: '', fingering: '' }
  const degreeMode = display === 'degree'
  const scale = scaleTones(tonic)
  const natNames = degreeMode ? scale : LETTERS
  const fallbackRoot = natNames[0]

  const initialRoot = value.root || fallbackRoot
  const initialIndex = (() => {
    const pc = pcOfName(initialRoot)
    const exact = natNames.findIndex(name => pcOfName(name) === pc)
    if (exact >= 0) return exact + 1
    for (let i = 0; i < 7; i++) {
      const diff = (pc - pcOfName(natNames[i]) + 12) % 12
      if (diff === 1 || diff === 11) return i + 1
    }
    return 1
  })()
  const initialAlter: 0 | 1 | -1 = (() => {
    const diff = (pcOfName(initialRoot) - pcOfName(natNames[initialIndex - 1]) + 12) % 12
    return diff === 1 ? 1 : diff === 11 ? -1 : 0
  })()
  const index = sel?.index ?? initialIndex
  const alter: 0 | 1 | -1 = sel?.alter ?? initialAlter
  const natural = natNames[index - 1]
  const root = alter === 0 ? natural : nameOfPc(pcOfName(natural) + alter, alter < 0)
  const prefix = degreeMode ? chordRootToDegree(root, tonic) : root

  const excludedPcs = degreeMode ? scale.map(pcOfName) : LETTER_PCS
  const basePc = pcOfName(natural)
  const canSharp = !excludedPcs.includes((basePc + 1) % 12)
  const canFlat = !excludedPcs.includes((basePc + 11) % 12)

  const pickIndex = (next: number) => setSel({ index: next, alter: 0 })
  const pickAlter = (dir: 1 | -1) => setSel({ index, alter: alter === dir ? 0 : dir })
  const writeChord = (quality: string) => {
    onChange({ root, quality, bass: value.bass || '' })
    setSel(null)
    onCommit?.()
  }

  const bassRows = [0, 1, -1].map(step => (degreeMode
    ? DEGREES.map(degree => degreeToChordRoot(degree, tonic, step))
    : LETTERS.map(letter => (step === 0 ? letter : step > 0 ? `${letter}#` : `${letter}b`))))
  const bassLabel = (bass: string) => (degreeMode ? chordRootToDegree(bass, tonic) : bass)
  const prettyBass = (bass: string) => bassLabel(bass).replace('#', '♯').replace('b', '♭')

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!acceptsShortcut(event)) return
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
      if (event.key === 'Backspace') { event.preventDefault(); onDelete(); onClose(); return }
      if (event.key === '-') { event.preventDefault(); onChange({ mark: 'sustain' }); return }
      if (event.key === '0') { event.preventDefault(); onChange({ mark: 'rest' }); return }
      const lower = event.key.toLowerCase()
      if (lower === 'l') { event.preventDefault(); setTab('bass'); return }
      if (/^[1-7]$/.test(event.key)) {
        event.preventDefault()
        setTab('chord')
        pickIndex(Number(event.key))
        return
      }
      const letter = LETTERS.indexOf(event.key.toUpperCase())
      if (letter >= 0) {
        event.preventDefault()
        setTab('chord')

        const pc = pcOfName(LETTERS[letter])
        let target = natNames.findIndex(name => pcOfName(name) === pc)
        let nextAlter: 0 | 1 | -1 = 0
        if (target < 0) {
          for (let i = 0; i < natNames.length; i++) {
            const diff = (pc - pcOfName(natNames[i]) + 12) % 12
            if (diff === 1) { target = i; nextAlter = 1; break }
            if (diff === 11) { target = i; nextAlter = -1; break }
          }
        }
        if (target >= 0) setSel({ index: target + 1, alter: nextAlter })
      }
    }
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)

  }, [acceptsShortcut, onChange, onClose, onDelete])

  return (
    <div className={`chord-panel-shell${tab === 'bass' ? ' is-bass' : ''}${tab === 'chord' && showAll ? ' is-wide' : ''}`}>
      <div className="chord-panel-menu">
        <button className={tab === 'chord' ? 'active' : ''} onClick={() => setTab('chord')} title="和弦 (C)">和弦(C)</button>
        <button className={tab === 'bass' ? 'active' : ''} onClick={() => setTab('bass')} title="低音 (L)">低音(L)</button>
        <button className="chord-del" title="删除和弦 (⌫)" onClick={() => { onDelete(); onClose() }}>删除(⌫)</button>
        <button title="关闭和弦面板" aria-label="关闭和弦面板" className="sf-chord-close" onClick={onClose}>×</button>
      </div>

      <div className="chord-panel-scorefold">
        {tab === 'chord' && (
          <>

            <div className="chord-rootbar">
              <div className="chord-root-group">
                {natNames.map((name, i) => (
                  <button key={name} className={(sel !== null || !!value.root) && index === i + 1 ? 'active' : ''} onClick={() => pickIndex(i + 1)}>
                    {degreeMode ? i + 1 : name}
                  </button>
                ))}
              </div>
              {(canSharp || canFlat) && (
                <div className="chord-alter-group">
                  {canSharp && <button className={alter === 1 ? 'active' : ''} onClick={() => pickAlter(1)} title="根音升半音">♯</button>}
                  {canFlat && <button className={alter === -1 ? 'active' : ''} onClick={() => pickAlter(-1)} title="根音降半音">♭</button>}
                </div>
              )}
            </div>
            {CHORD_GROUPS.map(group => (
              <div className="chord-group" key={group.label}>
                <div className="chord-group-label">{group.label}</div>
                <div className="chord-grid">
                  {(showAll ? group.all : group.base).map(quality => (
                    <button key={quality || 'major'}
                      className={!!value.root && value.quality === quality && !sel ? 'active' : ''}
                      onClick={() => writeChord(quality)}>
                      {prefix}{quality}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            {!showAll && <button className="chord-all-btn" onClick={() => setShowAll(true)}>显示全部和弦</button>}
          </>
        )}

        {tab === 'bass' && (
          <div className="chord-bass-grid">
            <button className={!value.bass ? 'active' : ''} onClick={() => onChange({ bass: '' })}>无</button>
            {bassRows.map((row, i) => (
              <Fragment key={i}>
                {i > 0 && <span className="chord-bass-gap" aria-hidden="true" />}
                {row.map(bass => (
                  <button key={bass} className={value.bass === bass ? 'active' : ''} onClick={() => onChange({ bass })}>

                    /{prettyBass(bass)}
                  </button>
                ))}
              </Fragment>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
