// SVG animations of programme mechanisms. Each scene is a pure function of t ∈ [0, 1],
// so the timeline can be played, paused, slowed down or scrubbed freely.
// Simplified teaching diagrams: shapes and proportions are stylised, not to scale.

const clamp = (x) => Math.max(0, Math.min(1, x))
const seg = (t, a, b) => clamp((t - a) / (b - a))
const ease = (x) => x * x * (3 - 2 * x)
const mix = (a, b, f) => a + (b - a) * f
const C = { A: '#34D399', T: '#F59E0B', G: '#818cf8', C: '#818CF8', U: '#F472B6' }
const PAIR = { A: 'T', T: 'A', G: 'C', C: 'G' }
const TEXT = { fill: '#cbd5e1', fontSize: 12, fontFamily: 'inherit' }

function Legend({ items, x = 12, y = 18 }) {
  let cursor = x
  return (
    <g>
      {items.map(([color, label]) => {
        const at = cursor
        cursor += label.length * 6 + 30
        return (
          <g key={label} transform={`translate(${at}, ${y})`}>
            <rect width="10" height="10" y="-9" rx="2" fill={color} />
            <text x="15" {...TEXT} fontSize="11">{label}</text>
          </g>
        )
      })}
    </g>
  )
}

// ---------------------------------------------------------------- réplication
const SEQ = 'ATGCGTACCTGA'.split('')
function replication(t) {
  const N = SEQ.length
  const x0 = 48
  const dx = 44
  const fork = x0 - 30 + ease(seg(t, 0.06, 0.8)) * (N * dx + 110)
  const out = []
  SEQ.forEach((b, i) => {
    const x = x0 + i * dx
    const open = clamp((fork - x) / 50)
    const sep = ease(open) * 52
    const yTop = 150 - sep
    const yBot = 190 + sep
    const made = clamp((fork - 60 - x) / 30)        // polymerase follows the fork
    out.push(
      <g key={i}>
        <rect x={x - 3} y={yTop - 4} width="40" height="6" rx="3" fill="#475569" />
        <rect x={x - 3} y={yBot - 2} width="40" height="6" rx="3" fill="#475569" />
        <rect x={x + 10} y={yTop + 2} width="12" height={open > 0 ? 16 : 17} rx="2" fill={C[b]} />
        <rect x={x + 10} y={yBot - 18} width="12" height={open > 0 ? 16 : 17} rx="2" fill={C[PAIR[b]]} />
        <text x={x + 16} y={yTop - 8} textAnchor="middle" {...TEXT} fontSize="10">{b}</text>
        <text x={x + 16} y={yBot + 16} textAnchor="middle" {...TEXT} fontSize="10">{PAIR[b]}</text>
        {made > 0 && (
          <g opacity={made}>
            <rect x={x + 10} y={yTop + 19} width="12" height="16" rx="2" fill={C[PAIR[b]]} />
            <rect x={x - 3} y={yTop + 35} width="40" height="6" rx="3" fill="#f8fafc" />
            <rect x={x + 10} y={yBot - 35} width="12" height="16" rx="2" fill={C[b]} />
            <rect x={x - 3} y={yBot - 41} width="40" height="6" rx="3" fill="#f8fafc" />
          </g>
        )}
      </g>,
    )
  })
  const inFork = fork > x0 && fork < x0 + N * dx
  return (
    <g>
      <Legend items={[['#475569', 'Brin ancien (matrice)'], ['#f8fafc', 'Brin nouveau'], [C.A, 'A'], [C.T, 'T'], [C.G, 'G'], [C.C, 'C']]} />
      {out}
      {inFork && (
        <g>
          <circle cx={fork + 8} cy="170" r="16" fill="#e11d48" opacity="0.85" />
          <text x={fork + 8} y="174" textAnchor="middle" fill="#fff" fontSize="9">hélicase</text>
          {fork - 70 > x0 && <text x={fork - 70} y="172" textAnchor="middle" {...TEXT} fontSize="10">ADN polymérase →</text>}
        </g>
      )}
      {t > 0.88 && (
        <g opacity={seg(t, 0.88, 0.93)}>
          <text x="300" y="56" textAnchor="middle" {...TEXT} fontSize="13">Molécule 1 : brin ancien + brin nouveau</text>
          <text x="300" y="318" textAnchor="middle" {...TEXT} fontSize="13">Molécule 2 : brin ancien + brin nouveau</text>
        </g>
      )}
    </g>
  )
}

