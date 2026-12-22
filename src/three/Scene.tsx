import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Html, Lightformer, OrbitControls, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { accentColors, frameColors, model, parts, shots, story, wheels, type Shot } from '@/catalog/bike'
import { useBike } from '@/store/bike'
import { bikeById } from '@/catalog/fleet'
import { ProcBike } from './ProcBike'
import { useModel } from './useModel'

const SCALE = 0.5
const shotFor = (stage: string): Shot => story.find((s) => s.id === stage)?.shot ?? shots[stage] ?? shots.hero

/** Cara impresa de la caja: fondo negro, marca y datos de la edición. */
function boxTexture() {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 1024
  const g = c.getContext('2d')!
  g.fillStyle = '#111214'
  g.fillRect(0, 0, c.width, c.height)
  g.strokeStyle = 'rgba(255,255,255,0.12)'
  g.lineWidth = 6
  g.strokeRect(60, 60, c.width - 120, c.height - 120)
  g.fillStyle = '#ffffff'
  g.font = '900 220px Archivo, system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#E6007E'
  g.fillText('CHUKITO', c.width / 2 + 8, 430 + 6)
  g.fillStyle = '#00A0E3'
  g.globalCompositeOperation = 'lighter'
  g.fillText('CHUKITO', c.width / 2 - 6, 430 - 4)
  g.globalCompositeOperation = 'source-over'
  g.fillStyle = '#ffffff'
  g.fillText('CHUKITO', c.width / 2, 430)
  g.font = '700 70px Archivo, system-ui, sans-serif'
  g.fillText('CYCLES     AERO 08', c.width / 2, 620)
  g.font = '600 44px Archivo, system-ui, sans-serif'
  g.fillStyle = 'rgba(255,255,255,0.55)'
  g.fillText('EDICIÓN LIMITADA DE 100 UNIDADES', c.width / 2, 720)
  g.fillStyle = '#FFE500'
  g.fillRect(c.width / 2 - 120, 800, 240, 14)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Lienzo fijo detrás de toda la página. Renderiza solo cuando algo cambia. */
export function Scene({ photo }: { photo?: string }) {
  const theme = useBike((s) => s.theme)
  const bg = theme === 'oscuro' ? '#0b0c0f' : '#e3e5e9'
  return (
    <Canvas
      frameloop="demand"
      shadows
      dpr={[1, 2]}
      gl={{ antialias: true, toneMapping: THREE.AgXToneMapping, preserveDrawingBuffer: !!photo }}
      camera={{ position: shots.caja.cam, fov: 32, near: 0.05, far: 40 }}
      aria-hidden="true"
      className="!fixed inset-0"
    >
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, 6, 14]} />
      <Lights dark={theme === 'oscuro'} />
      <Suspense fallback={null}>
        <Bike />
      </Suspense>
      <ContactShadows position={[0, 0, 0]} opacity={theme === 'oscuro' ? 0.8 : 0.5} scale={6} blur={2.4} far={1.6} resolution={512} frames={Infinity} />
      <Rig photo={photo} />
    </Canvas>
  )
}

function Lights({ dark }: { dark: boolean }) {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => void invalidate(), [dark, invalidate])
  return (
    <>
      <ambientLight intensity={dark ? 0.12 : 0.4} />
      <directionalLight position={[2.5, 4, 3]} intensity={dark ? 1.2 : 2} castShadow shadow-mapSize={[1024, 1024]} />
      <spotLight position={[-3, 3, -1]} intensity={dark ? 14 : 6} angle={0.6} penumbra={1} color={dark ? '#00A0E3' : '#ffffff'} />
      <Environment key={String(dark)} resolution={256} frames={1}>
        <Lightformer form="rect" intensity={dark ? 1.2 : 2.6} position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[8, 3, 1]} />
        <Lightformer form="rect" intensity={dark ? 2.5 : 1.6} position={[-4, 1.5, 1]} rotation-y={Math.PI / 2} scale={[6, 1, 1]} color={dark ? '#E6007E' : '#ffffff'} />
        <Lightformer form="rect" intensity={dark ? 2.5 : 1.6} position={[4, 1.5, -1]} rotation-y={-Math.PI / 2} scale={[6, 1, 1]} color={dark ? '#00A0E3' : '#ffffff'} />
      </Environment>
    </>
  )
}

