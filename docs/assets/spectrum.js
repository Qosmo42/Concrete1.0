// Render a folded sheet of points at the display's native resolution.
(() => {
  const wave = document.getElementById('wave');
  const ctx = wave.getContext('2d');
  const {sin, cos, PI} = Math;
  function draw() {
    const w = wave.clientWidth, h = wave.clientHeight;
    if (!w || !h || !ctx) return;
    const scale = Math.min(2, devicePixelRatio);
    wave.width = w * scale;
    wave.height = h * scale;
    ctx.scale(scale, scale);
    ctx.fillStyle = getComputedStyle(wave).color;
    const columns = Math.round(w / (w < 275 ? 2.5 : 4));
    const rows = h < 100 ? 24 : 46;
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      for (let k = 0; k <= columns; k++) {
        const u = k / columns;
        const taper = sin(PI * u);
        const phase = u * PI * 4.8 - 2.2 * v + 0.6 * sin(7 * u + 3 * v);
        const swell = Math.pow(taper, 1.5);
        const x = u + .07 * (v - .5) * sin(phase) * taper;
        const y = .51 + .27 * swell * sin(phase) + .035 * cos(16 * u)
          + (v - .5) * (.1 + .45 * taper * cos(phase + 1.2 * v + .7));
        const shine = .5 + .5 * cos(phase - 1.5 * v);
        const r = (.58 + .48 * shine) * Math.min(1.14, Math.max(.65,w / 480));
        ctx.globalAlpha = (.28 + .67 * shine) * Math.min(1, taper * 2.2) * (.5 + .5 * v);
        ctx.beginPath();
        ctx.arc(w * x, h * y, r, 0, 2 * PI);
        ctx.fill();
      }
    }
  }
  new ResizeObserver(draw).observe(wave);
  new MutationObserver(draw).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
})();