// ---------------------------------------------------------------- traduction
const CODONS = [['AUG', 'Met'], ['UUC', 'Phe'], ['GGA', 'Gly'], ['UGG', 'Trp'], ['CAC', 'His'], ['UGA', null]]
function traduction(t) {
  const p = ease(seg(t, 0.06, 0.82)) * 5          // ribosome position, in codons
  const k = Math.min(5, Math.floor(p + 1e-6))
  const within = p - Math.floor(p)
  const rx = 70 + p * 84 + 38
  const release = seg(t, 0.86, 1)
  const made = Math.min(5, k + (within > 0.5 || k === 5 ? 1 : 0))
  const chain = CODONS.slice(0, made).filter((c) => c[1])
  return (
    <g>
      <text x="12" y="20" {...TEXT}>ARNm 5′ → 3′ (cytoplasme)</text>
      <line x1="40" x2="590" y1="250" y2="250" stroke="#F472B6" strokeWidth="4" />
      {CODONS.map(([codon], i) => (
        <g key={codon + i} transform={`translate(${70 + i * 84}, 250)`}>
          {codon.split('').map((n, j) => <rect key={j} x={j * 26} y="2" width="22" height="18" rx="3" fill={C[n]} />)}
          <text x="37" y="40" textAnchor="middle" {...TEXT} fontWeight={i === k ? 700 : 400}>{codon}</text>
          {i === 5 && <text x="37" y="56" textAnchor="middle" {...TEXT} fontSize="10">codon stop</text>}
        </g>
      ))}
      <g opacity={1 - release * 0.6}>
        <ellipse cx={rx} cy="215" rx="58" ry="34" fill="#64748b" opacity="0.55" />
        <ellipse cx={rx} cy="262" rx="64" ry="20" fill="#64748b" opacity="0.4" />
        <text x={rx + 62} y="196" {...TEXT} fontSize="11">ribosome</text>
      </g>
      {k < 5 && (
        <g transform={`translate(${rx - 20}, ${mix(120, 196, ease(clamp(within * 2.2)))})`} opacity={k === 5 ? 0 : 1}>
          <path d="M0 30 L0 8 Q20 -8 40 8 L40 30" fill="none" stroke="#A3E635" strokeWidth="5" />
          <circle cx="20" cy="-14" r="12" fill="#0ea5e9" opacity={within > 0.5 ? 0 : 1} />
          <text x="20" y="-10" textAnchor="middle" fill="#fff" fontSize="8" opacity={within > 0.5 ? 0 : 1}>{CODONS[k][1]}</text>
          <text x="-6" y="22" textAnchor="end" fill="#A3E635" fontSize="10">ARNt</text>
        </g>
      )}
      {chain.map(([, aa], i) => {
        const n = chain.length
        const cx = rx - 30 - (n - 1 - i) * 40
        const cy = 150 - release * 90
        return (
          <g key={aa}>
            {i > 0 && <line x1={cx - 40} x2={cx} y1={cy} y2={cy} stroke="#e2e8f0" strokeWidth="2" />}
            <circle cx={cx} cy={cy} r="16" fill="#0ea5e9" />
            <text x={cx} y={cy + 4} textAnchor="middle" fill="#fff" fontSize="10">{aa}</text>
          </g>
        )
      })}
      {release > 0.3 && <text x="300" y="40" textAnchor="middle" {...TEXT} fontSize="13" opacity={release}>Chaîne Met-Phe-Gly-Trp-His libérée : le codon stop n’est lu par aucun ARNt</text>}
    </g>
  )
}

