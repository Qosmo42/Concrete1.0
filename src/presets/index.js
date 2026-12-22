import { neonStagePreset } from './neonStage.js';
import { studioTelemetryPreset } from './studioTelemetry.js';
import { warpTunnelPreset } from './warpTunnel.js';
import { vectorballsPreset } from './vectorballs.js';
import { metaballsPreset } from './metaballs.js';
import { plasmaLissajousPreset } from './plasmaLissajous.js';

export const PRESETS = [
  neonStagePreset,
  studioTelemetryPreset,
  warpTunnelPreset,
  vectorballsPreset,
  metaballsPreset,
  plasmaLissajousPreset,
];

export function getPresetById(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0];
}
