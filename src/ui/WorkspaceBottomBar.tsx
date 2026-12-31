/**
 * CircuitLoft — Phase 38 Shared CST Bottom Document Tabs & Engineering Status Bar
 *
 * Public entrypoint re-exporting from `PhysicalPreviewsWorkspaceBottomBar` so
 * 3D Workbench, 2D Schematic, and PCB Studio share one `ui-symbols` chunk with
 * 0/7 eager lazy preloads.
 */

export {
  WorkspaceBottomBar,
  type WorkspaceBottomBarProps,
} from './PhysicalPreviewsWorkspaceBottomBar';