// ---------------------------------------------------------------- méiose
// 4 chromosomes (2 pairs) × 2 chromatids. Blue = paternal, red = maternal.
const CHROMS = [
  { color: '#60A5FA', len: 44 }, { color: '#F87171', len: 44 },
  { color: '#60A5FA', len: 26 }, { color: '#F87171', len: 26 },
]
// [x, y, rotation°] of each chromosome per phase (0 interphase … 7 four cells)
const KEY = [
  [[230, 120, 20], [380, 215, -30], [310, 105, 60], [255, 230, 10]],
  [[228, 170, 0], [252, 170, 0], [348, 170, 0], [372, 170, 0]],
  [[286, 125, 0], [314, 125, 0], [314, 215, 0], [286, 215, 0]],
  [[180, 125, 0], [420, 125, 0], [420, 215, 0], [180, 215, 0]],
  [[170, 140, 0], [430, 140, 0], [430, 200, 0], [170, 200, 0]],
  [[145, 170, 90], [405, 170, 90], [455, 170, 90], [195, 170, 90]],
  [[145, 170, 90], [405, 170, 90], [455, 170, 90], [195, 170, 90]],
  [[145, 170, 90], [405, 170, 90], [455, 170, 90], [195, 170, 90]],
]
function chromatidPos(ph, c, k) {
  const i = Math.min(6, Math.floor(ph))
  const f = ease(ph - i)
  const a = KEY[i][c]
  const b = KEY[Math.min(7, i + 1)][c]
  let [x, y, r] = [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f)]
  const rad = (r * Math.PI) / 180
  x += Math.cos(rad) * (k ? 5 : -5)
  y += Math.sin(rad) * (k ? 5 : -5)
  const split = ease(seg(ph, 5, 6))                 // anaphase II: chromatids part, up and down
  y += (k ? 1 : -1) * split * 68
  return [x, y, r]
}
function meiose(t) {
  const ph = t * 7
  const s1 = ease(seg(ph, 3.2, 4))
  const s2 = ease(seg(ph, 5.9, 6.6))
  const cells = []
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    cells.push(<ellipse key={`${sx}${sy}`} cx={300 + sx * 130 * s1} cy={170 + sy * 72 * s2} rx={mix(250, 118, s1)} ry={mix(132, 128, s1) - 62 * s2}
      fill="#818cf8" fillOpacity="0.035" stroke="#818cf8" strokeOpacity="0.5" strokeWidth="2" />)
  }
  const equator1 = 1 - Math.min(1, Math.abs(ph - 2) * 1.5)
  const equator2 = 1 - Math.min(1, Math.abs(ph - 5) * 1.5)
  return (
    <g>
      <Legend items={[['#60A5FA', 'Chromosome d’origine paternelle'], ['#F87171', 'Chromosome d’origine maternelle']]} />
      {cells}
      {equator1 > 0 && <line x1="300" x2="300" y1="60" y2="280" stroke="#facc15" strokeDasharray="6 5" opacity={equator1} />}
      {equator2 > 0 && [170, 430].map((x) => <line key={x} x1={x - 100} x2={x + 100} y1="170" y2="170" stroke="#facc15" strokeDasharray="6 5" opacity={equator2} />)}
      {CHROMS.map((ch, c) => [0, 1].map((k) => {
        const [x, y, r] = chromatidPos(ph, c, k)
        return <rect key={`${c}${k}`} x={x - 4} y={y - ch.len / 2} width="8" height={ch.len} rx="4" fill={ch.color} transform={`rotate(${r} ${x} ${y})`} />
      }))}
      <text x="588" y="330" textAnchor="end" {...TEXT} fontSize="11">{ph < 3.5 ? '1 cellule 2n = 4' : ph < 6.3 ? '2 cellules n = 2 (chromosomes à 2 chromatides)' : '4 cellules n = 2 (chromosomes à 1 chromatide)'}</text>
    </g>
  )
}