function Bike() {
  const { scene } = useModel(model.url)
  const config = useBike((s) => s.config)
  const unboxed = useBike((s) => s.unboxed)
  const theme = useBike((s) => s.theme)
  const bikeId = useBike((s) => s.bikeId)
  const stage = useBike((s) => s.stage)
  const showProc = bikeId !== 'aero-08' && ['gama', 'config', 'preorden', 'ficha'].includes(stage)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => void invalidate(), [showProc, bikeId, invalidate])
  const group = useRef<THREE.Group>(null)
  const spin = useRef({ current: 0, mouse: 0 })
  const box = useRef(0)

  // copia de la escena con materiales propios por pieza (nunca uno nuevo por cada malla)
  const { root, mats, faces } = useMemo(() => {
    const root = scene.clone(true)
    const mk = (p: Partial<THREE.MeshPhysicalMaterialParameters>) => new THREE.MeshPhysicalMaterial(p)
    const mats = {
      frame: mk({ color: '#d7d8d9', metalness: 0.85, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }),
      accent: mk({ color: '#ff8c00', roughness: 0.3, clearcoat: 0.6 }),
      rims: mk({ color: '#1b1c1f', metalness: 0.6, roughness: 0.25, clearcoat: 1 }),
      metal: mk({ color: '#c9ccd1', metalness: 0.95, roughness: 0.12 }),
      dark: mk({ color: '#0a0a0b', metalness: 0.4, roughness: 0.35 }),
      rubber: mk({ color: '#0b0b0b', roughness: 0.95 }),
      box: mk({ color: '#ffffff', map: boxTexture(), roughness: 0.75, side: THREE.DoubleSide, transparent: true }),
    }
    const metal = ['Cassette', 'CrankArm', 'SpokesF', 'SpokesB', 'Chain1', 'Chain2']
    const rubber = ['TireF', 'TireB', 'Seat', 'CockpitHandlebar']
    const faces: { pivot: THREE.Group; sx: number; sz: number }[] = []
    const boxMeshes: THREE.Mesh[] = []
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.castShadow = m.receiveShadow = true
      const n = m.name
      if (parts.box.includes(n)) {
        m.material = mats.box
        m.castShadow = false
        boxMeshes.push(m)
      } else if (parts.frame.includes(n)) m.material = mats.frame
      else if (parts.accent.includes(n)) m.material = mats.accent
      else if (parts.rims.includes(n)) m.material = mats.rims
      else if (metal.includes(n)) m.material = mats.metal
      else if (rubber.includes(n)) m.material = mats.rubber
      else m.material = mats.dark
    })
    // cada cara gira sobre su borde de abajo, como una caja de cartón que se abre
    for (const m of boxMeshes) {
      // las caras no traen coordenadas de textura: se proyectan sobre su plano
      const g = m.geometry.clone()
      g.computeBoundingBox()
      const bbx = g.boundingBox!
      const pos = g.attributes.position
      const wide = bbx.max.x - bbx.min.x > bbx.max.z - bbx.min.z
      const uv = new Float32Array(pos.count * 2)
      for (let i = 0; i < pos.count; i++) {
        const a = wide ? pos.getX(i) : pos.getZ(i)
        const lo = wide ? bbx.min.x : bbx.min.z
        const hi = wide ? bbx.max.x : bbx.max.z
        uv[i * 2] = (a - lo) / (hi - lo || 1)
        uv[i * 2 + 1] = (pos.getY(i) - bbx.min.y) / (bbx.max.y - bbx.min.y || 1)
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      m.geometry = g
      const parent = m.parent!
      const pivot = new THREE.Group()
      pivot.position.set(m.position.x, 0, m.position.z)
      parent.add(pivot)
      pivot.add(m)
      m.position.set(0, m.position.y, 0)
      faces.push({ pivot, sx: Math.sign(Math.round(pivot.position.x * 10)), sz: Math.sign(Math.round(pivot.position.z * 10)) })
    }
    return { root, mats, faces }
  }, [scene])

  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats])

  useEffect(() => {
    const f = frameColors.find((c) => c.id === config.frame)
    const a = accentColors.find((c) => c.id === config.accent)
    const w = wheels.find((c) => c.id === config.wheels)
    mats.frame.color.set(f?.color ?? '#d7d8d9')
    mats.frame.metalness = config.frame === 'plata' ? 0.9 : 0.35
    mats.accent.color.set(a?.color ?? '#ff8c00')
    mats.rims.color.set(w?.color ?? '#1b1c1f')
    mats.rims.metalness = config.wheels === 'aluminio' ? 0.95 : 0.4
    mats.rims.roughness = config.wheels === 'aluminio' ? 0.15 : 0.3
    invalidate()
  }, [config, theme, mats, invalidate])

  useEffect(() => {
    const move = (e: PointerEvent) => {
      spin.current.mouse = ((e.clientX - innerWidth / 2) / innerWidth) * 0.5
      invalidate()
    }
    addEventListener('pointermove', move)
    return () => removeEventListener('pointermove', move)
  }, [invalidate])

  useFrame((_, dt) => {
    const st = useBike.getState()
    const target = shotFor(st.stage).spin + (st.inspect ? 0 : spin.current.mouse)
    const k = 1 - Math.exp(-4 * dt)
    spin.current.current += (target - spin.current.current) * k
    if (group.current) group.current.rotation.y = spin.current.current
    // la caja se abre: las cuatro caras caen hacia afuera
    box.current += ((unboxed ? 1 : 0) - box.current) * (1 - Math.exp(-3 * dt))
    const t = box.current
    for (const f of faces) {
      // cae con un pequeño rebote al final
      const e = t < 0.85 ? t / 0.85 : 1 + Math.sin(((t - 0.85) / 0.15) * Math.PI) * 0.04
      f.pivot.rotation.set(f.sz * e * Math.PI * 0.5, 0, -f.sx * e * Math.PI * 0.5)
      f.pivot.visible = t < 0.99
    }
    mats.box.opacity = 1 - Math.max(0, (t - 0.6) / 0.4)
    if (Math.abs(target - spin.current.current) > 0.0005 || (t > 0.001 && t < 0.98)) invalidate()
  })

  return (
    <group ref={group}>
      <group scale={SCALE} visible={!showProc}>
        <primitive object={root} />
      </group>
      {showProc && <ProcBike bike={bikeById(bikeId)} mats={mats} />}
      <Hotspots />
    </group>
  )
}

