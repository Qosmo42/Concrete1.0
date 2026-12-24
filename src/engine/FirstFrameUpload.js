import { primeFirstFramePrograms } from './SceneShaderWarmup.js';

// 只在上传期间按批隐藏图层。即使渲染中断，也必须还原图层原有可见性。
export function createFirstFrameUpload({
  engine, player, detailCuller, perfManager, reportBootDiag, crossRiverBridges, viaductAndCreekBridges,
  monorail, urbanDistricts, schools, landmarksLayer, liuZongyuanStatue, mixc,
}) {
  const waitFrames = async (frames = 2, extraMs = 50) => {
    for (let f = 0; f < frames; f++) {
      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };
        const t = setTimeout(finish, 34);
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            clearTimeout(t);
            finish();
          });
        }
      });
    }
    if (extraMs > 0) {
      await new Promise((r) => setTimeout(r, extraMs));
    }
  };

  const runImmediatePreCull = (fallbackFocus = null) => {
    try {
      if (player.enabled) {
        player.update?.(0.016);
      }
      engine.camera.updateMatrixWorld(true);
      const focusPos = player.enabled ? player.position : fallbackFocus || engine.controls.target;
      detailCuller.update(engine.camera, true);
      perfManager.update(engine.camera, 1.0, { force: true, focusPos });
    } catch {
      /* ignore pre-cull error */
    }
  };

  const runStagedMobileFirstFrameUpload = async (fallbackFocus = null) => {
    const savedVis = new Map();
    const saveAndHide = (obj) => {
      if (!obj) return;
      if (!savedVis.has(obj)) savedVis.set(obj, obj.visible);
      obj.visible = false;
    };
    const restoreObj = (obj) => {
      if (!obj || !savedVis.has(obj)) return;
      obj.visible = savedVis.get(obj);
      savedVis.delete(obj);
    };

    const wave1Layers = [crossRiverBridges, viaductAndCreekBridges, monorail?.group].filter(Boolean);
    const wave2BaseLayers = [urbanDistricts, schools?.group].filter(Boolean);
    const keepInWave0Landmarks = new Set(['FengqingPortLandmark', 'PlayerApartmentBuildingLayer']);
    const hiddenLandmarks = landmarksLayer
      ? landmarksLayer.children.filter((c) => c && !keepInWave0Landmarks.has(c.name))
      : [];
    const midLandmark = Math.ceil(hiddenLandmarks.length / 2);
    const wave2Landmarks = hiddenLandmarks.slice(0, midLandmark);
    const wave3Landmarks = hiddenLandmarks.slice(midLandmark);
    const wave3ExtraLayers = [mixc?.group, liuZongyuanStatue?.group].filter(Boolean);

    engine.pause?.();
    try {
      // 99a: Pre-cull & Pre-Wave GC Breather (180ms so iOS JSC sweeps dead boot arrays before WebGL uploads)
      runImmediatePreCull(fallbackFocus);
      reportBootDiag('99a', { pct: '99a', label: '99a precull' });
      const pause = new Promise((resolve) => setTimeout(resolve, 180));
      try {
        await engine.warmupSceneShaders(engine.scene, { visibleOnly: true, submitOnly: true });
        await primeFirstFramePrograms(engine.renderer, pause);
      } catch (err) {
        // 部分浏览器不支持异步预热。仍按原来的五批顺序渲染，保留错误诊断。
        await pause;
        console.warn('[网上柳州] 首帧预热跳过:', err);
      }

      for (const obj of wave1Layers) saveAndHide(obj);
      for (const obj of wave2BaseLayers) saveAndHide(obj);
      for (const obj of hiddenLandmarks) saveAndHide(obj);
      for (const obj of wave3ExtraLayers) saveAndHide(obj);

      // Wave 0: Spawn Core Only (skip shadow depth pass)
      engine.renderOnce({ skipShadowPass: true, forceReflection: false });
      await waitFrames(2, 50);
      reportBootDiag('99b', { pct: '99b', label: '99b wave0' });

      // Wave 1: Bridges + Viaduct + Monorail
      for (const obj of wave1Layers) restoreObj(obj);
      engine.renderOnce({ skipShadowPass: true, forceReflection: false });
      await waitFrames(2, 50);
      reportBootDiag('99c', { pct: '99c', label: '99c wave1' });

      // Wave 2: Urban Districts + Public Schools + First Half of Landmarks
      for (const obj of wave2BaseLayers) restoreObj(obj);
      for (const obj of wave2Landmarks) restoreObj(obj);
      engine.renderOnce({ skipShadowPass: true, forceReflection: false });
      await waitFrames(2, 50);
      reportBootDiag('99d', { pct: '99d', label: '99d wave2' });

      // Wave 3: Remaining Landmarks
      for (const obj of wave3Landmarks) restoreObj(obj);
      for (const obj of wave3ExtraLayers) restoreObj(obj);
      engine.renderOnce({ skipShadowPass: true, forceReflection: false });
      await waitFrames(2, 50);
      reportBootDiag('99e', { pct: '99e', label: '99e wave3' });

      // Wave 4: Bake crisp 1024x1024 sun shadow map after all geometry & shaders have uploaded & settled
      runImmediatePreCull(fallbackFocus);
      engine.invalidateShadows?.();
      engine.renderOnce({ forceShadow: true, forceReflection: false });
      await waitFrames(1, 20);
      reportBootDiag('99f', { pct: '99f', label: '99f shadow' });
    } finally {
      for (const [obj, prevVis] of savedVis.entries()) {
        obj.visible = prevVis;
      }
      savedVis.clear();
    }
  };

  return { runImmediatePreCull, runStagedMobileFirstFrameUpload };
}
