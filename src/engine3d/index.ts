/**
 * CircuitLoft — Direct Three.js 3D Engine Public Barrel
 *
 * Clean entry point for React UI to mount & control StudioEngine and PreviewRenderer.
 */

export {
  StudioEngine,
  type StudioEngineCallbacks,
  type QualityMode,
  type EnginePerfStats,
} from './StudioEngine';
export { PreviewRenderer, type PreviewModelOptions } from './PreviewRenderer';
// LearningEngine3D & ComponentAnatomy3D are intentionally excluded from this barrel
// (imported directly inside the lazy learning-studio chunk) so workbench boot never preloads learning-studio.
export { AudioFoley } from './AudioFoley';
export { AssetLoader } from './AssetLoader';
export { BurnoutEffects, FlirMaterialManager } from './BurnoutEffects';
export { CollisionVisualizer3D, type CollisionBox3Like } from './CollisionVisualizer3D';
export { SceneObjectController } from './SceneObjectController';
export {
  BenchInstrumentsController,
  isPhase2BenchInstrument,
  resolveInstrumentNonOverlap,
  type BenchInstrumentCatalogId,
  type BenchLeadAnchors,
} from './BenchInstrumentsController';
export {
  applyResistorColorBandsToObject,
  getResistorColorBandTexture,
  type ThermalMaterialHook,
  type ComponentInteractiveHit,
} from './ComponentRig';
export {
  createBlackBoxIcMesh,
  updateBlackBoxStatusLedMaterial,
  resolveBlackBoxLedState,
  type BlackBoxMeshOptions,
  type BlackBoxStatusLedState,
} from './componentRig/blackboxMesh';
export type { RigolHoverOverlay } from './RigolController';
export type { HolePickResult, ExtraHoleHighlight } from './BreadboardManager';
export {
  routeFlatBreadboardWire,
  resolveCableAndWireCollisions,
  measureSceneWireClearances,
  type Aabb3,
  type Point3,
  type SceneClearanceReport,
} from './wireCollisionSolver';
