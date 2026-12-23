import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { Label, LabCanvas, Mat, Part } from './common'

const ANG = (38 * Math.PI) / 180
const ARM = 2
const tip = (s) => [s * Math.sin(ANG) * (ARM + 0.9), Math.cos(ANG) * (ARM + 0.9), 0]

function Arm({ side }) {
  // side = -1 (left) or 1 (right). Heavy chain inside, light chain outside, variable region at the tip.
  const rot = -side * ANG
  const along = (d) => [side * Math.sin(ANG) * d, Math.cos(ANG) * d, 0]
  const perp = [Math.cos(ANG) * side * 0.22, -Math.sin(ANG) * 0.22, 0]
  const at = (d, p = 0) => along(d).map((v, i) => v + perp[i] * p)
  return (
    <group>
      <Part id="lourde">
        <mesh position={at(ARM * 0.4, -1)} rotation={[0, 0, rot]}>
          <capsuleGeometry args={[0.17, ARM * 0.7, 6, 12]} />
          <Mat color="#6366f1" />
        </mesh>
      </Part>
      <Part id="legere">
        <mesh position={at(ARM * 0.55, 1)} rotation={[0, 0, rot]}>
          <capsuleGeometry args={[0.15, ARM * 0.55, 6, 12]} />
          <Mat color="#818cf8" />
        </mesh>
      </Part>
      <Part id="variable">
        <mesh position={at(ARM + 0.25, 0)} rotation={[0, 0, rot]}>
          <capsuleGeometry args={[0.3, 0.45, 6, 12]} />
          <Mat color="#34d399" />
        </mesh>
      </Part>
    </group>
  )
}

function Antigen({ from, to, bound }) {
  const ref = useRef()
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const target = bound ? to : [from[0] + Math.sin(t * 0.7 + from[1]) * 0.4, from[1] + Math.cos(t * 0.5) * 0.4, from[2]]
    ref.current.position.x += (target[0] - ref.current.position.x) * 0.06
    ref.current.position.y += (target[1] - ref.current.position.y) * 0.06
    ref.current.position.z += (target[2] - ref.current.position.z) * 0.06
    ref.current.rotation.z += 0.004
  })
  const spikes = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2)
  return (
    <group ref={ref} position={from}>
      <mesh>
        <icosahedronGeometry args={[0.75, 1]} />
        <Mat color="#f87171" />
      </mesh>
      {spikes.map((a) => (
        <mesh key={a} position={[Math.cos(a) * 0.85, Math.sin(a) * 0.85, 0]} rotation={[0, 0, a - Math.PI / 2]}>
          <coneGeometry args={[0.16, 0.35, 8]} />
          <Mat color="#fca5a5" />
        </mesh>
      ))}
    </group>
  )
}

export default function ImmunityModel({ selected, onSelect, value = false }) {
  const [lx, ly] = tip(-1)
  const [rx, ry] = tip(1)
  return (
    <LabCanvas camera={[0, 0.5, 13]} selected={selected} onSelect={onSelect}>
      <group position={[0, -0.8, 0]}>
        <Part id="constante">
          {[-0.2, 0.2].map((x) => (
            <mesh key={x} position={[x, -1.1, 0]}>
              <capsuleGeometry args={[0.18, 1.7, 6, 12]} />
              <Mat color="#a78bfa" />
            </mesh>
          ))}
        </Part>
        <Arm side={-1} />
        <Arm side={1} />
        <Part id="antigene">
          <Antigen from={[-4.5, 3.5, -1]} to={[lx - 0.55, ly + 0.75, 0]} bound={value} />
          <Antigen from={[4.6, 3.2, 1]} to={[rx + 0.55, ry + 0.75, 0]} bound={value} />
        </Part>
        <Label position={[0, -2.6, 0]}>Région constante</Label>
        <Label position={[0, 3.6, 0]}>{value ? 'Complexe immun : antigène neutralisé' : 'Sites de fixation (régions variables)'}</Label>
      </group>
    </LabCanvas>
  )
}
