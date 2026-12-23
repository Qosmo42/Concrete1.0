import { useMemo } from 'react'
import * as THREE from 'three'
import { Label, LabCanvas, Mat, Part } from './common'

// Stylised animal cell, cut open (a quarter removed) so the organelles are visible.
function Mitochondrion({ position, rotation }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh scale={[1, 0.45, 0.45]}>
        <capsuleGeometry args={[0.35, 0.9, 8, 16]} />
        <Mat color="#f97316" />
      </mesh>
      {[-0.35, -0.1, 0.15, 0.4].map((x) => (
        <mesh key={x} position={[0, x, 0]} rotation={[0, 0, 0]} scale={[0.9, 0.08, 0.35]}>
          <boxGeometry args={[0.5, 0.5, 0.5]} />
          <Mat color="#fdba74" />
        </mesh>
      ))}
    </group>
  )
}

export default function CellModel({ selected, onSelect }) {
  const ribosomes = useMemo(() => Array.from({ length: 70 }, () => {
    const r = 2 + Math.random() * 2.2
    const t = Math.random() * Math.PI * 1.5
    const p = Math.acos(2 * Math.random() - 1)
    return [r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t)]
  }), [])
  const golgi = [0, 1, 2, 3]
  return (
    <LabCanvas camera={[7, 4, 10]} selected={selected} onSelect={onSelect} autoRotate={!selected}>
      <Part id="membrane">
        <mesh>
          <sphereGeometry args={[5, 64, 48, 0, Math.PI * 1.5]} />
          <Mat color="#818cf8" opacity={0.28} side={THREE.DoubleSide} />
        </mesh>
      </Part>
      <Part id="hyaloplasme">
        <mesh>
          <sphereGeometry args={[4.9, 48, 32, 0, Math.PI * 1.5]} />
          <Mat color="#0e7490" opacity={0.08} side={THREE.BackSide} />
        </mesh>
      </Part>
      <Part id="noyau">
        <mesh>
          <sphereGeometry args={[1.6, 48, 32]} />
          <Mat color="#6366f1" opacity={0.85} />
        </mesh>
      </Part>
      <Part id="nucleole">
        <mesh position={[0.5, 0.4, 1.25]}>
          <sphereGeometry args={[0.45, 24, 16]} />
          <Mat color="#a5b4fc" />
        </mesh>
      </Part>
      <Part id="mitochondrie">
        <Mitochondrion position={[2.8, 1.2, 1.2]} rotation={[0.3, 0.2, 0.8]} />
        <Mitochondrion position={[-2.6, -1.4, 1.6]} rotation={[0.1, 0.9, -0.4]} />
        <Mitochondrion position={[1.6, -2.6, 2]} rotation={[0.9, 0.1, 0.2]} />
      </Part>
      <Part id="reg">
        {[2.1, 2.5, 2.9].map((r, i) => (
          <mesh key={r} rotation={[Math.PI / 2, 0, 0.3 * i]} position={[0, 0.2 * i - 0.2, 0]}>
            <torusGeometry args={[r, 0.08, 8, 48, Math.PI * 0.9]} />
            <Mat color="#34d399" />
          </mesh>
        ))}
      </Part>
      <Part id="golgi">
        {golgi.map((i) => (
          <mesh key={i} position={[-2.4, 1.6 + i * 0.28, 1.4]} rotation={[0.2, 0.4, 0]}>
            <torusGeometry args={[0.7 - i * 0.08, 0.09, 8, 32, Math.PI]} />
            <Mat color="#f59e0b" />
          </mesh>
        ))}
      </Part>
      <Part id="ribosome">
        {ribosomes.map((p, i) => (
          <mesh key={i} position={p}>
            <sphereGeometry args={[0.07, 8, 6]} />
            <Mat color="#e2e8f0" />
          </mesh>
        ))}
      </Part>
      <Part id="vesicule">
        {[[-1, 3, 2.2], [3.2, -0.4, 2.5], [-3.4, 0.6, -1.5], [0.6, -3.4, -1]].map((p, i) => (
          <mesh key={i} position={p}>
            <sphereGeometry args={[0.3, 16, 12]} />
            <Mat color="#f472b6" />
          </mesh>
        ))}
      </Part>
      <Label position={[0, 1.9, 0]}>Noyau</Label>
      <Label position={[2.8, 1.9, 1.2]}>Mitochondrie</Label>
    </LabCanvas>
  )
}