function Hotspots() {
  const inspect = useBike((s) => s.inspect)
  const setStage = useBike((s) => s.setStage)
  if (!inspect) return null
  return (
    <>
      {story.map((s) => (
        <Html key={s.id} position={s.shot.look} center zIndexRange={[20, 0]}>
          <button type="button" onClick={() => setStage(s.id)} className="group relative grid h-9 w-9 place-items-center rounded-full" aria-label={`Ver ${s.title}`}>
            <span className="absolute inset-0 animate-ping rounded-full bg-white/50" />
            <span className="glass relative grid h-8 w-8 place-items-center rounded-full"><span className="relative z-[2] h-2.5 w-2.5 rounded-full bg-magenta" /></span>
            <span className="pointer-events-none absolute left-10 whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-xs font-semibold text-paper opacity-0 transition-opacity group-hover:opacity-100">{s.title}</span>
          </button>
        </Html>
      ))}
    </>
  )
}

/** Mueve la cámara con suavidad hacia el encuadre de la etapa activa. */
function Rig({ photo }: { photo?: string }) {
  const { camera, invalidate, size } = useThree()
  const look = useRef(new THREE.Vector3(...shots.caja.look))
  const inspect = useBike((s) => s.inspect)
  const stage = useBike((s) => s.stage)
  useEffect(() => void invalidate(), [stage, inspect, invalidate])
  useEffect(() => {
    // en pantallas anchas la bici se corre al lado contrario del texto
    const cam = camera as THREE.PerspectiveCamera
    const side = story.find((s) => s.id === stage)?.side
    const shift = size.width > 900 && !photo && !inspect ? (side === 'right' ? 0.16 : side === 'left' ? -0.16 : stage === 'hero' || stage === 'caja' ? -0.2 : stage === 'config' ? -0.18 : stage === 'preorden' || stage === 'gama' ? -0.16 : 0) : 0
    // en celulares la bici va en la mitad de arriba y el texto abajo
    const up = size.width < 700 && !inspect ? 0.2 * size.height : 0
    if (shift || up) cam.setViewOffset(size.width, size.height, shift * size.width, up, size.width, size.height)
    else cam.clearViewOffset()
    cam.updateProjectionMatrix()
    invalidate()
  }, [stage, size, camera, inspect, photo, invalidate])
  useFrame((_, dt) => {
    if (useBike.getState().inspect) return
    const s = shotFor(useBike.getState().stage)
    const k = photo ? 1 : 1 - Math.exp(-2.6 * dt)
    const target = new THREE.Vector3(...s.cam)
    // en pantallas angostas la cámara se aleja para que quepa la bici completa
    const narrow = size.width / size.height < 0.8 ? 1.75 : size.width / size.height < 1.2 ? 1.3 : 1
    if (narrow > 1) target.sub(new THREE.Vector3(...s.look)).multiplyScalar(narrow).add(new THREE.Vector3(...s.look))
    camera.position.lerp(target, k)
    look.current.lerp(new THREE.Vector3(...s.look), k)
    camera.lookAt(look.current)
    if (camera.position.distanceTo(target) > 0.002) invalidate()
  })
  return inspect ? <OrbitControls makeDefault target={look.current} enableDamping minDistance={0.8} maxDistance={6} maxPolarAngle={Math.PI / 2 - 0.05} onChange={() => invalidate()} /> : null
}

if (!model.url.endsWith('.json')) useGLTF.preload(model.url)
