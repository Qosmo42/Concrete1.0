// Interactive, simplified DNA double helix. This is a pedagogical illustration, not an
// atomic model: proportions are stylised and the base sequence is illustrative.
import { Html, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'

const BASE_COLORS = { A: '#34D399', T: '#F59E0B', G: '#22D3EE', C: '#6366F1' }
const PARTNER = { A: 'T', T: 'A', G: 'C', C: 'G' }
const BASE_NAMES = {
  fr: { A: 'Adénine', T: 'Thymine', G: 'Guanine', C: 'Cytosine' },
  ar: { A: 'أدينين', T: 'تيمين', G: 'غوانين', C: 'سيتوزين' },
}
const HBONDS = {
  fr: ['2 liaisons hydrogène', '3 liaisons hydrogène'],
  ar: ['رابطتان هيدروجينيتان', '3 روابط هيدروجينية'],
}
const PATTERN = 'ATGCGTACCGATTGCAAGCTTAGCGCATGA' // illustrative, not a real gene

const RADIUS = 1.5
const RISE = 0.34
const TWIST = (2 * Math.PI) / 10 // ~10 base pairs per turn
const GROOVE_OFFSET = (150 * Math.PI) / 180 // unequal grooves (major/minor), stylised

function helixPoint(i, offset, count) {
  const a = i * TWIST + offset
  return new THREE.Vector3(RADIUS * Math.cos(a), (i - (count - 1) / 2) * RISE, RADIUS * Math.sin(a))
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}

function Helix({ pairs, autoRotate, lang, showLabels }) {
  const group = useRef()
  const rods = useRef()
  const nodes = useRef()
  const [hovered, setHovered] = useState(null)

  const data = useMemo(() => {
    const s1 = [], s2 = [], bases = []
    for (let i = 0; i < pairs; i++) {
      s1.push(helixPoint(i, 0, pairs))
      s2.push(helixPoint(i, GROOVE_OFFSET, pairs))
      const b = PATTERN[i % PATTERN.length]
      bases.push([b, PARTNER[b]])
    }
    return {
      s1, s2, bases,
      curve1: new THREE.CatmullRomCurve3(s1),
      curve2: new THREE.CatmullRomCurve3(s2),
    }
  }, [pairs])

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D()
    const up = new THREE.Vector3(0, 1, 0)
    const color = new THREE.Color()
    data.bases.forEach(([b1, b2], i) => {
      const a = data.s1[i], c = data.s2[i]
      const mid = a.clone().lerp(c, 0.5)
      // Each base pair = two half rods so each base keeps its own colour.
      ;[[a, mid, b1], [mid, c, b2]].forEach(([from, to, base], k) => {
        const dir = to.clone().sub(from)
        dummy.position.copy(from).add(dir.clone().multiplyScalar(0.5))
        dummy.quaternion.setFromUnitVectors(up, dir.clone().normalize())
        dummy.scale.set(1, dir.length(), 1)
        dummy.updateMatrix()
        rods.current.setMatrixAt(i * 2 + k, dummy.matrix)
        const highlight = hovered === i ? 1.8 : 1.1
        rods.current.setColorAt(i * 2 + k, color.set(BASE_COLORS[base]).multiplyScalar(highlight))
      })
      ;[a, c].forEach((p, k) => {
        dummy.position.copy(p)
        dummy.quaternion.identity()
        dummy.scale.setScalar(1)
        dummy.updateMatrix()
        nodes.current.setMatrixAt(i * 2 + k, dummy.matrix)
      })
    })
    rods.current.instanceMatrix.needsUpdate = true
    rods.current.instanceColor.needsUpdate = true
    nodes.current.instanceMatrix.needsUpdate = true
  }, [data, hovered])

  useFrame((_, dt) => {
    if (autoRotate && hovered === null && group.current) group.current.rotation.y += dt * 0.22
  })

  const label = hovered !== null && data.bases[hovered]
  const names = BASE_NAMES[lang] || BASE_NAMES.fr

  return (
    <group ref={group} rotation={[0, 0, 0.18]}>
      <mesh>
        <tubeGeometry args={[data.curve1, pairs * 8, 0.09, 10, false]} />
        <meshStandardMaterial color="#22D3EE" emissive="#0e7490" emissiveIntensity={0.6} roughness={0.35} metalness={0.2} />
      </mesh>
      <mesh>
        <tubeGeometry args={[data.curve2, pairs * 8, 0.09, 10, false]} />
        <meshStandardMaterial color="#818CF8" emissive="#4338ca" emissiveIntensity={0.6} roughness={0.35} metalness={0.2} />
      </mesh>
      <instancedMesh ref={nodes} args={[null, null, pairs * 2]}>
        <sphereGeometry args={[0.17, 16, 16]} />
        <meshStandardMaterial color="#E0F2FE" emissive="#38bdf8" emissiveIntensity={0.35} roughness={0.3} />
      </instancedMesh>
      <instancedMesh
        ref={rods}
        args={[null, null, pairs * 2]}
        onPointerMove={(e) => {
          e.stopPropagation()
          setHovered(Math.floor(e.instanceId / 2))
        }}
        onPointerOut={() => setHovered(null)}
      >
        <cylinderGeometry args={[0.07, 0.07, 1, 10]} />
        <meshStandardMaterial roughness={0.45} toneMapped={false} />
      </instancedMesh>
      {showLabels && label && (
        <Html position={data.s1[hovered].clone().lerp(data.s2[hovered], 0.5)} center distanceFactor={9} zIndexRange={[10, 0]}>
          <div className="dna-tip">
            <strong style={{ color: BASE_COLORS[label[0]] }}>{names[label[0]]}</strong>
            <span> — </span>
            <strong style={{ color: BASE_COLORS[label[1]] }}>{names[label[1]]}</strong>
            <div className="dna-tip-sub">{HBONDS[lang === 'ar' ? 'ar' : 'fr'][label[0] === 'A' || label[0] === 'T' ? 0 : 1]}</div>
          </div>
        </Html>
      )}
    </group>
  )
}