// ---------------------------------------------------------------- phagocytose
function phagocytose(t) {
  const approach = ease(seg(t, 0.02, 0.2))
  const wrap = ease(seg(t, 0.28, 0.48))
  const inside = ease(seg(t, 0.48, 0.6))
  const lyso = ease(seg(t, 0.6, 0.72))
  const digest = ease(seg(t, 0.72, 0.84))
  const out = ease(seg(t, 0.86, 1))
  const bx = mix(540, 372, approach) - inside * 112
  const by = 170
  const arm = wrap * (1 - inside)
  return (
    <g>
      <Legend items={[['#38bdf8', 'Macrophage'], ['#a3e635', 'Bactérie'], ['#c084fc', 'Lysosomes (enzymes)']]} />
      <ellipse cx="240" cy="170" rx="120" ry="100" fill="#38bdf8" fillOpacity="0.18" stroke="#38bdf8" strokeWidth="3" />
      {arm > 0 && [-1, 1].map((s) => (
        <ellipse key={s} cx={mix(345, 372, arm)} cy={170 + s * mix(60, 34, arm)} rx={mix(20, 40, arm)} ry="18" fill="#38bdf8" fillOpacity="0.25" stroke="#38bdf8" strokeWidth="3" opacity={arm} />
      ))}
      <circle cx="200" cy="150" r="30" fill="#0ea5e9" fillOpacity="0.4" />
      <text x="200" y="154" textAnchor="middle" {...TEXT} fontSize="10">noyau</text>
      {inside > 0 && <circle cx={bx} cy={by} r={30} fill="none" stroke="#e2e8f0" strokeDasharray="4 3" opacity={1 - out} />}
      {[0, 1, 2].map((i) => {
        const sx = [190, 230, 280][i]
        const sy = [230, 245, 228][i]
        return <circle key={i} cx={mix(sx, bx + (i - 1) * 14, lyso)} cy={mix(sy, by + 18, lyso)} r={mix(9, 5, digest)} fill="#c084fc" opacity={1 - digest * 0.7} />
      })}
      {digest < 1 && (
        <g opacity={1 - digest}>
          <rect x={bx - 18} y={by - 9} width="36" height="18" rx="9" fill="#a3e635" transform={`rotate(-12 ${bx} ${by})`} />
        </g>
      )}
      {digest > 0 && [0, 1, 2, 3].map((i) => (
        <circle key={i} cx={mix(bx + (i - 1.5) * 8, 100 - i * 18, out)} cy={by + (i % 2 ? 6 : -6) + out * (i - 1.5) * 20} r="3.5" fill="#a3e635" opacity={digest} />
      ))}
      {out > 0 && <text x="60" y="300" {...TEXT} fontSize="11" opacity={out}>déchets rejetés (exocytose)</text>}
    </g>
  )
}

// ---------------------------------------------------------------- subduction
const TRENCH = [330, 140]
const DIP = (35 * Math.PI) / 180
function onPlate(s) {               // point at distance s along the plate's top (horizontal, then slab)
  if (s <= TRENCH[0]) return [s, TRENCH[1]]
  const d = s - TRENCH[0]
  return [TRENCH[0] + d * Math.cos(DIP), TRENCH[1] + d * Math.sin(DIP)]
}
function subduction(t) {
  const shift = t * 160
  const stripes = []
  for (let j = 0; j < 16; j += 1) {
    const s = (j * 40 + shift) % 640
    const [x, y] = onPlate(s)
    const [nx, ny] = s > TRENCH[0] ? [-Math.sin(DIP), Math.cos(DIP)] : [0, 1]
    if (y < 335) stripes.push(<line key={j} x1={x} y1={y} x2={x + nx * 30} y2={y + ny * 30} stroke={j % 2 ? '#1e3a8a' : '#94a3b8'} strokeWidth="9" opacity="0.6" />)
  }
  const quakes = [[0.22, 120], [0.32, 170], [0.42, 220], [0.52, 260], [0.62, 300]]
  const magma = ease(seg(t, 0.62, 0.85))
  const erupt = ease(seg(t, 0.82, 0.95))
  const slabEnd = onPlate(640)
  const plate = `M0 140 L${TRENCH[0]} 140 L${slabEnd[0]} ${slabEnd[1]} L${slabEnd[0] - 30 * Math.sin(DIP)} ${slabEnd[1] + 30 * Math.cos(DIP)} L${TRENCH[0] - 30 * Math.tan(DIP / 2)} 170 L0 170 Z`
  return (
    <g>
      <rect x="0" y="100" width="330" height="40" fill="#1d4ed8" opacity="0.35" />
      <text x="20" y="125" {...TEXT}>Océan</text>
      <path d={plate} fill="#475569" />
      <g clipPath="url(#plate-clip)">{stripes}</g>
      <defs>
        <clipPath id="plate-clip"><path d={plate} /></clipPath>
      </defs>
      <path d="M330 140 L360 104 L600 96 L600 200 L470 205 L380 178 Z" fill="#a16207" opacity="0.85" />
      <text x="500" y="150" {...TEXT}>Continent</text>
      <path d="M455 102 L470 70 L485 101 Z" fill="#78350f" />
      {erupt > 0 && <circle cx="470" cy={66 - erupt * 18} r={4 + erupt * 10} fill="#f97316" opacity={1 - erupt * 0.4} />}
      {magma > 0 && <circle cx="470" cy={mix(250, 110, magma)} r="9" fill="#f97316" opacity={0.9 - magma * 0.3} />}
      <text x="12" y="330" {...TEXT} fontSize="11">Asthénosphère</text>
      <path d="M60 155 l40 0 m-8 -6 l8 6 l-8 6" stroke="#facc15" strokeWidth="2.5" fill="none" />
      {quakes.map(([at, s], i) => {
        const [x, y] = onPlate(TRENCH[0] + s - 100)
        const on = seg(t, at, at + 0.04)
        return on > 0 && <circle key={i} cx={x + 6} cy={y + 8} r={4 + (1 - on) * 6} fill="#ef4444" opacity={0.5 + 0.5 * on} />
      })}
      <text x="330" y="92" textAnchor="middle" {...TEXT} fontSize="11">fosse</text>
    </g>
  )
}

