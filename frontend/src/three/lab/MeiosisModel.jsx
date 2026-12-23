import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { LabCanvas, Mat, Part } from './common'

const P = '#3b82f6' // paternal
const M = '#f59e0b' // maternal
// id, origin, length; pair 1 is long, pair 2 short.
const CHROMS = [['P1', 'paternel', 2], ['M1', 'maternel', 2], ['P2', 'paternel', 1.2], ['M2', 'maternel', 1.2]]
// Chromosome centres per step (x, y). From step 4 on, chromosomes lie horizontally on the MII plate.
const POS = [
  { P1: [-1.5, 1], M1: [1.2, -0.8], P2: [-0.6, -1.6], M2: [1.6, 1.4] },
  { P1: [-0.3, 1.1], M1: [0.3, 1.1], P2: [-0.3, -1.3], M2: [0.3, -1.3] },
  { P1: [-0.35, 1.2], M1: [0.35, 1.2], P2: [0.35, -1.2], M2: [-0.35, -1.2] },
  { P1: [-2.9, 1.2], M1: [2.9, 1.2], P2: [2.9, -1.2], M2: [-2.9, -1.2] },
  { P1: [-4.9, 0], M2: [-3.0, 0], M1: [3.4, 0], P2: [5.2, 0] },
  { P1: [-4.9, 0], M2: [-3.0, 0], M1: [3.4, 0], P2: [5.2, 0] },
  { P1: [-4.6, 0], M2: [-3.1, 0], M1: [3.6, 0], P2: [5.0, 0] },
]
const CELLS = [
  [[0, 0, 4]], [[0, 0, 4]], [[0, 0, 4]],
  [[-2.6, 0, 3.2], [2.6, 0, 3.2]],
  [[-4, 0, 2.6], [4, 0, 2.6]], [[-4, 0, 2.6], [4, 0, 2.6]],
  [[-4, 2.4, 1.9], [-4, -2.4, 1.9], [4, 2.4, 1.9], [4, -2.4, 1.9]],
]

function target(step, id, k) {
  const [x, y] = POS[step][id]
  const horizontal = step >= 4
  const off = (k ? 1 : -1) * 0.14
  let dy = horizontal ? off : 0
  const dx = horizontal ? 0 : off
  if (step === 5) dy = k ? 1.1 : -1.1
  if (step === 6) dy = k ? 2.4 : -2.4
  return [x + dx, y + dy, horizontal ? Math.PI / 2 : 0]
}

function Chromatid({ step, id, k, len, colors }) {
  const ref = useRef()
  useFrame(() => {
    const [x, y, r] = target(step, id, k)
    const g = ref.current
    g.position.x += (x - g.position.x) * 0.08
    g.position.y += (y - g.position.y) * 0.08
    g.rotation.z += (r - g.rotation.z) * 0.08
  })
  const half = len / 2
  return (
    <group ref={ref}>
      <mesh position={[0, half / 2, 0]}>
        <capsuleGeometry args={[0.12, half - 0.1, 6, 12]} />
        <Mat color={colors[0]} />
      </mesh>
      <mesh position={[0, -half / 2, 0]}>
        <capsuleGeometry args={[0.12, half - 0.1, 6, 12]} />
        <Mat color={colors[1]} />
      </mesh>
    </group>
  )
}

export default function MeiosisModel({ selected, onSelect, value = 0 }) {
  const step = Math.min(value, POS.length - 1)
  const crossed = step >= 1
  // Crossing-over between one paternal and one maternal chromatid of pair 1 (lower segments swapped).
  const colorsOf = (id, origin, k) => {
    const base = origin === 'paternel' ? P : M
    if (crossed && id === 'P1' && k === 1) return [P, M]
    if (crossed && id === 'M1' && k === 0) return [M, P]
    return [base, base]
  }
  return (
    <LabCanvas camera={[0, 0, 15]} selected={selected} onSelect={onSelect}>
      {CELLS[step].map(([x, y, r], i) => (
        <mesh key={`${step}-${i}`} position={[x, y, -0.6]}>
          <circleGeometry args={[r, 48]} />
          <meshBasicMaterial color="#818cf8" transparent opacity={0.07} />
        </mesh>
      ))}
      {(step === 2 || step === 4) && (
        <mesh position={[0, 0, -0.5]}>
          <planeGeometry args={step === 2 ? [0.05, 7] : [16, 0.05]} />
          <meshBasicMaterial color="#94a3b8" transparent opacity={0.5} />
        </mesh>
      )}
      {['paternel', 'maternel'].map((origin) => (
        <Part key={origin} id={origin}>
          {CHROMS.filter((c) => c[1] === origin).flatMap(([id, , len]) => [0, 1].map((k) => (
            <Chromatid key={id + k} id={id} k={k} len={len} step={step} colors={colorsOf(id, origin, k)} />
          )))}
        </Part>
      ))}
      {(step === 1 || step === 2) && (
        <Part id="chiasma">
          <mesh position={[step === 1 ? 0 : 0, (step === 1 ? 1.1 : 1.2) - 0.45, 0.3]}>
            <torusGeometry args={[0.28, 0.05, 8, 24]} />
            <Mat color="#f8fafc" />
          </mesh>
        </Part>
      )}
    </LabCanvas>
  )
}
