import { boundAtlasView, zoomAtlasAt } from './CityAtlas.js';

// 同一手势结束前保留所有指针。双指缩放后抬起最后一指不能被误判为点击导航。
export function bindAtlasControls(canvas, { view, onChange, onTap, onHover, stopAnimation, signal }) {
  const pointers = new Map();
  let gesture = null;
  const options = { signal };
  const reset = () => {
    pointers.clear();
    gesture = null;
  };
  const position = (e) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, width: rect.width, height: rect.height };
  };
  function center() {
    const [a, b] = pointers.values();
    if (!b) return { ...a, span: 0 };
    return {
      x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5,
      span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }
  function begin(button, moved) {
    gesture = { ...center(), view: { ...view }, moved, button };
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), options);
  canvas.addEventListener('pointerdown', (e) => {
    if ((e.button !== 0 && e.button !== 2) || pointers.size >= 2) return;
    stopAnimation();
    pointers.set(e.pointerId, position(e));
    canvas.setPointerCapture(e.pointerId);
    begin(e.button, pointers.size > 1);
    onHover(null);
  }, options);
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) {
      if (!pointers.size && e.pointerType !== 'touch') onHover(position(e));
      return;
    }
    const point = position(e);
    const { width, height } = point;
    pointers.set(e.pointerId, point);
    const { x, y, span } = center();
    const dx = x - gesture.x, dy = y - gesture.y;
    if (!gesture.moved && Math.hypot(dx, dy) <= 5) return;
    gesture.moved = true;
    const start = gesture.view;
    onChange(gesture.span
      ? zoomAtlasAt(start, width, height, x, y, start.scale * span / gesture.span, gesture.x, gesture.y)
      : boundAtlasView({ cx: start.cx - dx / start.scale, cz: start.cz - dy / start.scale, scale: start.scale }, width, height));
  }, options);
  function finish(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size) {
      begin(0, true);
      return;
    }
    const { moved, button } = gesture;
    gesture = null;
    if (!moved && e.type === 'pointerup') onTap(position(e), button);
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, finish, options);
  }
  canvas.addEventListener('pointerleave', () => onHover(null), options);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (pointers.size) return;
    stopAnimation();
    const pos = position(e);
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? pos.height : 1);
    const factor = Math.exp(-Math.max(-140, Math.min(140, delta)) * 0.0026);
    onChange(zoomAtlasAt(view, pos.width, pos.height, pos.x, pos.y, view.scale * factor));
    onHover(pos);
  }, { passive: false, signal });
  return reset;
}
