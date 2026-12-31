import type {
  Group,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  SkinnedMesh,
  Texture,
  Vector3,
} from 'three'
import type { AttackId, ClipOptions, Hit, KestrelClip, MotionRig, TimedHit } from './motion.mjs'
export * from './motion.mjs'

export type Skin = 'dummy' | 'warden'
export type Position = Vector3 | readonly [number, number, number] | Float32Array
export interface TextureBank {
  maps: Record<string, Texture>
  dispose(): void
}
export interface Rig extends MotionRig {
  skin: Skin
  body: SkinnedMesh
  weapon: SkinnedMesh
  mats: Record<string, MeshStandardMaterial>
  dispose(): void
}
export interface Effects {
  root: Group
  sample(frame: number, enabled?: boolean): void
  dispose(): void
}
export interface ActorOptions {
  skin?: Skin
  textures?: TextureBank
  effects?: boolean
  rate?: number
}
export interface Actor {
  readonly id: AttackId
  readonly model: Group
  readonly rig: Rig
  readonly joints: Record<string, import('three').Bone>
  readonly fx: Effects | null
  readonly time: number
  readonly duration: number
  seek(seconds: number): this
  clip(options?: ClipOptions): KestrelClip
  attach(name: string, object: Object3D): () => void
  dispose(): void
}
export interface Contact {
  joint: string
  position: Vector3
  direction: Vector3
}
export interface Impact extends TimedHit, Contact {
  id: AttackId
  contacts: Contact[]
}
export interface CastOptions {
  yaw?: number
  scale?: number
  loop?: boolean
  speed?: number
  start?: number
}
export interface PlayerOptions extends ActorOptions {
  onHit?(event: Impact & { cycle: number }, player: Player): void
  onFinish?(event: { id: AttackId; cycle: number }, player: Player): void
}
export interface Player {
  readonly group: Group
  readonly actor: Actor | null
  readonly playing: boolean
  readonly time: number
  readonly cycle: number
  speed: number
  warm(ids?: AttackId | Iterable<AttackId>): this
  cast(id: AttackId, position?: Position, options?: CastOptions): this
  seek(seconds: number): this
  update(deltaSeconds: number): this
  pause(): this
  resume(): this
  stop(): this
  dispose(): void
}
export interface StereoSound {
  channels: [Float32Array, Float32Array]
  length: number
  sampleRate: number
  duration: number
}
export const mapNames: readonly string[]
export function loadTextures(resolve: (name: string) => string): Promise<TextureBank>
export function loadKestrelTextures(): Promise<TextureBank>
export function createEffects(rig: Rig, options?: { grain?: Texture; lights?: PointLight[] }): Effects
export function createActor(id: AttackId, options?: ActorOptions): Actor
export function createPlayer(parent: Object3D, options?: PlayerOptions): Player
export function impactAt(actor: Actor, marker: Hit | number): Impact
export function renderSound(
  id: AttackId,
  options?: { skin?: Skin; effects?: boolean; sampleRate?: number },
): StereoSound
