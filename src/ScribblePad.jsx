import React, { useEffect, useRef, useState } from 'react';
import { localDay } from './useJournal';

export default function ScribblePad({ active }) {
  const canvas = useRef(null);
  const strokes = useRef([]);
  const current = useRef(null);
  const [color, setColor] = useState('#a4718c');
  const [size, setSize] = useState(5);
  const [count, setCount] = useState(0);
  function redraw() {
    const surface = canvas.current, ctx = surface.getContext('2d');
    ctx.clearRect(0, 0, surface.width, surface.height);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const stroke of strokes.current) {
      ctx.strokeStyle = ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.size * (window.devicePixelRatio || 1);
      ctx.beginPath();
      stroke.points.forEach(([x, y], i) => i ? ctx.lineTo(x * surface.width, y * surface.height) : ctx.moveTo(x * surface.width, y * surface.height));
      ctx.stroke();
      if (stroke.points.length === 1) {
        ctx.beginPath();
        ctx.arc(stroke.points[0][0] * surface.width, stroke.points[0][1] * surface.height, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    setCount(strokes.current.length);
  }
  useEffect(() => {
    if (!active) { current.current = null; return; }
    const surface = canvas.current;
    const resize = () => {
      if (!surface.clientWidth) return;
      surface.width = surface.clientWidth * (window.devicePixelRatio || 1);
      surface.height = surface.clientHeight * (window.devicePixelRatio || 1);
      redraw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(surface); resize();
    return () => observer.disconnect();
  }, [active]);
  function point(event) {
    const bounds = canvas.current.getBoundingClientRect();
    return [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height];
  }
  function start(event) {
    if (event.button !== 0 || current.current) return;
    canvas.current.setPointerCapture(event.pointerId);
    current.current = { color, size, pointerId: event.pointerId, points: [point(event)] };
    strokes.current.push(current.current); redraw();
  }
  function move(event) {
    if (current.current?.pointerId !== event.pointerId) return;
    current.current.points.push(point(event)); redraw();
  }
  function end(event) {
    if (current.current?.pointerId === event.pointerId) current.current = null;
  }
  function download() {
    const output = document.createElement('canvas');
    output.width = canvas.current.width; output.height = canvas.current.height;
    const ctx = output.getContext('2d');
    ctx.fillStyle = '#faf8f5'; ctx.fillRect(0, 0, output.width, output.height);
    ctx.drawImage(canvas.current, 0, 0);
    const link = document.createElement('a');
    link.download = `little-pause-${localDay()}.png`; link.href = output.toDataURL(); link.click();
  }
  return <section id="scribble" hidden={!active}>
    <h2>A little less in your head.</h2><p className="intro">Make a mess. Follow a line. There’s no right way to do this.</p>
    <div className="tools">
      <label>Color <input type="color" value={color} onChange={e => setColor(e.target.value)} /></label>
      <label>Pen size <input type="range" min="2" max="24" value={size} onChange={e => setSize(Number(e.target.value))} /></label>
      <button disabled={!count} onClick={() => { strokes.current.pop(); redraw(); }}>Undo</button>
      <button onClick={() => { strokes.current = []; current.current = null; redraw(); }}>Fresh page</button>
    </div>
    <canvas ref={canvas} aria-label="Scribble with a mouse, pen, or touch" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} />
    <div className="drawing-footer"><span>Just for this visit.</span><button onClick={download}>Save drawing</button></div>
  </section>;
}
