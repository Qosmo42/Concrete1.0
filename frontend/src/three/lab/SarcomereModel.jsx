import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { Label, LabCanvas, Mat, Part } from './common'
import { ACTIN, A_BAND, sarcomere } from './models'

const K = 4 // display units per µm
const ROWS = [-1.2, 0, 1.2]
const DEPTH = [-0.7, 0.7]

// Myosin heads pointing toward the Z line on each half of the thick filament.
function Heads({ y, z }) {
  const heads = []
  for (let k = 0; k < 7; k++) {
    const x = (0.12 + k * 0.1) * K
    heads.push([x, 1], [-x, -1])
  }
  return heads.map(([x, dir], i) => (
    <mesh key={i} position={[x, y + (i % 2 ? 0.16 : -0.16), z]} rotation={[0, 0, dir * (i % 2 ? -0.6 : 0.6)]}>
      <capsuleGeometry args={[0.04, 0.16, 4, 8]} />
      <Mat color="#c4b5fd" />
    </mesh>
  ))
}

function Scene({ value }) {
  const zLeft = useRef()
  const zRight = useRef()
  const actinL = useRef()
  const actinR = useRef()
  const cur = useRef(value)

  useFrame(() => {
    cur.current += (value - cur.current) * 0.15
    const half = (sarcomere(cur.current).s / 2) * K
    zLeft.current.position.x = -half
    zRight.current.position.x = half
    actinL.current.position.x = -half
    actinR.current.position.x = half
  })

  const actinLen = ACTIN * K
  const filaments = (sign) => [-1.8, -0.6, 0.6, 1.8].flatMap((y) => DEPTH.map((z) => [y, z])).map(([y, z], i) => (
    <mesh key={i} position={[sign * actinLen / 2, y, z]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.05, 0.05, actinLen, 8]} />
      <Mat color="#818cf8" />
    </mesh>
  ))

  return (
    <>
      <Part id="z">
        {[zLeft, zRight].map((ref, i) => (
          <mesh key={i} ref={ref}>
            <boxGeometry args={[0.12, 4.6, 2.2]} />
            <Mat color="#f59e0b" />
          </mesh>
        ))}
      </Part>
      <Part id="actine">
        <group ref={actinL}>{filaments(1)}</group>
        <group ref={actinR}>{filaments(-1)}</group>
      </Part>
      <Part id="myosine">
        {ROWS.flatMap((y) => DEPTH.map((z) => (
          <mesh key={`${y}${z}`} position={[0, y, z]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.11, 0.11, A_BAND * K, 10]} />
            <Mat color="#8b5cf6" />
          </mesh>
        )))}
      </Part>
      <Part id="tetes">
        {ROWS.flatMap((y) => DEPTH.map((z) => <Heads key={`${y}${z}`} y={y} z={z} />))}
      </Part>
      <Label position={[0, -2.6, 0]}>Bande A (myosine)</Label>
      <Label position={[0, 2.8, 0]}>Sarcomère : de strie Z à strie Z</Label>
    </>
  )
}

export default function SarcomereModel({ selected, onSelect, value = 0 }) {
  return (
    <LabCanvas camera={[0, 2, 14]} selected={selected} onSelect={onSelect}>
      <Scene value={value} />
    </LabCanvas>
  )
}
