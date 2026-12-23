// Shared building blocks for the 3D lab models: canvas, lights, selectable parts.
import { Html, OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { createContext, useContext, useState } from 'react'

const SelectCtx = createContext({ selected: null, onSelect: () => {} })

export function LabCanvas({ children, camera = [0, 0, 12], selected, onSelect, autoRotate = false, minDistance = 4, maxDistance = 30 }) {
  return (
    <Canvas camera={{ position: camera, fov: 45 }} dpr={[1, 2]} onPointerMissed={() => onSelect?.(null)} gl={{ antialias: true }}>
      <color attach="background" args={['#070b14']} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[6, 8, 6]} intensity={1.2} />
      <pointLight position={[-8, -4, -6]} intensity={0.6} color="#818cf8" />
      <SelectCtx.Provider value={{ selected, onSelect }}>{children}</SelectCtx.Provider>
      <OrbitControls enablePan screenSpacePanning minDistance={minDistance} maxDistance={maxDistance} autoRotate={autoRotate} autoRotateSpeed={0.4} rotateSpeed={0.6} />
    </Canvas>
  )
}

/** A clickable group. All meshes inside glow when the part is hovered or selected. */
export function Part({ id, children, ...props }) {
  const { selected, onSelect } = useContext(SelectCtx)
  const [hover, setHover] = useState(false)
  const active = selected === id || hover
  return (
    <group
      {...props}
      onClick={(e) => { e.stopPropagation(); onSelect?.(id) }}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer' }}
      onPointerOut={() => { setHover(false); document.body.style.cursor = '' }}
    >
      <PartGlow.Provider value={active}>{children}</PartGlow.Provider>
    </group>
  )
}

const PartGlow = createContext(false)

/** Standard material that brightens when its Part is active. */
export function Mat({ color, opacity = 1, emissive, ...rest }) {
  const active = useContext(PartGlow)
  return (
    <meshStandardMaterial
      color={color}
      emissive={emissive || color}
      emissiveIntensity={active ? 0.55 : 0.08}
      roughness={0.45}
      metalness={0.05}
      transparent={opacity < 1}
      opacity={opacity}
      depthWrite={opacity >= 1}
      {...rest}
    />
  )
}

/** Small floating label, only for the key structures (kept selective on purpose). */
export function Label({ position, children }) {
  return (
    <Html position={position} center distanceFactor={14} style={{ pointerEvents: 'none' }}>
      <div className="lab-label">{children}</div>
    </Html>
  )
}

export const lerp = (a, b, t) => a + (b - a) * t
