import { useMemo } from 'react'
import { Label, LabCanvas, Mat, Part } from './common'

// Stylised cross-section of an ocean-continent subduction (Andes type). Vertical scale exaggerated.
const DEPTH = 3 // thickness of the block (z)
const DIP = (32 * Math.PI) / 180

function Slab() {
  // Oceanic lithosphere: flat part then bending under the continent.
  return (
    <group>
      <mesh position={[-4.5, 0, 0]}>
        <boxGeometry args={[7, 0.9, DEPTH]} />
        <Mat color="#1e3a8a" />
      </mesh>
      <mesh position={[-1 + Math.cos(DIP) * 3.3, -Math.sin(DIP) * 3.3, 0]} rotation={[0, 0, -DIP]}>
        <boxGeometry args={[6.6, 0.9, DEPTH]} />
        <Mat color="#1e40af" />
      </mesh>
    </group>
  )
}

export default function SubductionModel({ selected, onSelect, value = false }) {
  const quakes = useMemo(() => Array.from({ length: 26 }, (_, i) => {
    const d = 0.3 + (i / 26) * 6.2
    return [-1 + Math.cos(DIP) * d + (Math.random() - 0.5) * 0.3, 0.2 - Math.sin(DIP) * d + (Math.random() - 0.5) * 0.5, DEPTH / 2 + 0.12]
  }), [])
  return (
    <LabCanvas camera={[1, 2.5, 19]} selected={selected} onSelect={onSelect} maxDistance={24}>
      <Part id="asthenosphere">
        <mesh position={[0, -3.6, -0.02]}>
          <boxGeometry args={[16, 5.4, DEPTH - 0.05]} />
          <Mat color="#7c2d12" opacity={0.55} />
        </mesh>
      </Part>
      <Part id="oceanique"><Slab /></Part>
      <Part id="continentale">
        <mesh position={[4.6, 0.55, 0]}>
          <boxGeometry args={[6.8, 2, DEPTH]} />
          <Mat color="#a16207" />
        </mesh>
        <mesh position={[4.2, 1.9, 0]} scale={[1, 0.6, 1]}>
          <cylinderGeometry args={[0.3, 2.4, 1.4, 4, 1]} />
          <Mat color="#ca8a04" />
        </mesh>
      </Part>
      <Part id="fosse">
        <mesh position={[-1.05, 0.55, 0]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[0.5, 0.5, DEPTH + 0.02]} />
          <Mat color="#0f172a" />
        </mesh>
      </Part>
      <Part id="prisme">
        <mesh position={[0.15, 0.6, 0]} rotation={[0, 0, 0.35]}>
          <boxGeometry args={[1.4, 0.55, DEPTH + 0.01]} />
          <Mat color="#65a30d" />
        </mesh>
      </Part>
      <Part id="volcan">
        <mesh position={[3, 2.5, 0]}>
          <coneGeometry args={[0.9, 1.4, 24]} />
          <Mat color="#dc2626" />
        </mesh>
        <mesh position={[3, -0.2, 0]}>
          <cylinderGeometry args={[0.08, 0.2, 4, 8]} />
          <Mat color="#fb923c" opacity={0.8} />
        </mesh>
      </Part>
      <mesh position={[-4.5, 0.75, 0]}>
        <boxGeometry args={[7, 0.6, DEPTH]} />
        <meshStandardMaterial color="#0ea5e9" transparent opacity={0.35} />
      </mesh>
      {value && (
        <Part id="seismes">
          {quakes.map((p, i) => (
            <mesh key={i} position={p}>
              <sphereGeometry args={[0.16, 10, 8]} />
              <Mat color="#fef08a" />
            </mesh>
          ))}
        </Part>
      )}
      <Label position={[-4.5, 1.4, 0]}>Océan</Label>
      <Label position={[3, 3.6, 0]}>Arc volcanique</Label>
      <Label position={[-1.1, -0.3, 1.7]}>Fosse</Label>
      <Label position={[-2.5, -1.3, 0]}>Plaque océanique</Label>
      <Label position={[6, 0.6, 1.6]}>Plaque continentale</Label>
    </LabCanvas>
  )
}
