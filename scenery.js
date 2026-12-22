// Low-resolution scenery, painted only on resize or a change of background.
function paintLandscape(canvas, width, height, mode, fixedPixel) {
  const pixel = fixedPixel || Math.max(2, Math.round(height / 136));
  const W = (canvas.width = Math.ceil(width / pixel)),
    H = (canvas.height = Math.ceil(height / pixel));
  canvas.style.width = W * pixel + 'px';
  canvas.style.height = H * pixel + 'px';
  const g = canvas.getContext('2d');
  const { round, floor, sin, abs, max, min } = Math;
  const noise = (n) => {
    const x = sin(n * 532.7 + 76) * 43286;
    return x - floor(x);
  };
  function rect(col, x, y, w, h) {
    g.fillStyle = col;
    g.fillRect(round(x), round(y), round(w), round(h));
  }
  if (mode === 2) {
    for (let y = 0; y < H; y += 5)
      for (let x = 0; x < W; x += 5) rect((x + y) % 10 ? '#dcd9df' : '#edeaf0', x, y, 5, 5);
    return;
  }
  const night = mode === 1,
    floorY = round(H * 0.78);
  const sky = night
    ? ['#302655', '#42377b', '#594b9c', '#7461ac', '#aa84c2', '#e8acd1']
    : ['#69bef2', '#7dcaf7', '#91d7fa', '#abE4ff', '#c2eeff', '#e6f8ff'];
  const white = night ? '#f1efef' : '#fffef2';
  const snow = night ? ['#cccdf6', '#9396db', '#686bb0', '#555699'] : ['#fffef6', '#d2efff', '#a7d6f7', '#80bbe9'];
  sky.forEach((col, i) => rect(col, 0, H * i * 0.085, W, H));
  function disc(col, x, y, r) {
    for (let i = -r; i <= r; i++) {
      const span = round(Math.sqrt(r * r - i * i));
      rect(col, x - span, y + i, span * 2 + 1, 1);
    }
  }
  function cloud(x, y, k) {
    const col = night ? '#9681bf' : '#fffdf1',
      shade = night ? '#8072b9' : '#d2f1ff';
    for (const [dx, dy, w, h] of [
      [-19, -1, 39, 2],
      [-15, -3, 29, 3],
      [-10, -6, 21, 5],
      [-6, -9, 12, 6],
      [-3, -10, 6, 3],
      [8, -4, 6, 4],
      [-13, -5, 5, 3]
    ])
      rect(col, x + dx * k, y + dy * k, w * k, h * k);
    rect(shade, x - 17 * k, y, 37 * k, 2 * k);
    rect(shade, x - 9 * k, y + 2 * k, 19 * k, k);
    rect(col, x + 22 * k, y, 4 * k, k);
    rect(col, x - 24 * k, y + 4 * k, 7 * k, k);
  }
  const sx = W * 0.735,
    sy = H * 0.245,
    r = round(H * 0.075);
  disc(night ? '#7561a6' : '#d0ebdc', sx, sy, r + 3);
  disc(night ? '#fff7d5' : '#fff4b4', sx, sy, r + 1);
  disc(night ? '#fff8da' : '#ffdf71', sx, sy, r - 1);
  if (night) disc('#7561a6', sx + 4, sy - 3, r - 2);
  cloud(W * 0.22, H * 0.28, 1);
  cloud(W * 0.87, H * 0.32, 1.3);
  cloud(W * 0.04, H * 0.39, 1.4);
  cloud(W * 0.57, H * 0.15, 0.52);
  for (let i = 0; i < W * 0.25; i++) {
    const x = noise(i) * W,
      y = noise(i + 75) * H * 0.52;
    if (abs(x - sx) < r + 4 && abs(y - sy) < r + 4) continue;
    rect(white, x, y, 1, 1);
    if (i % 10 === 0) {
      rect(white, x - 1, y, 3, 1);
      rect(white, x, y - 1, 1, 3);
    }
  }

  // Stepped alpine ridges. Vary snow depth along the slope and split each peak into facets.
  function peak(x, y, size, far) {
    const rock = night ? ['#7b72b2', '#5a5796', '#47477f'] : ['#a8d4f5', '#81b7e9', '#659bd6'];
    const edge = (t) => sin(t * 0.37) * 1.3 + sin(t * 0.85) * 0.7 + sin(t * 0.18) * 1.6;
    for (let j = 0; j < size; j++) {
      const left = round(-j * 1.08 + edge(j)),
        right = round(j * 1.16 + edge(j + 42));
      for (let i = left; i <= right; i++) {
        const ridge = i + j * 0.24 + edge(j) * 1.3;
        const light = ridge < 0 || (i > j * 0.54 && i < j * 0.68 + edge(j));
        const frost = j < size * 0.33 + abs(i) * 0.34 + 3 * sin(i * 0.4) + edge(i) + 2 * noise(i >> 1);
        const col = frost ? snow[light ? 0 : 1] : rock[light ? 0 : far ? 1 : 2];
        rect(col, x + i, y + j, 1, 1);
      }
    }
  }
  for (let i = 0; i < W + 60; i += 44) peak(i, H * (0.38 + noise(i) * 0.12), H * 0.37, true);
  peak(W * 0.24, H * 0.32, H * 0.42, false);
  peak(W * 0.81, H * 0.36, H * 0.38, false);
  const forest = night ? ['#625da1', '#43477f', '#393969', '#262748'] : ['#85bed2', '#509cb4', '#30778a', '#194c65'];
  for (let l = 0; l < 2; l++)
    for (let x = 0; x < W; x++) {
      const y = H * (0.56 + l * 0.085) + H * 0.046 * sin(x * 0.034 + l * 2) + sin(x * 0.09) * 2;
      rect(forest[l], x, y - noise(x >> 1) * 4, 1, H);
      if (x % 5 === 0)
        for (let j = 0; j < 9; j++)
          rect(forest[l], x - floor(j / 4), y - 6 - noise(x) * 6 + j, 1 + 2 * floor(j / 4), 1);
    }
  for (let x = 0; x < W; x++) {
    const y = H * 0.68 + sin(x * 0.048) * 3 + sin(x * 0.12) * 0.8;
    rect(snow[1], x, y, 1, H);
    rect(snow[0], x, y, 1, 2);
  }
  function pine(x, base, size) {
    const trunk = night ? '#392647' : '#724355';
    rect(trunk, x - size * 0.045, base - size * 0.7, max(2, size * 0.09), size * 0.72);
    rect(snow[2], x - size * 0.28, base, size * 0.56, 2);
    for (let tier = 0; tier < 4; tier++) {
      const y = round(base - size * (1 - tier * 0.174)),
        h = round(size * (0.29 + tier * 0.032));
      for (let dx = -h; dx <= h; dx++) {
        const a = abs(dx),
          start = round(a * 1.28 + 1.3 * sin(dx * 0.6));
        const edge = round(h - (a % 5 === 0 ? 1 : 0) + 1.6 * sin(dx * 0.7) - a * 0.24);
        if (edge <= start) continue;
        const cap = min(edge - 1, round(start + h * 0.33 + 1.5 * sin(dx * 0.78)));
        rect(forest[3], x + dx, y + start, 1, edge - start);
        rect(forest[dx > 0 ? 2 : 1], x + dx, y + start, 1, max(0, edge - start - 3));
        rect(snow[dx > 0 ? 2 : 1], x + dx, y + start, 1, cap - start);
        rect(snow[dx > 0 ? 1 : 0], x + dx, y + start - 1, 1, max(1, cap - start - 2));
      }
    }
  }
  for (const [t, s] of [
    [0.18, 0.26],
    [0.27, 0.2],
    [0.87, 0.34],
    [0.95, 0.41],
    [0.09, 0.39],
    [0.015, 0.54],
    [0.76, 0.22],
    [1, 0.59]
  ])
    pine(W * t, floorY - H * (0.025 + noise(s) * 0.045), H * s);
  for (let x = 0; x < W; x++) {
    const y = floorY - 3 + sin(x * 0.08) * 1.4 + sin(x * 0.19);
    rect(snow[0], x, y, 1, H);
    rect(snow[1], x, y + H * 0.105 + sin(x * 0.04) * 2, 1, H);
    rect(snow[2], x, y + H * 0.18 + sin(x * 0.14), 1, H);
  }
  for (let i = 0; i < W * 0.56; i++) {
    const x = noise(i) * W,
      y = floorY + noise(i + 276) * (H - floorY);
    rect(y < floorY + H * 0.09 ? snow[1] : snow[0], x, y, 1 + noise(i + 80) * 5, 1);
  }
  function clump(x, y, k) {
    for (let i = 0; i < 7; i++) {
      const dx = (i - 3) * k,
        h = k * (1 + noise(i + x) * 3);
      rect(forest[2], x + dx, y - h, k, h);
      rect(forest[1], x + dx + Math.sign(dx) * k, y - h - k, k, k);
    }
    rect(snow[0], x - 4 * k, y, 8 * k, k);
  }
  [
    [0.04, 0.84, 2],
    [0.15, 0.8, 1],
    [0.94, 0.89, 2],
    [0.86, 0.81, 1],
    [0.24, 0.94, 1],
    [0.73, 0.97, 1]
  ].forEach(([x, y, k]) => clump(W * x, H * y, k));
  for (const [x, y] of [
    [0.095, 0.85],
    [0.125, 0.87],
    [0.89, 0.89]
  ]) {
    const X = round(x * W),
      Y = round(y * H);
    rect(snow[2], X - 4, Y, 9, 1);
    rect('#945669', X - 1, Y - 4, 3, 4);
    rect('#ffe1a6', X - 1, Y - 4, 2, 4);
    rect('#b73954', X - 3, Y - 5, 7, 2);
    rect('#f35548', X - 2, Y - 7, 5, 3);
    rect(white, X - 1, Y - 7, 2, 1);
    rect(white, X + 1, Y - 5, 1, 1);
  }
}
