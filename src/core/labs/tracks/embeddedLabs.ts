/**
 * CircuitLoft — Embedded Systems & IoT Sub-Track Module (`subTrack: 'embedded'`)
 *
 * Strictly isolates all Arduino Uno & ESP32 firmware/IoT labs in Sub-Track #5
 * so zero MCU/IoT tasks ever contaminate Analog, Telecom, Power, or Digital workspaces.
 */

import type { LabDefinition } from '../types';

export const EMBEDDED_EXTRA_LABS: readonly LabDefinition[] = [];

export function buildEmbeddedTrackLabs(coreLabs: readonly LabDefinition[]): readonly LabDefinition[] {
  return [...coreLabs.filter((l) => l.subTrack === 'embedded'), ...EMBEDDED_EXTRA_LABS];
}
