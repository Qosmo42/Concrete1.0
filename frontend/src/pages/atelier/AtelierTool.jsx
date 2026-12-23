// /app/atelier-scientifique/:tool — each tool is its own lazily loaded chunk.
import { lazy, Suspense } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Loading } from '../../components/States'
import '../pages.css'

const TOOLS = {
  dessin: lazy(() => import('./Drawing')),
  graphes: lazy(() => import('./GraphPlotter')),
  comparaison: lazy(() => import('./Compare')),
  digitaliseur: lazy(() => import('./Digitizer')),
  annotation: lazy(() => import('./Annotate')),
  tableaux: lazy(() => import('./TableBuilder')),
  carnet: lazy(() => import('./LabNotebook')),
  unites: lazy(() => import('./Units')),
  genetique: lazy(() => import('./GeneticsCalc')),
  coupe: lazy(() => import('./CrossSection')),
  roches: lazy(() => import('./Rocks')),
  tectonique: lazy(() => import('./Tectonics')),
  temps: lazy(() => import('./Timescale')),
  images: lazy(() => import('./ImageCreator')),
  molecules: lazy(() => import('./Molecules')),
  seismes: lazy(() => import('./Quakes')),
}

export default function AtelierTool() {
  const { tool } = useParams()
  const Comp = TOOLS[tool]
  if (!Comp) return <Navigate to="/app/atelier-scientifique" replace />
  return <Suspense fallback={<Loading />}><Comp key={tool} /></Suspense>
}
