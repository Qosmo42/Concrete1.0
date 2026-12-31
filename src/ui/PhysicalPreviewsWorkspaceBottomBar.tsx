/**
 * CircuitLoft — Phase 38 Shared CST Studio Suite Bottom Document Tabs & Status Bar
 *
 * Chunked into `ui-symbols` (via `PhysicalPreviews*` manualChunks match) so
 * 3D Workbench (`index`), 2D Schematic (`schematic-studio`), and PCB Studio (`pcb-studio`)
 * share one zero-preload bottom shell with 0/7 eager lazy preloads.
 * Public entrypoint: `src/ui/WorkspaceBottomBar.tsx`.
 */

import React from 'react';
import {
  Box,
  CircuitBoard,
  GitBranch,
  Home,
  LayoutGrid,
  ZoomIn,
} from 'lucide-react';
import type { EnginePerfStats } from '../engine3d/StudioEngine';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';

export interface WorkspaceBottomBarProps {
  activeMode: 'workbench' | 'schematic' | 'pcb';
  statusText: string;
  statusKind?: 'ready' | 'live' | 'warn' | 'error';
  specsText?: React.ReactNode;
  /** Optional right-side compact tag (used in 2D Schematic & PCB Studio) */
  modeTag?: string;
  /** 3D Workbench only: live WebGL perf telemetry & quick settings jump */
  perfStats?: EnginePerfStats | null;
  onOpenSettings?: () => void;
  showCameraQuickBtns?: boolean;
}

