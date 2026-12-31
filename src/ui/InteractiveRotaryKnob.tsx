/**
 * CircuitLoft — Phase 35 Universal Tactile SVG Rotary Encoder Knob
 *
 * Public entrypoint re-exporting from `PhysicalPreviewsRotaryKnob` so both
 * 3D Workbench HUDs (`index`) and lazy 2D PSpice Scope (`schematic-studio`)
 * share a single `ui-symbols` chunk with 0/7 eager lazy preloads.
 */

export {
  InteractiveRotaryKnob,
  type InteractiveRotaryKnobProps,
} from './PhysicalPreviewsRotaryKnob';
