/**
 * CircuitLoft — Live 3D GLB Turntable Preview Host
 *
 * Mounts @engine3d's PreviewRenderer inside the Pick Devices modal when the
 * user switches the bottom preview box to [3D Model]. Automatically frames
 * Blender GLBs and paints live IEC 60062 resistor bands per catalog preset.
 */

import React, { useEffect, useRef, useState } from 'react';
import { getCatalogDevice } from '../core/catalog';
import type { StudioTheme } from '../core/types';
import { PreviewRenderer } from '../engine3d/PreviewRenderer';

export interface Model3DPreviewCanvasProps {
  catalogId: string;
  partNumber: string;
  theme: StudioTheme;
  /** Optional direct GLB path fallback for PCB-only connectors not present in DEVICE_CATALOG (e.g. KF301-2P) */
  glbPath?: string;
}

export const Model3DPreviewCanvas: React.FC<Model3DPreviewCanvasProps> = ({
  catalogId,
  partNumber,
  theme,
  glbPath,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<PreviewRenderer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new PreviewRenderer();
    rendererRef.current = renderer;
    try {
      renderer.mount(host, theme);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'WebGL preview unavailable');
      setLoading(false);
    }

    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
    // Mount once per modal 3D toggle; theme updates handled separately below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    rendererRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    const device = getCatalogDevice(catalogId);
    const loadPromise = device
      ? renderer.setDevice(catalogId)
      : glbPath
        ? renderer.setModel(glbPath, { catalogId, partNumber })
        : Promise.resolve();

    loadPromise
      .then(() => {
        if (!cancelled) setLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load GLB');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [catalogId, glbPath, partNumber]);

  return (
    <div className="vc-preview-3d-host" dir="ltr" data-testid="preview-3d-canvas">
      <div ref={hostRef} style={{ width: '100%', height: '100%' }} />
      {loading && (
        <div
          className="eng-ltr"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '11px',
            color: 'var(--text-muted)',
            pointerEvents: 'none',
          }}
        >
          Loading {partNumber} GLB...
        </div>
      )}
      {error && (
        <div
          className="eng-ltr"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '11px',
            color: 'var(--danger)',
            padding: '12px',
            textAlign: 'center',
          }}
        >
          {error}
        </div>
      )}
    </div>
  );
};
