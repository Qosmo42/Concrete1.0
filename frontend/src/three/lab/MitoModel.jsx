import * as THREE from 'three'
import { Label, LabCanvas, Mat, Part } from './common'

// Longitudinal half-section of a mitochondrion: outer membrane, cristae, matrix, ATP synthases.
export default function MitoModel({ selected, onSelect }) {
  const cristae = [-2.4, -1.4, -0.4, 0.6, 1.6, 2.6]
  return (
    <LabCanvas camera={[0, 3, 9]} selected={selected} onSelect={onSelect}>
      <group rotation={[0.35, 0, 0]}>
        <Part id="externe">
          <mesh rotation={[0, 0, Math.PI / 2]} scale={[1, 1, 1]}>
            <capsuleGeometry args={[1.6, 5, 16, 48]} />
            <Mat color="#f97316" opacity={0.25} side={THREE.DoubleSide} />
          </mesh>
        </Part>
        <Part id="espace">
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[1.48, 4.9, 16, 48]} />
            <Mat color="#fde68a" opacity={0.12} side={THREE.BackSide} />
          </mesh>
        </Part>
        <Part id="matrice">
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[1.3, 4.7, 16, 48]} />
            <Mat color="#fb923c" opacity={0.35} />
          </mesh>
        </Part>
        <Part id="interne">
          {cristae.map((x, i) => (
            <mesh key={x} position={[x, i % 2 ? 0.45 : -0.45, 0]}>
              <boxGeometry args={[0.16, 1.7, 1.9]} />
              <Mat color="#ea580c" />
            </mesh>
          ))}
        </Part>
        <Part id="atpsynthase">
          {cristae.flatMap((x, i) => [-0.6, 0, 0.6].map((z) => (
            <mesh key={`${x}${z}`} position={[x + 0.16, (i % 2 ? 0.45 : -0.45) + (i % 2 ? -0.7 : 0.7), z]}>
              <sphereGeometry args={[0.12, 12, 8]} />
              <Mat color="#fef3c7" />
            </mesh>
          )))}
        </Part>
        <Label position={[0, 2, 0]}>Membrane externe</Label>
        <Label position={[-1.4, 1.2, 1]}>Crête</Label>
      </group>
    </LabCanvas>
  )
}
