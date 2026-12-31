/**
 * CircuitLoft — Cross-Studio Black-Box Handoff & Quick Studio Switcher Bridge
 *
 * Shared contract across CircuitLoft sibling studios (Electronics <-> Telecom / Power / Digital):
 *  - localStorage key: `voltcraft_cross_studio_handoff_v1`
 *  - BroadcastChannel: `voltcraft-studio-bridge` (live same-origin tab sync)
 *  - Single-origin default studio routes overridable via Vite env vars:
 *      VITE_PORTAL_URL          (default '/')
 *      VITE_TELECOM_STUDIO_URL  (default '/studio/telecom')
 *      VITE_POWER_STUDIO_URL    (default '/studio/power')
 *      VITE_DIGITAL_STUDIO_URL  (default '/studio/digital')
 */

import { getSafeStorage } from '../projectFile';
import type { ElectronicsSubTrackId, TargetStudioId } from '../subtracks';
import type { BlackBoxDefinition } from './types';

export const CROSS_STUDIO_HANDOFF_STORAGE_KEY = 'voltcraft_cross_studio_handoff_v1';
export const CROSS_STUDIO_BROADCAST_CHANNEL = 'voltcraft-studio-bridge';

export interface CrossStudioUrls {
  portal: string;
  telecom: string;
  power: string;
  digital: string;
}

export interface CrossStudioHandoffPayload {
  version: 1;
  definition: BlackBoxDefinition;
  sourceSubTrack: ElectronicsSubTrackId;
  targetStudio: TargetStudioId;
  createdAt: string;
  returnUrl: string;
}

export interface CrossStudioBroadcastMessage {
  type: 'blackbox-handoff';
  payload: CrossStudioHandoffPayload;
}

function readEnvUrl(key: string, fallback: string): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const raw = env?.[key];
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return raw.trim();
    }
  } catch {
    // Ignore non-Vite test environments
  }
  return fallback;
}

export function getCrossStudioUrls(): CrossStudioUrls {
  return {
    portal: readEnvUrl('VITE_PORTAL_URL', '/'),
    telecom: readEnvUrl('VITE_TELECOM_STUDIO_URL', '/studio/telecom'),
    power: readEnvUrl('VITE_POWER_STUDIO_URL', '/studio/power'),
    digital: readEnvUrl('VITE_DIGITAL_STUDIO_URL', '/studio/digital'),
  };
}

function appendQueryParams(baseUrl: string, params: Record<string, string>): string {
  const [pathPart, existingQuery = ''] = baseUrl.split('?');
  const search = new URLSearchParams(existingQuery);
  for (const [k, v] of Object.entries(params)) {
    search.set(k, v);
  }
  const qs = search.toString();
  return qs ? `${pathPart}?${qs}` : pathPart;
}

export function buildCrossStudioHandoffUrl(
  targetStudio: TargetStudioId,
  blackBoxId: string,
  sourceSubTrack: ElectronicsSubTrackId,
  overrideBaseUrl?: string
): string {
  const base = overrideBaseUrl ?? getCrossStudioUrls()[targetStudio];
  return appendQueryParams(base, {
    importBbx: blackBoxId,
    from: 'electronics',
    subtrack: sourceSubTrack,
  });
}

export function buildStudioSwitchUrl(
  targetStudio: TargetStudioId,
  sourceSubTrack: ElectronicsSubTrackId,
  overrideBaseUrl?: string
): string {
  const base = overrideBaseUrl ?? getCrossStudioUrls()[targetStudio];
  return appendQueryParams(base, {
    from: 'electronics',
    subtrack: sourceSubTrack,
  });
}

export function buildCurrentElectronicsReturnUrl(
  sourceSubTrack: ElectronicsSubTrackId,
  returnStudio?: TargetStudioId
): string {
  if (typeof window !== 'undefined' && window.location) {
    const base = `${window.location.origin}${window.location.pathname}`;
    const params: Record<string, string> = { track: sourceSubTrack };
    if (returnStudio) params.returnStudio = returnStudio;
    return appendQueryParams(base, params);
  }
  const params: Record<string, string> = { track: sourceSubTrack };
  if (returnStudio) params.returnStudio = returnStudio;
  return appendQueryParams('/', params);
}

/**
 * Persist a packaged Black-Box definition to `voltcraft_cross_studio_handoff_v1`,
 * broadcast over `BroadcastChannel('voltcraft-studio-bridge')`, and return the
 * exact redirect URL for the destination studio.
 */
export function publishCrossStudioBlackBoxHandoff(options: {
  definition: BlackBoxDefinition;
  sourceSubTrack: ElectronicsSubTrackId;
  targetStudio: TargetStudioId;
  returnUrl?: string;
  overrideBaseUrl?: string;
}): { payload: CrossStudioHandoffPayload; targetUrl: string; persisted: boolean } {
  const payload: CrossStudioHandoffPayload = {
    version: 1,
    definition: options.definition,
    sourceSubTrack: options.sourceSubTrack,
    targetStudio: options.targetStudio,
    createdAt: new Date().toISOString(),
    returnUrl:
      options.returnUrl ??
      buildCurrentElectronicsReturnUrl(options.sourceSubTrack, options.targetStudio),
  };

  let persisted = false;
  try {
    const storage = getSafeStorage();
    if (storage) {
      storage.setItem(CROSS_STUDIO_HANDOFF_STORAGE_KEY, JSON.stringify(payload));
      persisted = true;
    }
  } catch {
    persisted = false;
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CROSS_STUDIO_BROADCAST_CHANNEL);
      const msg: CrossStudioBroadcastMessage = {
        type: 'blackbox-handoff',
        payload,
      };
      ch.postMessage(msg);
      ch.close();
    }
  } catch {
    // BroadcastChannel unavailable or blocked in sandboxed iframe
  }

  const targetUrl = buildCrossStudioHandoffUrl(
    options.targetStudio,
    options.definition.id,
    options.sourceSubTrack,
    options.overrideBaseUrl
  );

  return { payload, targetUrl, persisted };
}

export function readCrossStudioBlackBoxHandoff(): CrossStudioHandoffPayload | null {
  try {
    const storage = getSafeStorage();
    if (!storage) return null;
    const raw = storage.getItem(CROSS_STUDIO_HANDOFF_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CrossStudioHandoffPayload>;
    if (
      parsed &&
      parsed.version === 1 &&
      parsed.definition &&
      typeof parsed.definition.id === 'string' &&
      typeof parsed.targetStudio === 'string' &&
      typeof parsed.sourceSubTrack === 'string'
    ) {
      return parsed as CrossStudioHandoffPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearCrossStudioBlackBoxHandoff(): void {
  try {
    const storage = getSafeStorage();
    storage?.removeItem(CROSS_STUDIO_HANDOFF_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