function Particles({ count }) {
  const ref = useRef()
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 18
      arr[i * 3 + 1] = (Math.random() - 0.5) * 14
      arr[i * 3 + 2] = (Math.random() - 0.5) * 10 - 2
    }
    return arr
  }, [count])
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.02
  })
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.04} color="#7dd3fc" transparent opacity={0.55} sizeAttenuation depthWrite={false} />
    </points>
  )
}

export default function DnaHelix({ interactive = true, zoom = false, lang = 'fr', showLabels = true }) {
  const wrap = useRef()
  const [visible, setVisible] = useState(true)
  const reduced = usePrefersReducedMotion()
  const isMobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches

  // Stop rendering when the canvas scrolls out of view: saves GPU/battery on long pages.
  useEffect(() => {
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.01 })
    if (wrap.current) io.observe(wrap.current)
    return () => io.disconnect()
  }, [])

  return (
    <div ref={wrap} style={{ width: '100%', height: '100%' }}>
      <Canvas
        frameloop={visible ? 'always' : 'never'}
        dpr={[1, isMobile ? 1.5 : 2]}
        camera={{ position: [0, 0, 15], fov: 45 }}
        gl={{ antialias: !isMobile, powerPreference: 'high-performance', alpha: true }}
        aria-label="Modèle 3D simplifié de la double hélice d'ADN"
        role="img"
      >
        <ambientLight intensity={0.5} />
        <pointLight position={[6, 6, 6]} intensity={60} color="#22D3EE" />
        <pointLight position={[-6, -4, 4]} intensity={40} color="#6366F1" />
        <Helix pairs={isMobile ? 20 : 30} autoRotate={!reduced} lang={lang} showLabels={showLabels} />
        <Particles count={isMobile ? 120 : 380} />
        {interactive && (
          <OrbitControls enablePan={false} enableZoom={zoom} minDistance={6} maxDistance={18} rotateSpeed={0.6} />
        )}
      </Canvas>
    </div>
  )
}