export const WorkspaceBottomBar: React.FC<WorkspaceBottomBarProps> = React.memo(({
  activeMode,
  statusText,
  statusKind = 'ready',
  specsText,
  modeTag,
  perfStats,
  onOpenSettings,
  showCameraQuickBtns = false,
}) => {
  const lang = useStudioStore((s) => s.lang);
  const activeSubTrack = useStudioStore((s) => s.activeSubTrack);
  const selection = useStudioStore((s) => s.selection);
  const focusedInstrumentId = useStudioStore((s) => s.focusedInstrumentId);
  const emphasizePcb = activeSubTrack === 'digital';

  const exitSchematicMode = useStudioStore((s) => s.exitSchematicMode);
  const enterSchematicMode = useStudioStore((s) => s.enterSchematicMode);
  const enterPcbMode = useStudioStore((s) => s.enterPcbMode);
  const exitPcbMode = useStudioStore((s) => s.exitPcbMode);
  const issueCameraCommand = useStudioStore((s) => s.issueCameraCommand);
  const setFocusedInstrument = useStudioStore((s) => s.setFocusedInstrument);

  const t = getTranslations(lang);

  const switchToWorkbench = () => {
    if (activeMode === 'schematic') exitSchematicMode();
    else if (activeMode === 'pcb') exitPcbMode();
  };

  const switchToSchematic = () => {
    if (activeMode !== 'schematic') enterSchematicMode();
  };

  const switchToPcb = () => {
    if (activeMode !== 'pcb') enterPcbMode();
  };

  const handleMacroCamera = () => {
    if (selection?.kind === 'component' || selection?.kind === 'module') {
      issueCameraCommand('macro', selection.id);
    } else {
      issueCameraCommand('macro');
    }
  };

  const fpsRounded = perfStats ? Math.round(perfStats.fps) : null;
  const isIdle = Boolean(perfStats?.isIdle);
  const fpsTierClass =
    fpsRounded === null
      ? ''
      : isIdle
        ? 'fps-idle'
        : fpsRounded >= 48
          ? 'fps-good'
          : fpsRounded >= 28
            ? 'fps-warn'
            : 'fps-low';

  const fpsTooltip = perfStats
    ? [
        `GPU: ${perfStats.gpuRenderer || 'WebGL2'}`,
        `Draws: ${perfStats.drawCalls} • Tris: ${perfStats.triangles.toLocaleString()} • DPR: ${perfStats.pixelRatio.toFixed(2)}`,
        `Quality: ${perfStats.qualityMode.toUpperCase()} (${perfStats.effectiveTier})`,
      ].join('\n')
    : undefined;

  return (
    <footer
      className="vc-cst-bottombar"
      role="contentinfo"
      aria-label="Workspace Document Tabs and Status Bar"
      data-testid="workspace-bottom-bar"
    >
      {/* START: CST Document Mode Tabs (3D Workbench | 2D Schematic | PCB Studio) */}
      <div className="vc-cst-doc-tabs" role="tablist" aria-label="Workspace View Mode">
        <button
          type="button"
          role="tab"
          aria-selected={activeMode === 'workbench'}
          className={`vc-cst-doc-tab ${activeMode === 'workbench' ? 'active' : ''}`}
          onClick={switchToWorkbench}
          title={t.modeWorkbench}
          data-testid="mode-switch-workbench"
        >
          <Box size={13} />
          <span className="vc-cst-doc-tab-full">{t.modeWorkbench}</span>
          <span className="vc-cst-doc-tab-short eng-ltr">3D</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeMode === 'schematic'}
          className={`vc-cst-doc-tab ${activeMode === 'schematic' ? 'active' : ''}`}
          onClick={switchToSchematic}
          title={t.modeSchematic}
          data-testid="mode-switch-schematic"
        >
          <GitBranch size={13} />
          <span className="vc-cst-doc-tab-full">{t.modeSchematic}</span>
          <span className="vc-cst-doc-tab-short eng-ltr">2D</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeMode === 'pcb'}
          className={`vc-cst-doc-tab ${activeMode === 'pcb' ? 'active' : ''} ${
            emphasizePcb ? 'pcb-core-emphasized' : ''
          }`}
          onClick={switchToPcb}
          title={t.modePcb}
          data-testid="mode-switch-pcb"
        >
          <CircuitBoard size={13} />
          <span className="vc-cst-doc-tab-full">{t.modePcb}</span>
          <span className="vc-cst-doc-tab-short eng-ltr">PCB</span>
          {emphasizePcb && (
            <span className="vc-pcb-core-pill" data-testid="bottom-pcb-core-badge">
              {lang === 'fa' ? 'محوری' : 'Core'}
            </span>
          )}
        </button>
      </div>

      {/* CENTER: Live Engineering Status & Compact Specs */}
      <div className="vc-cst-status-center" data-testid="workspace-status-readout">
        <span className={`vc-cst-status-dot kind-${statusKind}`} aria-hidden="true" />
        <span className="vc-cst-status-text">{statusText}</span>
        {specsText && (
          <>
            <span className="vc-cst-status-sep" aria-hidden="true">
              |
            </span>
            <span className={`vc-cst-status-specs ${typeof specsText === 'string' && lang === 'en' ? 'eng-ltr' : ''}`}>
              {specsText}
            </span>
          </>
        )}
      </div>

      {/* END: Quick Camera Mini-Icons + Live FPS Pill (or Workspace Mode Tag) */}
      <div className="vc-cst-status-end">
        {showCameraQuickBtns && (
          <div className="vc-cst-cam-quick" role="group" aria-label="Quick Camera">
            <button
              type="button"
              className="vc-cst-mini-btn"
              onClick={() => {
                if (focusedInstrumentId) setFocusedInstrument(null);
                else issueCameraCommand('home');
              }}
              title={t.camHome}
              aria-label={t.camHome}
              data-testid="bottom-cam-home"
            >
              <Home size={12} />
            </button>
            <button
              type="button"
              className="vc-cst-mini-btn"
              onClick={() => issueCameraCommand('top')}
              title={t.camTop}
              aria-label={t.camTop}
              data-testid="bottom-cam-top"
            >
              <LayoutGrid size={12} />
            </button>
            <button
              type="button"
              className="vc-cst-mini-btn"
              onClick={handleMacroCamera}
              title={t.camMacro}
              aria-label={t.camMacro}
              data-testid="bottom-cam-macro"
            >
              <ZoomIn size={12} />
            </button>
          </div>
        )}

        {perfStats && fpsRounded !== null ? (
          <button
            type="button"
            dir="ltr"
            className={`vc-cst-fps-btn eng-ltr ${fpsTierClass}`}
            onClick={onOpenSettings}
            title={fpsTooltip}
            aria-label={`Performance ${fpsRounded} FPS`}
            data-testid="hud-fps-pill"
          >
            <span className="vc-fps-dot" aria-hidden="true" />
            {isIdle ? (
              <span className="vc-cst-fps-idle">IDLE</span>
            ) : (
              <>
                <span className="vc-fps-val">{fpsRounded} FPS</span>
                <span style={{ opacity: 0.4 }}>·</span>
                <span>{perfStats.frameTimeMs.toFixed(1)} ms</span>
              </>
            )}
          </button>
        ) : modeTag ? (
          <span className="vc-cst-mode-tag eng-ltr">{modeTag}</span>
        ) : null}
      </div>
    </footer>
  );
});
