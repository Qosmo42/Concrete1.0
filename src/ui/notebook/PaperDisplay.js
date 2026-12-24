import { createLiveStudioViewport } from '../LiveStudioViewport.js';
import { foldPaperBoat } from '../../map/urban/RiverLetter.js';

// 仅在读信时挂载，和换装、房产共用同一个渲染器。关信、换页时立即释放。
export function unfold(container, engine) {
  if (!engine?.renderer || !engine?.materials) return null;
  const stage = createLiveStudioViewport({
    renderer: engine.renderer,
    engine,
    container,
    materials: engine.materials,
    maxWidth: 484,
    maxHeight: 305,
    maxDpr: 1.25,
    fov: 28,
    darkBackdrop: false,
    showPedestal: true,
    autoSpin: true,
    autoSpinSpeed: 0.28,
    autoStart: true,
    initialPreset: { azimuth: 0.18, elevation: 0.29, distMul: 0.91 },
  });
  try {
    stage.setModel(foldPaperBoat(engine.materials), { immediate: true, ownsModel: true });
    return {
      lights: (dark) => stage.setDarkBackdrop(dark),
      dispose() {
        stage.setVisible(false);
        stage.dispose();
        container.replaceChildren();
      },
    };
  } catch (err) {
    stage.dispose();
    throw err;
  }
}