export const SCENES = {
  replication: {
    duration: 14, render: replication,
    steps: [
      { at: 0, text: 'Molécule d’ADN double brin : A face à T, G face à C.' },
      { at: 0.12, text: 'L’hélicase rompt les liaisons hydrogène et ouvre la double hélice (fourche de réplication).' },
      { at: 0.3, text: 'L’ADN polymérase ajoute, face à chaque brin ancien, des nucléotides complémentaires.' },
      { at: 0.9, text: 'Deux molécules identiques, chacune formée d’un brin ancien et d’un brin nouveau : réplication semi-conservative.' },
    ],
  },
  traduction: {
    duration: 14, render: traduction,
    steps: [
      { at: 0, text: 'Initiation : le ribosome se fixe sur l’ARNm au niveau du codon AUG ; l’ARNt apporte la méthionine.' },
      { at: 0.15, text: 'Élongation : à chaque codon, un ARNt d’anticodon complémentaire apporte l’acide aminé correspondant.' },
      { at: 0.4, text: 'Une liaison peptidique relie chaque nouvel acide aminé à la chaîne ; le ribosome avance de codon en codon.' },
      { at: 0.84, text: 'Terminaison : au codon stop (UGA), aucun ARNt ne se fixe ; la chaîne polypeptidique est libérée.' },
    ],
  },
  meiose: {
    duration: 18, render: meiose,
    steps: [
      { at: 0, text: 'Cellule mère diploïde (2n = 4) après réplication : chaque chromosome a deux chromatides.' },
      { at: 1 / 7, text: 'Prophase I : les chromosomes homologues s’apparient (tétrades) ; des crossing-over peuvent se produire.' },
      { at: 2 / 7, text: 'Métaphase I : les paires d’homologues se placent de part et d’autre du plan équatorial.' },
      { at: 3 / 7, text: 'Anaphase I : les homologues se séparent au hasard vers les deux pôles (brassage interchromosomique).' },
      { at: 4 / 7, text: 'Télophase I : deux cellules haploïdes (n = 2), chromosomes encore à deux chromatides.' },
      { at: 5 / 7, text: 'Métaphase II puis anaphase II : les chromatides sœurs se séparent, comme dans une mitose.' },
      { at: 6.7 / 7, text: 'Fin de la méiose : quatre cellules haploïdes (n = 2), chromosomes à une chromatide.' },
    ],
  },
  phagocytose: {
    duration: 14, render: phagocytose,
    steps: [
      { at: 0, text: 'Le macrophage est attiré vers la bactérie (chimiotactisme).' },
      { at: 0.2, text: 'Adhésion : la bactérie se fixe sur la membrane du macrophage.' },
      { at: 0.28, text: 'Ingestion : des pseudopodes entourent la bactérie, enfermée dans une vésicule de phagocytose.' },
      { at: 0.6, text: 'Digestion : les lysosomes fusionnent avec la vésicule et leurs enzymes digèrent la bactérie.' },
      { at: 0.86, text: 'Rejet : les déchets sont expulsés par exocytose.' },
    ],
  },
  subduction: {
    duration: 16, render: subduction,
    steps: [
      { at: 0, text: 'Convergence : la lithosphère océanique, dense et âgée, avance vers la lithosphère continentale.' },
      { at: 0.15, text: 'Au niveau de la fosse, elle plonge sous la plaque continentale dans l’asthénosphère.' },
      { at: 0.22, text: 'Des séismes se produisent le long de la plaque plongeante, de plus en plus profonds (plan de Wadati-Benioff).' },
      { at: 0.62, text: 'En profondeur, l’eau libérée par la plaque provoque la fusion partielle du manteau sus-jacent : un magma remonte.' },
      { at: 0.82, text: 'Volcanisme explosif andésitique et mise en place de granitoïdes sur la plaque chevauchante.' },
    ],
  },
}
