import type * as THREE from 'three'
import type { ExportResult } from './export'

export interface TurntableOptions {
  sourceName: string
  frames: number
  resolution: number
  onProgress?: (done: number, total: number) => void
}

export interface ExportHandlers {
  exportGlb: (opts: { onlyVisible: boolean; includeAnimations: boolean }) => Promise<ExportResult>
  exportObj: (opts: { onlyVisible: boolean }) => Promise<ExportResult>
  exportTurntable: (opts: TurntableOptions) => Promise<ExportResult>
  getExportRoot?: () => THREE.Object3D | null
}

let handlers: ExportHandlers | null = null

export function setExportHandlers(next: ExportHandlers | null) {
  handlers = next
}

export function getExportHandlers(): ExportHandlers | null {
  return handlers
}
