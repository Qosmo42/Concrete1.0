import * as THREE from 'three';

export function hasVisibleBlockingDialog() {
  if (typeof document === 'undefined') return false;
  const dialogs = document.querySelectorAll('[role="dialog"]');
  for (let i = 0; i < dialogs.length; i++) {
    const el = dialogs[i];
    if (!el || el.closest('[hidden]') || el.closest('[aria-hidden="true"]')) continue;
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') continue;
    }
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) continue;
    }
    return true;
  }
  return false;
}

// DOM 事件统一注册和销毁。输入是否允许由角色当前状态决定，不缓存切场景前的模式。
export function bindPlayerInput({
  canvas, onKeyDown, onKeyUp, onBlur, isEnabled, isControlLocked, isPhotoMode,
  photoCam, adjustPhotoZoom, turnCamera, zoomCamera,
}) {
  let dragging = false;
  const onMouseDown = (e) => {
    if (!isEnabled() || e.button !== 0) return;
    if (isControlLocked()) return;
    if (e.target && e.target !== canvas) return;
    if (isPhotoMode()) {
      dragging = true;
      return;
    }
    if (hasVisibleBlockingDialog()) {
      return;
    }
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try {
        const p = canvas.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
      } catch (err) {
        /* 部分环境不支持指针锁定 */
      }
    }
  };
  const onPointerLockChange = () => {
    dragging = false;
  };
  const onMouseMove = (e) => {
    if (!isEnabled() || isControlLocked()) return;
    const locked = document.pointerLockElement === canvas;
    if (!locked && !dragging) return;
    if (isPhotoMode()) {
      photoCam.yaw -= e.movementX * 0.005;
      photoCam.pitch = THREE.MathUtils.clamp(photoCam.pitch + e.movementY * 0.004, -0.35, 1.35);
      return;
    }
    turnCamera(e.movementX, e.movementY);
  };
  const onContext = (e) => {
    if (isEnabled()) e.preventDefault();
  };
  const onDown2 = (e) => {
    if (isEnabled() && e.button === 2 && !isControlLocked() && (!e.target || e.target === canvas) && !hasVisibleBlockingDialog()) {
      dragging = true;
    }
  };
  const onUp2 = (e) => {
    if (e.button === 2 || isPhotoMode()) dragging = false;
  };
  const applyCameraZoomFactor = (factor) => {
    if (!Number.isFinite(factor) || factor <= 0) return;
    if (isPhotoMode()) {
      photoCam.dist = THREE.MathUtils.clamp(photoCam.dist * factor, 0.8, 14);
      return;
    }
    zoomCamera(factor);
  };
  const onWheel = (e) => {
    if (e.ctrlKey || e.metaKey) {
      if (e.cancelable) e.preventDefault();
    }
    if (!isEnabled() || isControlLocked()) return;
    if (e.cancelable) e.preventDefault();
    let dy = Number(e.deltaY) || 0;
    if (e.deltaMode === 1) dy *= 16;
    else if (e.deltaMode === 2) dy *= 320;
    if (Math.abs(dy) < 1e-4) return;
    // 兼容鼠标滚轮与触控板双指滑动/捏合（ctrlKey）：按指数平滑缩放 3D 镜头并限幅，不触发浏览器页面缩放
    const sensitivity = e.ctrlKey || e.metaKey ? 0.0085 : 0.0012;
    const step = THREE.MathUtils.clamp(dy * sensitivity, -0.18, 0.18);
    applyCameraZoomFactor(Math.exp(step));
  };
  let lastGestureScale = 1;
  const onGestureStart = (e) => {
    if (e.cancelable) e.preventDefault();
    lastGestureScale = Number.isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
  };
  const onGestureChange = (e) => {
    if (e.cancelable) e.preventDefault();
    if (!isEnabled() || isControlLocked()) return;
    const scale = Number.isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
    const ratio = THREE.MathUtils.clamp(lastGestureScale / scale, 0.84, 1.18);
    lastGestureScale = scale;
    applyCameraZoomFactor(ratio);
  };
  const onGestureEnd = (e) => {
    if (e.cancelable) e.preventDefault();
    lastGestureScale = 1;
  };
  const photoTouches = new Map();
  let photoPinchPrevDist = 0;
  const resetPhotoTouchState = () => {
    photoTouches.clear();
    photoPinchPrevDist = 0;
  };
  const onPhotoPointerDown = (e) => {
    if (!isPhotoMode() || e.pointerType !== 'touch') return;
    if (!isEnabled() || isControlLocked()) return;
    if (e.target && e.target !== canvas) return;
    if (e.cancelable) e.preventDefault();
    photoTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (photoTouches.size === 2) {
      const pts = Array.from(photoTouches.values());
      photoPinchPrevDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    } else {
      photoPinchPrevDist = 0;
    }
  };
  const onPhotoPointerMove = (e) => {
    if (!isPhotoMode() || e.pointerType !== 'touch') {
      if (photoTouches.size > 0 && !isPhotoMode()) resetPhotoTouchState();
      return;
    }
    const prev = photoTouches.get(e.pointerId);
    if (!prev) return;
    if (!isEnabled() || isControlLocked()) return;
    if (e.cancelable) e.preventDefault();
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;
    if (photoTouches.size === 1) {
      photoCam.yaw -= dx * 0.0062;
      photoCam.pitch = THREE.MathUtils.clamp(photoCam.pitch + dy * 0.0052, -0.35, 1.35);
    } else if (photoTouches.size >= 2) {
      const pts = Array.from(photoTouches.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (photoPinchPrevDist > 12 && dist > 12) {
        const ratio = THREE.MathUtils.clamp(photoPinchPrevDist / dist, 0.85, 1.18);
        adjustPhotoZoom(ratio);
      }
      photoPinchPrevDist = dist;
    }
  };
  const onPhotoPointerUp = (e) => {
    if (!photoTouches.has(e.pointerId)) return;
    photoTouches.delete(e.pointerId);
    if (photoTouches.size < 2) {
      photoPinchPrevDist = 0;
    } else {
      const pts = Array.from(photoTouches.values());
      photoPinchPrevDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  };
  const listenerAbort = new AbortController();
  const sig = listenerAbort.signal;
  window.addEventListener('keydown', onKeyDown, { signal: sig });
  window.addEventListener('keyup', onKeyUp, { signal: sig });
  window.addEventListener('blur', () => {
    cancelDrag();
    onBlur();
  }, { signal: sig });
  document.addEventListener('pointerlockchange', onPointerLockChange, { signal: sig });
  canvas.addEventListener('mousedown', onMouseDown, { signal: sig });
  canvas.addEventListener('mousedown', onDown2, { signal: sig });
  window.addEventListener('mouseup', onUp2, { signal: sig });
  canvas.addEventListener('pointerdown', onPhotoPointerDown, { passive: false, signal: sig });
  window.addEventListener('pointermove', onPhotoPointerMove, { passive: false, signal: sig });
  window.addEventListener('pointerup', onPhotoPointerUp, { signal: sig });
  window.addEventListener('pointercancel', onPhotoPointerUp, { signal: sig });
  canvas.addEventListener('contextmenu', onContext, { signal: sig });
  window.addEventListener('mousemove', onMouseMove, { signal: sig });
  canvas.addEventListener('wheel', onWheel, { passive: false, signal: sig });
  canvas.addEventListener('gesturestart', onGestureStart, { passive: false, signal: sig });
  canvas.addEventListener('gesturechange', onGestureChange, { passive: false, signal: sig });
  canvas.addEventListener('gestureend', onGestureEnd, { passive: false, signal: sig });

  function cancelDrag() {
    dragging = false;
    resetPhotoTouchState();
    lastGestureScale = 1;
  }

  return {
    isDragging: () => dragging,
    cancelDrag,
    dispose() {
      cancelDrag();
      listenerAbort.abort();
    },
  };
}
