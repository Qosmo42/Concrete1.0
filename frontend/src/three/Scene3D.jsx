// Lazy wrapper: three.js (~600 kB) is only downloaded when a 3D scene is on screen,
// and devices without WebGL get a static SVG illustration instead.
import { Component, lazy, Suspense, useState } from 'react'

const DnaHelix = lazy(() => import('./DnaHelix'))

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
  } catch {
    return false
  }
}

class Boundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export function DnaFallback() {
  const rungs = Array.from({ length: 14 }, (_, i) => i)
  return (
    <svg viewBox="0 0 200 400" className="dna-fallback" role="img" aria-label="Illustration de la double hélice d'ADN">
      <defs>
        <linearGradient id="g1" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#22D3EE" />
          <stop offset="1" stopColor="#6366F1" />
        </linearGradient>
      </defs>
      {rungs.map((i) => {
        const y = 20 + i * 26
        const x = 100 + 60 * Math.sin(i * 0.65)
        return <line key={i} x1={x} x2={200 - x} y1={y} y2={y} stroke={i % 2 ? '#34D399' : '#F59E0B'} strokeWidth="5" strokeLinecap="round" opacity="0.8" />
      })}
      <path d={rungs.map((i) => `${i ? 'L' : 'M'}${100 + 60 * Math.sin(i * 0.65)},${20 + i * 26}`).join(' ')} stroke="url(#g1)" strokeWidth="7" fill="none" />
      <path d={rungs.map((i) => `${i ? 'L' : 'M'}${100 - 60 * Math.sin(i * 0.65)},${20 + i * 26}`).join(' ')} stroke="url(#g1)" strokeWidth="7" fill="none" />
    </svg>
  )
}

export function DnaScene(props) {
  const [webgl] = useState(hasWebGL)
  if (!webgl) return <DnaFallback />
  return (
    <Boundary fallback={<DnaFallback />}>
      <Suspense fallback={<div className="scene-loading"><span className="spinner" /></div>}>
        <DnaHelix {...props} />
      </Suspense>
    </Boundary>
  )
}

const LAB_SCENES = {
  cell: lazy(() => import('./lab/CellModel')),
  mito: lazy(() => import('./lab/MitoModel')),
  sarcomere: lazy(() => import('./lab/SarcomereModel')),
  synthesis: lazy(() => import('./lab/SynthesisModel')),
  meiosis: lazy(() => import('./lab/MeiosisModel')),
  immunity: lazy(() => import('./lab/ImmunityModel')),
  subduction: lazy(() => import('./lab/SubductionModel')),
}

function NoWebGL() {
  return (
    <div className="empty" style={{ height: '100%' }}>
      <span className="empty-icon">🧪</span>
      <p>Votre navigateur ne permet pas l’affichage 3D (WebGL). Les explications à droite restent disponibles.</p>
    </div>
  )
}

/** Any lab model by id. Each model is its own chunk, loaded only when opened. */
export function LabScene({ model, ...props }) {
  const [webgl] = useState(hasWebGL)
  if (model === 'dna') return <DnaScene zoom {...props} />
  const Scene = LAB_SCENES[model]
  if (!webgl || !Scene) return <NoWebGL />
  return (
    <Boundary key={model} fallback={<NoWebGL />}>
      <Suspense fallback={<div className="scene-loading"><span className="spinner" /></div>}>
        <Scene {...props} />
      </Suspense>
    </Boundary>
  )
}
