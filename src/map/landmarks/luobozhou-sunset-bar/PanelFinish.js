// One seamless 4 m swatch. The chamfers, grilles, fixings and milled seams
// all live on the walking face, never on a second, almost coincident mesh.
function chamfer(c, x, y, w, h, d) {
  c.beginPath();
  c.moveTo(x + d, y);
  c.lineTo(x + w - d, y);
  c.lineTo(x + w, y + d);
  c.lineTo(x + w, y + h - d);
  c.lineTo(x + w - d, y + h);
  c.lineTo(x + d, y + h);
  c.lineTo(x, y + h - d);
  c.lineTo(x, y + d);
  c.closePath();
}

function plate(c, x, y, w, h, a, b, cut = 10) {
  chamfer(c, x, y, w, h, cut);
  c.fillStyle = '#141d32';
  c.fill();
  chamfer(c, x + 2, y + 2, w - 4, h - 4, cut);
  const edge = c.createLinearGradient(0, y, 0, y + h);
  edge.addColorStop(0, '#a8b7cb');
  edge.addColorStop(0.3, '#536379');
  edge.addColorStop(1, '#243247');
  c.fillStyle = edge;
  c.fill();
  chamfer(c, x + 4, y + 4, w - 8, h - 8, cut);
  const metal = c.createLinearGradient(x, y, x + w * 0.36, y + h);
  metal.addColorStop(0, a);
  metal.addColorStop(0.62, b);
  metal.addColorStop(1, a);
  c.fillStyle = metal;
  c.fill();
}

