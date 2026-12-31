import type { AnimationClip, Bone, Group, Quaternion, Skeleton, Vector3 } from 'three'

export type AttackId = 'greatsword' | 'spear' | 'daggers' | 'hammer' | 'bow'
export type BodyJoint =
  | 'root'
  | 'pelvis'
  | 'spine_1'
  | 'spine_2'
  | 'chest'
  | 'neck'
  | 'head'
  | `${'clavicle' | 'upperarm' | 'lowerarm' | 'hand' | 'thigh' | 'calf' | 'foot' | 'ball'}_${'l' | 'r'}`
export type Hit = { frame: number; kind: string }
export type TimedHit = Hit & { time: number }
export interface Attack {
  id: AttackId
  name: string
  weapon: string
  duration: number
  beats: number[]
  hero: number
  hits: TimedHit[]
}
export interface Motion extends Omit<Attack, 'hits'> {
  hits: Hit[]
  steps: [number, number][]
  body: number[][]
  left: number[][]
  right: number[][]
  grip?: number[][]
  lead?: number[][]
  rear?: number[][]
  string?: number[][]
  [key: string]: unknown
}
export interface ClipOptions {
  bones?: Iterable<string>
  rename?: Readonly<Record<string, string>>
}
export interface MotionRig {
  model: Group
  list: Bone[]
  joints: Record<string, Bone>
  skeleton: Skeleton
  bind: Record<string, { p: Vector3; q: Quaternion }>
  order: Array<[string, string | null]>
  type: AttackId
  move: Motion
  rate: number
  tracks: Float32Array[]
  apply(frame: number): void
}
export type KestrelClip = AnimationClip & { userData: { id: AttackId; hits: TimedHit[] } }
export const bodyJoints: readonly BodyJoint[]
export const catalog: readonly Attack[]
export function motion(id: AttackId): Motion
export function createClip(id: AttackId, options?: ClipOptions & { rate?: number }): KestrelClip
export function animationClip(rig: MotionRig, options?: ClipOptions): KestrelClip
