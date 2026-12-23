// three.js scene of a PDB structure: instanced spheres (atoms) or tubes along the backbone.
import { useLayoutEffect, useMemo, useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { BASES, CHAIN_COLORS, CPK, RADIUS, traces } from '../lib/pdb'

function colorOf(a, mode, chainIdx) {
  if (mode === 'element') return CPK[a.el] || '#e879f9'
  if (mode === 'chain') return CHAIN_COLORS[chainIdx.get(a.chain) % CHAIN_COLORS.length]
  // "type": DNA/RNA bases in their textbook colours, proteins by chain, ligands by element
  if (a.kind === 'nucleic') return BASES[a.res] || '#e2e8f0'
  if (a.kind === 'ligand') return CPK[a.el] || '#e879f9'
  return CHAIN_COLORS[chainIdx.get(a.chain) % CHAIN_COLORS.length]
}

function Atoms({ atoms, center, mode, scale, chainIdx }) {
  const ref = useRef()
  const big = atoms.length > 6000
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), c = new THREE.Color()
    atoms.forEach((a, i) => {
      const r = (RADIUS[a.el] || 1.6) * scale
      m.makeScale(r, r, r).setPosition(a.x - center.x, a.y - center.y, a.z - center.z)
      ref.current.setMatrixAt(i, m)
      ref.current.setColorAt(i, c.set(colorOf(a, mode, chainIdx)))
    })
    ref.current.instanceMatrix.needsUpdate = true
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
  }, [atoms, center, mode, scale, chainIdx])
  return (
    <instancedMesh ref={ref} args={[null, null, atoms.length]} key={atoms.length}>
      <sphereGeometry args={[1, big ? 8 : 14, big ? 6 : 10]} />
      <meshStandardMaterial roughness={0.45} metalness={0.05} />
    </instancedMesh>
  )
}

function Backbone({ atoms, center, mode, chainIdx }) {
  const tubes = useMemo(() => traces(atoms).map((t) => {
    const curve = new THREE.CatmullRomCurve3(t.pts.map((a) => new THREE.Vector3(a.x - center.x, a.y - center.y, a.z - center.z)))
    const geo = new THREE.TubeGeometry(curve, Math.min(t.pts.length * 6, 3000), t.kind === 'nucleic' ? 1.1 : 0.7, 8, false)
    const color = mode === 'element' ? (t.kind === 'nucleic' ? '#f97316' : '#94a3b8') : CHAIN_COLORS[chainIdx.get(t.chain) % CHAIN_COLORS.length]
    return { geo, color, key: `${t.chain}-${t.pts[0].seq}-${t.kind}` }
  }), [atoms, center, mode, chainIdx])
  // DNA/RNA bases as short sticks so the double helix stays readable in this mode
  const bases = useMemo(() => atoms.filter((a) => a.kind === 'nucleic' && (a.name === "C1'" || a.name === 'N1' || a.name === 'N3')), [atoms])
  return (
    <group>
      {tubes.map((t) => <mesh key={t.key} geometry={t.geo}><meshStandardMaterial color={t.color} roughness={0.4} /></mesh>)}
      {bases.length > 0 && <Atoms atoms={bases} center={center} mode={mode === 'element' ? 'type' : mode} scale={0.55} chainIdx={chainIdx} />}
      {atoms.some((a) => a.kind === 'ligand') && <Atoms atoms={atoms.filter((a) => a.kind === 'ligand')} center={center} mode="element" scale={0.45} chainIdx={chainIdx} />}
    </group>
  )
}

export default function PdbViewer({ atoms, style, color, spin }) {
  const { center, radius, chainIdx } = useMemo(() => {
    const box = new THREE.Box3()
    atoms.forEach((a) => box.expandByPoint(new THREE.Vector3(a.x, a.y, a.z)))
    const s = box.getBoundingSphere(new THREE.Sphere())
    const idx = new Map()
    atoms.forEach((a) => { if (!idx.has(a.chain)) idx.set(a.chain, idx.size) })
    return { center: s.center, radius: Math.max(s.radius, 8), chainIdx: idx }
  }, [atoms])
  return (
    <Canvas camera={{ position: [0, 0, radius * 2.6], fov: 40, near: 0.5, far: radius * 12 }} dpr={[1, 2]}>
      <color attach="background" args={['#0b1220']} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[radius, radius, radius * 2]} intensity={1.3} />
      <directionalLight position={[-radius, -radius * 0.5, -radius]} intensity={0.35} />
      {style === 'backbone'
        ? <Backbone atoms={atoms} center={center} mode={color} chainIdx={chainIdx} />
        : <Atoms atoms={atoms} center={center} mode={color} scale={style === 'balls' ? 0.38 : 1} chainIdx={chainIdx} />}
      <OrbitControls makeDefault enablePan={false} autoRotate={spin} autoRotateSpeed={1.2} minDistance={radius * 0.6} maxDistance={radius * 6} />
    </Canvas>
  )
}