function bolt(c, x, y) {
  c.fillStyle = '#8396a9';
  c.beginPath();
  c.arc(x, y + 1, 4.15, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#1e2636';
  c.beginPath();
  c.arc(x, y, 3.7, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#69788d';
  c.fillRect(x - 2.3, y - 0.6, 4.6, 1.2);
}

// Five folded leaves, repeated in the lighting rig and the lift-off marks.
export function petalInsignia(c, x, y, r) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.rotate(-Math.PI * 0.5);
  for (let j = 0; j < 5; j++) {
    c.beginPath();
    c.moveTo(0.16, 0.02);
    c.lineTo(0.47, -0.31);
    c.lineTo(0.95, -0.24);
    c.lineTo(0.82, -0.01);
    c.lineTo(1, 0.14);
    c.lineTo(0.52, 0.32);
    c.lineTo(0.38, 0.24);
    c.lineTo(0.74, 0.04);
    c.closePath();
    c.fill();
    c.rotate(Math.PI * 0.4);
  }
  c.restore();
}

export function paintDeckPanels(c, w, h) {
  c.save();
  c.scale(w / 1024, h / 1024);
  c.fillStyle = '#172034';
  c.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 6; i++) {
    const y = (i * 1024) / 6,
      height = 1024 / 6;
    const join = [0.4, 0.7, 0.22, 0.56, 0.33, 0.69][i];
    const p = 145 + Math.round(join * 734);
    for (const [x, width] of [
      [145, p - 145],
      [p, 879 - p],
    ]) {
      plate(c, x, y, width, height, i === 3 ? '#637389' : '#61718a', i % 2 ? '#445169' : '#49566d', 11);
      for (const dx of [x + 17, x + width - 17]) for (const dy of [y + 17, y + height - 17]) bolt(c, dx, dy);
      c.fillStyle = '#374358';
      c.fillRect(x + width * 0.5 - 20, y + 7, 40, 4);
      c.fillStyle = '#8592aa';
      c.fillRect(x + width * 0.5 - 16, y + 7, 32, 1.45);
      if (width > 420) {
        c.fillStyle = '#334056';
        for (let k = 0; k < 3; k++) c.fillRect(x + 25, y + height - 15 - 5 * k, 34 - 8 * k, 2.6);
      }
    }
  }
  for (const side of [0, 1]) {
    c.save();
    if (side) {
      c.translate(1024, 0);
      c.scale(-1, 1);
    }
    c.fillStyle = '#0b1729';
    c.fillRect(0, 0, 29, 1024);
    c.fillStyle = '#5e748c';
    c.fillRect(138, 0, 3, 1024);
    for (let i = 0; i < 4; i++) {
      const y = i * 256;
      plate(c, 35, y, 58, 256, '#53637f', '#2f3b54', 9);
      plate(c, 95, y, 39, 256, '#42516a', '#22334b', 6);
      bolt(c, 113, y + 16);
      bolt(c, 113, y + 240);
      c.fillStyle = '#12192c';
      c.fillRect(106, y + 29, 16, 198);
      if (i % 2) {
        for (let k = 0; k < 14; k++) {
          const s = y + 40 + k * 12;
          c.beginPath();
          c.moveTo(45, s + 11);
          c.lineTo(80, s);
          c.lineTo(80, s + 8);
          c.lineTo(45, s + 19);
          c.closePath();
          c.fill();
        }
      } else {
        for (let k = 0; k < 3; k++) bolt(c, 65, y + 35 + 93 * k);
        c.fillStyle = '#657b9b';
        for (let k = 0; k < 9; k++) c.fillRect(49, y + 56 + k * 6, k % 4 ? 12 : 25, 2);
      }
      for (let k = 0; k < 3; k++) {
        c.fillStyle = '#8596b2';
        c.beginPath();
        c.moveTo(162, y + 40 + k * 14);
        c.lineTo(185, y + 30 + k * 14);
        c.lineTo(185, y + 36 + k * 14);
        c.lineTo(162, y + 46 + k * 14);
        c.closePath();
        c.fill();
      }
    }
    // The retaining channel shades the bevel beneath it. The old hairline
    // glint here would fall in and out of one pixel during a slow pan.
    const foot = c.createLinearGradient(0, 0, 59, 0);
    foot.addColorStop(0, '#0e192d');
    foot.addColorStop(0.51, '#101c31');
    foot.addColorStop(0.64, 'rgba(17,30,51,.8)');
    foot.addColorStop(0.81, 'rgba(23,39,63,.25)');
    foot.addColorStop(1, 'rgba(24,40,63,0)');
    c.fillStyle = foot;
    c.fillRect(0, 0, 59, 1024);
    c.restore();
  }
  c.fillStyle = 'rgba(146,169,201,.47)';
  petalInsignia(c, 512, 426.667, 45);
  c.restore();
  // A short, baked grain avoids procedural shimmer under shallow cameras.
  const pixels = c.getImageData(0, 0, w, h);
  let seed = 2711;
  for (let row = 0; row < h; row++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const scratch = (seed >>> 28) - 7;
    for (let p = row * w * 4, end = p + w * 4; p < end; p += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      const d = ((seed >>> 27) - 16) * 0.49 + scratch * 0.33;
      pixels.data[p] += d;
      pixels.data[p + 1] += d;
      pixels.data[p + 2] += d;
    }
  }
  c.putImageData(pixels, 0, 0);
}

export function paintResin(c, w, h) {
  // A single ground pattern is shared by the stage and the bowl. Anisotropic
  // minification filters out the little safety dots first, then the joints.
  c.save();
  c.scale(w / 512, h / 512);
  for (let x = 0; x < 4; x++)
    for (let y = 0; y < 4; y++) {
      const n = (x * 3 + y + x * y) % 4;
      const color = ['#485b75', '#434f69', '#3a475f', '#495572'][n];
      plate(c, x * 128, y * 128, 128, 128, color, '#303951', 7);
      c.fillStyle = 'rgba(171,209,245,.18)';
      for (let row = 0; row < 14; row++)
        for (let j = 0; j < 14; j++) {
          c.fillRect(x * 128 + 10 + 8 * j, y * 128 + 10 + 8 * row, 2, 2);
        }
    }
  c.restore();
}
