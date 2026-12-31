import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@': `${import.meta.dirname}/src`,
    },
  },
  server: {
    port: 5173,
  },
  build: {
    target: 'es2022',
    license: { fileName: 'dependency-licenses.md' },
    sourcemap: false,
    emptyOutDir: true,
    minify: 'oxc',
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: {
        comments: { legal: false },
        minify: {
          compress: {
            dropDebugger: true,
            treeshake: { manualPureFunctions: ['console.log', 'console.debug'] },
          },
        },
        manualChunks(id) {
          const p = id.replace(/\\/g, '/');

          if (p.includes('/node_modules/three/')) {
            return 'three-vendor';
          }
          if (
            p.includes('/node_modules/katex/') ||
            p.includes('/src/ui/MathText') ||
            p.includes('/src/core/mathFormat')
          ) {
            return 'katex-vendor';
          }
          if (
            p.includes('/node_modules/react/') ||
            p.includes('/node_modules/react-dom/') ||
            p.includes('/node_modules/scheduler/') ||
            p.includes('/node_modules/zustand/') ||
            p.includes('/node_modules/lucide-react/')
          ) {
            return 'react-vendor';
          }

          // Strict 100% lazy chunks (never statically imported by initial workbench entry)
          if (
            p.includes('/src/core/learning/') ||
            p.includes('/src/engine3d/LearningEngine3D') ||
            p.includes('/src/engine3d/ComponentAnatomy3D') ||
            p.includes('/src/engine3d/learning/') ||
            p.includes('/src/ui/LearningStudioView') ||
            p.includes('/src/ui/LearningPage2Dock') ||
            p.includes('/src/ui/LearningPage3Datasheet') ||
            p.includes('/src/ui/LessonPhysicsChart')
          ) {
            return 'learning-studio';
          }
          if (
            p.includes('/src/ui/LabsModal') ||
            p.includes('/src/ui/LabPaperSchematic')
          ) {
            return 'labs-bundle';
          }
          if (
            p.includes('/src/ui/PickDevicesModal') ||
            p.includes('/src/ui/Model3DPreviewCanvas') ||
            p.includes('/src/engine3d/PreviewRenderer')
          ) {
            return 'pick-devices';
          }
          if (
            p.includes('/src/ui/ArduinoCodeEditor') ||
            p.includes('/src/ui/arduinoIde/')
          ) {
            return 'code-editor';
          }
          if (
            p.includes('/src/ui/SchematicStudioView') ||
            p.includes('/src/ui/SchematicCanvasSymbols') ||
            p.includes('/src/ui/SchematicDmmModal') ||
            p.includes('/src/ui/PSpice') ||
            p.includes('/src/ui/Pspice') ||
            p.includes('/src/core/schematic/')
          ) {
            return 'schematic-studio';
          }
          if (
            p.includes('/src/ui/PcbStudioView') ||
            p.includes('/src/ui/PcbCanvas2D') ||
            p.includes('/src/ui/PcbOrientationGraphics') ||
            p.includes('/src/ui/PcbPartLibraryPanel') ||
            p.includes('/src/ui/PcbFabPanel') ||
            p.includes('/src/engine3d/PcbEngine3D')
          ) {
            return 'pcb-studio';
          }
          if (
            p.includes('/src/ui/ComponentDatasheetModal') ||
            p.includes('/src/ui/datasheet/')
          ) {
            return 'datasheet-modal';
          }

          // Clean acyclic layered chunks for initial workbench boot
          if (p.includes('/src/i18n/')) {
            return 'i18n';
          }
          if (p.includes('/src/core/')) {
            return 'sim-engine';
          }
          if (p.includes('/src/store/')) {
            return 'studio-store';
          }
          if (
            p.includes('/src/ui/SchematicSymbols') ||
            p.includes('/src/ui/PhysicalPreviews')
          ) {
            return 'ui-symbols';
          }
          if (p.includes('/src/engine3d/')) {
            return 'engine3d-workbench';
          }
          return undefined;
        },
      },
    },
  },
});
