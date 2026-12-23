import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { Label, LabCanvas, Mat, Part } from './common'

// mRNA: AUG GCA UGG AAA GAG UAA (the sequence of the library exercise) → Met-Ala-Trp-Lys-Glu.
const CODONS = ['AUG', 'GCA', 'UGG', 'AAA', 'GAG', 'UAA']
const AA = ['Met', 'Ala', 'Trp', 'Lys', 'Glu']
const AA_COLORS = ['#34d399', '#818cf8', '#f59e0b', '#f472b6', '#a78bfa']
const NT_COLORS = { A: '#34d399', U: '#f87171', G: '#818cf8', C: '#6366f1' }
const W = 1.5 // width of one codon

function Scene({ value }) {
  const ribo = useRef()
  const step = Math.min(value, CODONS.length - 1)
  const done = step === CODONS.length - 1
  const x0 = -((CODONS.length - 1) * W) / 2
  useFrame(() => {
    const target = x0 + step * W
    ribo.current.position.x += (target - ribo.current.position.x) * 0.12
  })
  const chainLen = Math.min(step + 1, AA.length)
  return (
    <>
      <Part id="arnm">
        {CODONS.flatMap((codon, c) => [...codon].map((nt, k) => (
          <mesh key={`${c}${k}`} position={[x0 + c * W + (k - 1) * 0.45, -1.6, 0]}>
            <boxGeometry args={[0.38, 0.5, 0.3]} />
            <Mat color={NT_COLORS[nt]} />
          </mesh>
        )))}
        <mesh position={[0, -1.95, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.06, 0.06, CODONS.length * W + 1, 8]} />
          <Mat color="#e2e8f0" />
        </mesh>
      </Part>
      {CODONS.map((codon, c) => <Label key={codon + c} position={[x0 + c * W, -2.5, 0]}>{codon}</Label>)}
      <group ref={ribo} position={[x0, 0, 0]}>
        <Part id="ribosome">
          <mesh position={[0, -1.1, 0]} scale={[1.5, 0.7, 1]}>
            <sphereGeometry args={[0.9, 32, 16]} />
            <Mat color="#64748b" opacity={0.55} />
          </mesh>
          <mesh position={[0, 0.4, 0]} scale={[1.3, 1, 1]}>
            <sphereGeometry args={[1.05, 32, 16]} />
            <Mat color="#94a3b8" opacity={0.45} />
          </mesh>
        </Part>
        {!done && (
          <Part id="arnt">
            <mesh position={[0, -0.6, 0.2]}>
              <boxGeometry args={[0.5, 1.2, 0.2]} />
              <Mat color="#fde047" />
            </mesh>
            <mesh position={[0, 0.2, 0.2]}>
              <sphereGeometry args={[0.28, 16, 12]} />
              <Mat color={AA_COLORS[step]} />
            </mesh>
          </Part>
        )}
        <Part id="chaine">
          {Array.from({ length: done ? 0 : chainLen }, (_, i) => (
            <mesh key={i} position={[-0.35 - (chainLen - 1 - i) * 0.55, 1.6 + Math.sin(i) * 0.2, 0]}>
              <sphereGeometry args={[0.26, 16, 12]} />
              <Mat color={AA_COLORS[i]} />
            </mesh>
          ))}
        </Part>
      </group>
      {done && (
        <Part id="chaine">
          {AA.map((a, i) => (
            <mesh key={a} position={[-2 + i * 0.7, 2.6, 0]}>
              <sphereGeometry args={[0.3, 16, 12]} />
              <Mat color={AA_COLORS[i]} />
            </mesh>
          ))}
          <Label position={[0.8, 3.3, 0]}>Met – Ala – Trp – Lys – Glu</Label>
        </Part>
      )}
    </>
  )
}

export default function SynthesisModel({ selected, onSelect, value = 0 }) {
  return (
    <LabCanvas camera={[0, 1.5, 12]} selected={selected} onSelect={onSelect}>
      <Scene value={value} />
    </LabCanvas>
  )
}
