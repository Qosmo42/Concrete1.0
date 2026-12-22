import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js'

export interface ExportResult {
  blob: Blob
  filename: string
  bytes: number
}

export interface GlbExportOptions {
  sourceName: string
  onlyVisible?: boolean
  animations?: THREE.AnimationClip[]
}

export interface ObjExportOptions {
  sourceName: string
  onlyVisible?: boolean
}

export const TURNTABLE_FRAME_OPTIONS = [4, 8, 12, 16, 24] as const
export const TURNTABLE_RES_OPTIONS = [512, 768, 1024] as const

/** Builds a clean, safe download filename with the desired extension. */
export function sanitizeExportName(sourceName: string, suffix: string, ext: string): string {
  const stem = sourceName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'model'
  const cleanExt = ext.replace(/^\./, '').toLowerCase()
  return `${stem}${suffix ? `-${suffix}` : ''}.${cleanExt}`
}

/** Counts meshes that will be included in an export. */
export function countExportableMeshes(root: THREE.Object3D, onlyVisible: boolean): number {
  let count = 0
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    if (onlyVisible) {
      let cur: THREE.Object3D | null = obj
      while (cur) {
        if (!cur.visible) return
        cur = cur.parent
      }
    }
    count++
  })
  return count
}

/** Generates evenly spaced azimuth angles (radians) for a 360° turntable capture. */
export function turntableAngles(frames: number, startAngle = 0): number[] {
  const count = Math.max(1, Math.min(72, Math.round(frames)))
  const step = (Math.PI * 2) / count
  return Array.from({ length: count }, (_, i) => startAngle + i * step)
}

/** Computes a camera position orbiting around a target at a fixed horizontal radius and height. */
export function computeTurntablePosition(
  angle: number,
  radius: number,
  cameraY: number,
  target: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  const r = Math.max(0.1, radius)
  return {
    x: target.x + Math.sin(angle) * r,
    y: cameraY,
    z: target.z + Math.cos(angle) * r,
  }
}

/**
 * Exports a Three.js scene/group as binary GLB using Three's GLTFExporter.
 * Preserves live material edits, textures, visible outfits, and optional animations.
 */
export async function exportSceneToGlb(
  root: THREE.Object3D,
  options: GlbExportOptions,
): Promise<ExportResult> {
  const onlyVisible = options.onlyVisible ?? true
  if (countExportableMeshes(root, onlyVisible) === 0) {
    throw new Error('Nothing visible to export. Show at least one mesh or outfit first.')
  }

  root.updateMatrixWorld(true)
  const exporter = new GLTFExporter()

  const output = await new Promise<ArrayBuffer | Record<string, unknown>>((resolve, reject) => {
    exporter.parse(
      root,
      (res) => resolve(res),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      {
        binary: true,
        onlyVisible,
        animations: options.animations ?? [],
      },
    )
  })

  if (!(output instanceof ArrayBuffer)) {
    throw new Error('GLB export returned unexpected JSON data instead of binary GLB.')
  }

  const blob = new Blob([output], { type: 'model/gltf-binary' })
  return {
    blob,
    filename: sanitizeExportName(options.sourceName, 'edited', 'glb'),
    bytes: blob.size,
  }
}

/**
 * Exports visible geometry as ASCII Wavefront OBJ (ideal for Mixamo auto-rigging upload).
 * Hidden meshes are temporarily excluded when `onlyVisible` is true.
 */
export function exportSceneToObj(
  root: THREE.Object3D,
  options: ObjExportOptions,
): ExportResult {
  const onlyVisible = options.onlyVisible ?? true
  if (countExportableMeshes(root, onlyVisible) === 0) {
    throw new Error('Nothing visible to export. Show at least one mesh or outfit first.')
  }

  root.updateMatrixWorld(true)

  // OBJExporter does not expose an `onlyVisible` option, so clone-skip via a temporary parent group check
  // by temporarily moving invisible subtrees aside and restoring them cleanly in finally.
  const hiddenRestores: { parent: THREE.Object3D; child: THREE.Object3D; index: number }[] = []
  if (onlyVisible) {
    const collectHidden = (obj: THREE.Object3D) => {
      for (const child of [...obj.children]) {
        if (!child.visible) {
          hiddenRestores.push({ parent: obj, child, index: obj.children.indexOf(child) })
          obj.remove(child)
        } else {
          collectHidden(child)
        }
      }
    }
    collectHidden(root)
  }

  let text = ''
  try {
    const exporter = new OBJExporter()
    text = exporter.parse(root)
  } finally {
    // Restore original children in reverse order to preserve indices cleanly.
    for (let i = hiddenRestores.length - 1; i >= 0; i--) {
      const { parent, child, index } = hiddenRestores[i]
      parent.children.splice(index, 0, child)
      child.parent = parent
    }
  }

  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  return {
    blob,
    filename: sanitizeExportName(options.sourceName, 'mixamo', 'obj'),
    bytes: blob.size,
  }
}
