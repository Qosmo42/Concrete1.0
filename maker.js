'use strict';
{
  const paths = {
    undo: 'M9 5 3 11l6 6M3 11h11c5 0 7 3 7 8',
    redo: 'M15 5l6 6-6 6m6-6H10c-5 0-7 3-7 8',
    game: 'M8 6h8c3 0 4 2 5 6l1 5c0 3-3 4-5 2l-2-3H9l-2 3c-2 2-5 1-5-2l1-5c1-4 2-6 5-6ZM6 11h4M8 9v4m7-1h.2M18 10h.2',
    download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    dice: 'M3 5 5 3h14l2 2v14l-2 2H5l-2-2zM7 7h.3m9.4 0h.3m-5 5h.3M7 17h.3m9.4 0h.3',
    pencil: 'm3 21 5-1L21 7l-4-4L4 16zM14 6l4 4',
    picture: 'M3 4h18v16H3zM3 16l6-6 5 5 2-2 5 5M16 8h.5',
    expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
    prev: 'M5 5v14m14-14L9 12l10 7z',
    next: 'M19 5v14M5 5l10 7-10 7z',
    pause: 'M6 5h3v14H6zm9 0h3v14h-3z',
    play: 'M6 4v16l13-8z',
    flip: 'M9 5 2 18h7zM15 5l7 13h-7zM12 3v1m0 4v1m0 4v1m0 4v2',
    palette: 'M12 3a9 9 0 1 0 0 18c5 0 0-5 4-5h1a5 5 0 0 0 4-5 9 9 0 0 0-9-8ZM7 12h.3M10 8h.3M15 8h.3M17 12h.3',
    close: 'M5 5l14 14M19 5 5 19',
    Body: 'M9 3h6v5H9zm-3 9 6-1 6 1 2 5m-12-4 1 8m7-8-1 8m-9-9-2 5',
    Head: 'M8 3h8v2h3v3h2v8h-2v3h-3v2H8v-2H5v-3H3V8h2V5h3zm1 7v2m6-2v2m-5 4h4',
    Clothes: 'm9 4-7 4 3 5 2-1v8h10v-8l2 1 3-5-7-4c0 4-6 4-6 0Z',
    Extras: 'm12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
    Wings: 'M3 5h8a8 8 0 0 1 8 8v6h-6v-4H8v-4H5z'
  };
  const icon = (key) => {
    const solid = ['pause', 'play', 'prev', 'next'].includes(key);
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${solid ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[key]}"/></svg>`;
  };
  document.querySelectorAll('[data-icon]').forEach((b) => b.insertAdjacentHTML('afterbegin', icon(b.dataset.icon)));

  // Small handmade icons keep the family selector legible at touch size.
  const badges = [
    [
      '...######...',
      '..#oooooo#..',
      '.#oooyyooo#.',
      '.#oyoooyoo#.',
      '.#ooopppoo#.',
      '.#oppppppo#.',
      '#ppp#pp#ppp#',
      '#ppp#pp#ppp#',
      '.##pppppp##.',
      '..#pppppp#..',
      '...######...'
    ],
    [
      '.#.......#..',
      '..#.###.#...',
      '..#######...',
      '.#rrr#rrr#..',
      '#rwrr#rrrr#.',
      '#rr#r#r#rr#.',
      '#rrrr#rrrr#.',
      '#r##r#r##r#.',
      '.#rrr#rrr#..',
      '..#######...'
    ],
    [
      '.#........#.',
      '.#o#....#o#.',
      '.#po####op#.',
      '.#oooooyyo#.',
      '#oyoooooooy#',
      '#ooo#oo#ooo#',
      '#ooo#oo#ooo#',
      '#oowwrrwwoo#',
      '.#oww##wwo#.',
      '..########..'
    ],
    [
      '....###.....',
      '...#bbb#....',
      '..#bbbb##...',
      '.#bbbww#w#..',
      '.#bbbw##w##.',
      '.#bbbwww#yy#',
      '#bbbbbwww##.',
      '#bbbbbwww#..',
      '##bbbwww#...',
      '..######....',
      '...#..#.....'
    ],
    [
      '..#......#..',
      '...#....#...',
      '..########..',
      '.#gggggggg#.',
      '#gggggggggg#',
      '#g##gggg##g#',
      '#g###gg###g#',
      '.#g##gg##g#.',
      '..#gggggg#..',
      '...#g##g#...',
      '....####....'
    ]
  ];
  document.querySelectorAll('#kind button').forEach((b, i) => {
    const c = document.createElement('canvas'),
      g = c.getContext('2d');
    c.width = c.height = 12;
    const colors = {
      '#': '#282135',
      o: '#dc7534',
      y: '#ffc252',
      p: '#ffbf91',
      r: '#f0523f',
      w: '#fffcef',
      b: '#58acdb',
      g: '#93ce58'
    };
    badges[i].forEach((row, y) =>
      [...row].forEach((k, x) => {
        if (colors[k]) {
          g.fillStyle = colors[k];
          g.fillRect(x, y, 1, 1);
        }
      })
    );
    b.prepend(c);
  });

  const PF = window.PixelFolk,
    $ = (id) => document.getElementById(id),
    C = PF.CELL,
    calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const LABEL = {
    none: 'None',
    tophat: 'Top hat',
    santa: 'Santa',
    elf: 'Elf',
    tee: 'T-shirt',
    stripes: 'Stripes',
    ragged: 'Ragged',
    curly: 'Curly',
    cane: 'Candy cane',
    bone: 'Bone',
    stub: 'Stub',
    batwings: 'Bat wings',
    stalks: 'Eye stalks',
    bobbles: 'Bobbles',
    void: 'Void',
    cyclops: 'Cyclops',
    three: 'Three eyes',
    slits: 'Slits',
    fangs: 'Fangs',
    tusks: 'Tusks',
    shaggy: 'Shaggy',
    spade: 'Devil',
    martian: 'Martian',
    brush: 'Wolf',
    flag: 'Deer',
    shovels: 'Moose',
    bell: 'Moose',
    dapple: 'Fawn',
    skin: 'Bat',
    fingers: 'Broad',
    stout: 'Crow',
    snout: 'Bat snout',
    ears: 'Ears',
    earflaps: 'Ear flaps',
    knit: 'Knitted',
    braids: 'Plaits',
    padded: 'Snow',
    bare: 'Bare',
    up: 'Up high'
  };
  const label = (k, v) =>
    k === 'tail' && v === 'bob'
      ? 'Lynx'
      : k === 'hair' && v === 'curly'
        ? 'Curly'
        : k === 'shoes' && v === 'none'
          ? 'Barefoot'
          : k === 'outline' && v === 'ink'
            ? 'Dark'
            : k === 'outline' && v === 'tint'
              ? 'Tinted'
              : (k === 'top' || k === 'legs') && v === 'none'
                ? 'Bare'
                : LABEL[v] || v[0].toUpperCase() + v.slice(1);

  // ---------------------------------------------------------------- state
  let cfg = PF.presets.santa,
    bird = false,
    alien = false,
    past = [],
    future = [],
    hero,
    tab = 'Head',
    dirty = true,
    last = 0,
    K = 0,
    bug = false,
    pet = false;
  const kept = []; // K: 0 people, 1 critters, 2 animals, 3 flyers
  const SL = () => (alien ? 4 : K),
    isAlien = (c) => !!c && c.kin === 'alien',
    FAM = () => [PF, PF.CRITTER, PF.ANIMAL, PF.BIRD][K],
    kindOf = (c) => (c && c.kin === 'bird' ? 3 : c && c.kin === 'animal' ? 2 : c && c.plan ? 1 : 0),
    norm = (c) => [PF.normalize, PF.normalizeCritter, PF.normalizeAnimal, PF.normalizeBird][kindOf(c)](c),
    cast = () => (alien ? PF.aliens : [PF.presets, PF.critters, PF.animals, PF.birds][K]),
    opts = () => FAM().OPTIONS,
    range = () => FAM().RANGE;
  const anyOf = (a) => a[Math.floor(Math.random() * a.length)],
    fresh = () =>
      alien
        ? PF.randomAlien()
        : K > 1
          ? (bird ? PF.randomBird : PF.randomAnimal)(
              undefined,
              Math.random() < 0.5 ? anyOf(Object.keys(cast())) : undefined
            )
          : bug
            ? PF.randomCritter()
            : PF.random();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function set(next, tag) {
    next = norm(next);
    if (same(next, cfg)) return;
    const now = Date.now();
    if (!(tag && tag === set.tag && now - last < 900)) {
      past.push(cfg);
      if (past.length > 60) past.shift();
    }
    future = [];
    set.tag = tag;
    last = now;
    cfg = next;
    changed();
  }
  function changed() {
    if (kindOf(cfg) !== K || isAlien(cfg) !== alien || !hero) mode(kindOf(cfg));
    else if ((bird || bug) && cfg.wings !== hero.config.wings) buildMoves();
    hero.setConfig(cfg);
    kept[SL()] = cfg;
    for (const n of folk) {
      const k = cfg.name === PF.presets[n.a].name ? n.b : n.a;
      if (n.k !== k) {
        n.k = k;
        n.hero.setConfig(PF.presets[k]);
      }
    }
    dirty = true;
    $('redo').disabled = !future.length;
    $('undo').disabled = !past.length;
    if ($('name').value !== cfg.name) $('name').value = cfg.name;
    $('name').style.width = Math.max(3, cfg.name.length + 0.5) + 'ch';
    $('who').textContent = cfg.name;
    for (const b of $('cast').children) b.setAttribute('aria-pressed', same(norm(cast()[b.dataset.k]), cfg));
    try {
      localStorage.setItem('pixelfolk', JSON.stringify(cfg));
    } catch (e) {}
  }
  // people, critters, animals and flyers share one page: this swaps everything that differs
  function mode(b) {
    K = b;
    alien = isAlien(cfg);
    bug = K === 1;
    pet = K === 2;
    bird = K === 3;
    hero = PF.create(cfg, { dir: me.x > 394 ? -1 : 1 });
    if (!K) launch({ hero }, me);
    for (const k of $('kind').children) k.setAttribute('aria-pressed', +k.dataset.k === SL());
    $('kid').hidden = K > 0 || alien;
    $('bc').textContent = ['Crouch', 'Dangle', 'Crouch', 'Dive'][K];
    $('bt').textContent = ['Throw', 'Flip', 'Sit up', 'Call'][K];
    tab = Object.keys(TABS[SL()])[0];
    buildCast();
    buildMoves();
    buildTabs();
    buildPanel();
  }
  const recipe = () => JSON.stringify(cfg, null, 2);

  // ---------------------------------------------------------------- cast and moves
  // Every preview is measured from its real pixels and enlarged by a whole number of screen pixels, so nothing is cut off, squeezed or uneven.
  const dens = () => Math.min(4, window.devicePixelRatio || 1),
    papers = new WeakMap();
  /** An empty sheet of paper the size of a canvas. Pictures are put together here and shown in one go. No scratch canvas goes
   *  between: Safari may copy from one late, after the next picture is already on it, and then the poses get swapped. */
  function sized(cv, w, h) {
    const d = dens(),
      W = Math.max(8, Math.round(w * d)),
      H = Math.max(8, Math.round(h * d));
    let p = papers.get(cv);
    if (!p || p.W !== W || p.H !== H) {
      cv.width = W;
      cv.height = H;
      cv.style.width = W / d + 'px';
      cv.style.height = H / d + 'px';
      const img = new ImageData(W, H);
      p = { W, H, img, a: new Uint32Array(img.data.buffer) };
      papers.set(cv, p);
    } else p.a.fill(0);
    p.show = () => cv.getContext('2d').putImageData(p.img, 0, 0);
    return p;
  }
  const inkOf = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
  };
  function bar(p, x, y, w, h, ink) {
    x = Math.round(x);
    y = Math.round(y);
    const x1 = Math.min(p.W, x + Math.round(w)),
      y1 = Math.min(p.H, y + Math.round(h));
    for (let j = Math.max(0, y); j < y1; j++) if (x1 > x) p.a.fill(ink, j * p.W + Math.max(0, x), j * p.W + x1);
  }
  function inked(data, n) {
    const a = new Uint32Array(data.buffer);
    let x0 = n,
      x1 = -1,
      y0 = n,
      y1 = -1;
    for (let y = 0, i = 0; y < n; y++)
      for (let x = 0; x < n; x++, i++)
        if (a[i]) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    return x1 < 0 ? { x0: n / 2, x1: n / 2, y0: n / 2, y1: n / 2 } : { x0, x1: x1 + 1, y0, y1: y1 + 1 };
  }
  /** One frame: its pixels, its size n, the foot point x,y in it, and the box b of what is drawn, counted from the foot point. */
  function shot(c, a, f, d = 1, turn = 0) {
    const k = kindOf(c),
      fo = k ? null : PF.frameOf(c),
      n = k === 2 ? PF.animalCell(c) : k ? C : fo.n,
      x = n / 2,
      y =
        k === 3
          ? a === 'hang'
            ? PF.BIRD.HANG
            : 72
          : k === 2
            ? n * 0.75
            : k
              ? turn
                ? C / 2
                : 72
              : a === 'fall'
                ? n / 2
                : fo.y,
      data =
        k === 3
          ? PF.birdPixels(c, a, f, d, x, y)
          : k === 2
            ? PF.animalPixels(c, a, f, d, x, y, 0, null, n)
            : k
              ? PF.critterPixels(c, a, f, d, x, y, turn)
              : PF.renderPixels(c, a, f, d),
      b = inked(data, n);
    return { img: new ImageData(data, n, n), n, x, y, b: { x0: b.x0 - x, x1: b.x1 - x, y0: b.y0 - y, y1: b.y1 - y } };
  }
  const join = (a, b) =>
    a
      ? { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) }
      : { ...b };
  const times = (W, H, w, h) => {
    const k = Math.min(W / w, H / h);
    return k >= 1 ? Math.floor(k) : k;
  };
  /** Puts a frame on the paper, k times as large, with its foot point at X,Y. */
  function stamp(p, q, X, Y, k) {
    const n = q.n,
      src = q.px || (q.px = new Uint32Array(q.img.data.buffer)),
      ox = Math.round(X - q.x * k),
      oy = Math.round(Y - q.y * k),
      { W, H, a } = p;
    if (k >= 1) {
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const v = src[y * n + x];
          if (!v) continue;
          const x0 = Math.max(0, ox + x * k),
            x1 = Math.min(W, ox + x * k + k),
            y1 = Math.min(H, oy + y * k + k);
          if (x1 > x0) for (let j = Math.max(0, oy + y * k); j < y1; j++) a.fill(v, j * W + x0, j * W + x1);
        }
      return;
    }
    for (let y = Math.max(0, oy); y < Math.min(H, oy + n * k); y++)
      for (let x = Math.max(0, ox); x < Math.min(W, ox + n * k); x++) {
        // thumbnail smaller than the source: nearest pixel, no blended edges
        const sx = Math.min(n - 1, Math.floor((x + 0.5 - ox) / k)),
          sy = Math.min(n - 1, Math.floor((y + 0.5 - oy) / k));
        const v = src[sy * n + sx];
        if (v) a[y * W + x] = v;
      }
  }
  addEventListener('resize', () => {
    dirty = true;
    castFit();
  });
  let castActors = [];
  function buildCast() {
    $('cast').scrollTop = $('cast').scrollLeft = 0;
    const set_ = cast();
    $('cast').classList.toggle('seven', !K && !alien);
    $('cast').classList.toggle('six', bug || bird || alien);
    $('cast').classList.toggle('twelve', pet);
    $('cast').innerHTML = Object.keys(set_)
      .map((k) => `<button data-k="${k}"><canvas></canvas>${set_[k].name}</button>`)
      .join('');
    castActors = [...$('cast').children].map((b) => {
      b.onclick = () => {
        set(cast()[b.dataset.k]);
      };
      const c = set_[b.dataset.k];
      let m = null;
      for (const [a, f] of [
        ['idle', 0],
        ['idle', 16],
        ['walk', 0],
        ['walk', 2],
        ['walk', 5]
      ])
        m = join(m, shot(c, a, f).b);
      return { a: PF.create(c), c, film: new Map(), cv: b.firstChild, b: m, was: '' };
    });
    castFit();
  }
  let castSize = [0, 0, 1];
  function castFit() {
    if (!castActors.length) return;
    const w = castActors[0].cv.parentNode.clientWidth,
      h = pet ? (matchMedia('(min-width:741px) and (max-width:940px)').matches ? 46 : 63) : Math.min(76, Math.max(64, w * 1.16)),
      d = dens();
    let mw = 1,
      mh = 1;
    for (const q of castActors) {
      mw = Math.max(mw, q.b.x1 - q.b.x0);
      mh = Math.max(mh, -q.b.y0);
    }
    castSize = [w, h, times(w * d, h * d, mw + 4, mh + 7)];
    for (const q of castActors) q.was = '';
  }
  function drawCast(dt) {
    castActors.forEach((q) => {
      const a = q.a,
        walk = !paused && q.cv.parentNode.matches(':hover');
      a.update(dt, { vx: walk ? a.speeds.walk : 0 });
      if (!a.anim) a.update(0);
      const key = a.anim + a.frame + '/' + a.dir;
      if (key === q.was) return;
      q.was = key;
      let f = q.film.get(key);
      if (!f) {
        f = shot(q.c, a.anim, a.frame, a.dir);
        q.film.set(key, f);
      }
      const [w, h, k] = castSize,
        p = sized(q.cv, w, h);
      stamp(p, f, p.W / 2 - (k * (q.b.x0 + q.b.x1)) / 2, p.H - 4 * k, k);
      p.show();
    });
  }
  $('kind').onclick = (e) => {
    const b = e.target.closest('button');
    if (b && +b.dataset.k !== SL()) {
      const k = +b.dataset.k;
      set(kept[k] || [PF.presets.santa, PF.critters.spider, PF.animals.cat, PF.birds.eagle, PF.aliens.zorp][k]);
    }
  };
  const FOLKMOVES = [
    ['Idle', 'idle', 0],
    ['Walk', 'walk', 0],
    ['Run', 'run', 3],
    ['Jump', 'jump', 4],
    ['Crouch', 'crouch', 0],
    ['Crawl', 'crawl', 1],
    ['Climb', 'climb', 1],
    ['Throw', 'throw', 1],
    ['Fall', 'fall', 2]
  ];
  const BUGMOVES = [
    ['Idle', 'idle', 0],
    ['Walk', 'walk', 1],
    ['Scurry', 'walk', 2, 0, 'run'],
    ['Jump', 'jump', 3],
    ['Climb', 'walk', 1, -Math.PI / 2],
    ['Ceiling', 'walk', 1, Math.PI],
    ['Dangle', 'hang', 1],
    ['Flip', 'flip', 1],
    ['Fly', 'fly', 2]
  ];
  const PETMOVES = [
    ['Idle', 'idle', 0],
    ['Walk', 'walk', 1],
    ['Run', 'run', 3],
    ['Jump', 'jump', 3],
    ['Crouch', 'crouch', 1],
    ['Sit up', 'sit', 1],
    ['Fall', 'fly', 1],
    ['Flip', 'flip', 1]
  ];
  const BIRDMOVES = [
    ['Idle', 'idle', 0],
    ['Walk', 'walk', 1],
    ['Jump', 'jump', 3],
    ['Fly', 'fly', 2],
    ['Glide', 'glide', 0],
    ['Dive', 'dive', 0],
    ['Peck', 'peck', 3],
    ['Call', 'call', 2],
    ['Flip', 'flip', 1],
    ['Hang', 'hang', 1]
  ];
  let MOVES = [],
    pose = 0,
    poseKey = '',
    ph = 0,
    film = new Map(),
    lay = null;
  let paused = calm,
    facing = 1,
    background = 0,
    currentShot;
  const bigCv = $('big').firstChild,
    seek = $('seek');
  function buildMoves() {
    const had = MOVES[pose]?.[0];
    MOVES = [FOLKMOVES, BUGMOVES, PETMOVES, BIRDMOVES][K].filter(
      ([, a]) => !((bug && a === 'fly' && cfg.wings === 'none') || (bird && a === 'hang' && cfg.wings !== 'skin'))
    );
    lay = null;
    pose = Math.max(
      0,
      MOVES.findIndex((m) => m[0] === had)
    );
    $('poses').innerHTML = MOVES.map(
      ([name], i) => `<button data-i="${i}"><canvas></canvas><span>${name}</span></button>`
    ).join('');
    selectPose(pose);
  }
  function setPaused(value) {
    paused = value;
    const b = $('pause');
    b.innerHTML = icon(paused ? 'play' : 'pause');
    b.title = paused ? 'Play animation' : 'Pause animation';
    b.setAttribute('aria-label', b.title);
  }
  setPaused(paused);
  function selectPose(i) {
    pose = i;
    poseKey = '';
    ph = paused ? MOVES[i][2] : 0;
    seek.max = FAM().ANIMS[MOVES[i][1]].frames - 1;
    for (const b of $('poses').children) b.setAttribute('aria-pressed', +b.dataset.i === i);
  }
  $('poses').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) selectPose(+b.dataset.i);
  };
  $('pause').onclick = () => setPaused(!paused);
  function skip(to) {
    setPaused(true);
    const n = +seek.max + 1;
    ph = (to + n) % n;
    drawMoves(0);
  }
  $('next').onclick = () => skip(+seek.value + 1);
  $('prev').onclick = () => skip(+seek.value - 1);
  seek.oninput = () => skip(+seek.value);
  $('flip').onclick = () => {
    facing *= -1;
    $('flip').setAttribute('aria-pressed', facing === -1);
    dirty = true;
  };
  $('backdrop').onclick = () => {
    background = (background + 1) % 3;
    layout.landscapeKey = '';
    dirty = true;
    poseKey = '';
  };
  const monitor = document.querySelector('.monitor');
  $('expand').onclick = () => {
    const d = $('enlarge');
    if (d.open) return d.close();
    d.append(monitor);
    d.showModal();
    $('expand').innerHTML = icon('close');
    $('expand').setAttribute('aria-label', ($('expand').title = 'Close expanded preview'));
  };
  $('enlarge').onclose = () => {
    document.querySelector('main').prepend(monitor);
    $('expand').innerHTML = icon('expand');
    $('expand').setAttribute('aria-label', ($('expand').title = 'Expand preview'));
    $('expand').focus({ preventScroll: true });
  };
  new ResizeObserver(() => {
    dirty = true;
    castFit();
  }).observe($('big'));

  function scenes() {
    return MOVES.map(([name, a, rest, turn = 0, fast]) => {
      let at =
        turn === Math.PI
          ? 'ceiling'
          : turn
            ? 'wall'
            : a === 'hang'
              ? bird
                ? 'ceiling'
                : 'silk'
              : a === 'fall' || a === 'fly' || a === 'glide' || a === 'dive' || a === 'climb'
                ? 'air'
                : 'floor';
      if (pet && a === 'fly' && cfg.horns === 'antlers') name = 'Fly';
      if (bird && a === 'walk' && cfg.gait === 'hop') name = 'Hop';
      return { name, a, d: facing, rest, turn, at, fast, n: FAM().ANIMS[a].frames };
    });
  }
  const HOPY = [0, 0, -4, -9, -12, -13, -10, -5, 0, 0],
    BHOPY = [0, 0, -6, -11, -13, -7, 0, 0];
  function cell(s, f) {
    const key = s.a + f + '/' + s.d + '/' + s.turn;
    if (!film.has(key)) {
      const q = shot(cfg, s.a, f, s.d, s.turn);
      // Do not retain hundreds of large RGBA buffers for a giant.
      if (q.n > 192 && film.size >= 18) film.delete(film.keys().next().value);
      film.set(key, q);
    }
    return film.get(key);
  }
  const elevation = (s, f) => (s.a === 'jump' ? (K ? BHOPY : HOPY)[f] * (cfg.giant || 1) : 0);
  function room(s) {
    let r = null;
    const step = settle ? Math.max(2, Math.floor(s.n / 2)) : 1;
    for (let f = 0; f < s.n; f += step) {
      const q = cell(s, f),
        y = elevation(s, f),
        b = { ...q.b, y0: q.b.y0 + y, y1: q.b.y1 + y };
      if (s.at === 'silk') b.y0 = Math.max(b.y0, b.y1 - (b.x1 - b.x0));
      r = join(r, b);
    }
    return r;
  }
  function fillRange(el) {
    el.style.setProperty('--position', (100 * (el.value - el.min)) / (el.max - el.min) + '%');
  }
  function layout() {
    if (layout.config !== cfg) {
      film.clear();
      layout.config = cfg;
    }
    const list = scenes(),
      w = $('big').clientWidth,
      h = $('big').clientHeight;
    if (!w || !h) return;
    const floor = Math.round(h * 0.78),
      d = dens();
    let mw = 25,
      mh = 24;
    for (const s of list) {
      s.b = room(s);
      const b = s.b;
      mw = Math.max(mw, b.x1 - b.x0);
      // The floor stays put on every grounded move, even during the jump.
      mh = Math.max(mh, s.at === 'floor' ? -b.y0 + Math.max(0, b.y1 - 1) : b.y1 - b.y0);
    }
    const k = times((w - 24) * d, (floor - 8) * d, mw, mh);
    // During slider input, sample the extents. Recheck every frame on release.
    lay = { list, w, h, floor, k };
    poseKey = '';
    const landscapeKey = [w, h, background].join('/');
    if (layout.landscapeKey !== landscapeKey) {
      paintLandscape($('landscape'), w, h, background);
      layout.landscapeKey = landscapeKey;
    }
    if ($('enlarge').open || settle) return;
    const btn = $('poses').firstChild,
      size = Math.min(60, btn.clientHeight - 6, btn.clientWidth * 0.52);
    // Fit the actual thumbnail drawings. A jump's travel should not shrink every thumbnail.
    const bounds = list.map((s) => (s.at === 'silk' ? s.b : cell(s, s.rest).b));
    const scale = times(
      size * d, size * d,
      Math.max(...bounds.map((b) => b.x1 - b.x0)),
      Math.max(...bounds.map((b) => b.y1 - b.y0))
    );
    list.forEach((s, i) => {
      const b = $('poses').children[i],
        p = sized(b.firstChild, size, size),
        q = cell(s, s.rest);
      b.lastChild.textContent = s.name;
      const box = bounds[i];
      stamp(p, q, p.W / 2 - (scale * (box.x0 + box.x1)) / 2, p.H / 2 - (scale * (box.y0 + box.y1)) / 2, scale);
      p.show();
    });
  }
  function drawMoves(dt) {
    if (dirty || !lay) layout();
    if (!lay) return;
    const { list, w, h, floor, k } = lay,
      s = list[pose],
      A = FAM().ANIMS[s.a];
    const go = ['walk', 'run', 'crawl'].includes(s.a);
    const fps =
      bird && s.a === 'fly'
        ? PF.flapRate(cfg)
        : !go
          ? A.fps
          : bird
            ? PF.birdCadence(cfg, hero.speeds.walk)
            : pet
              ? PF.animalCadence(cfg, hero.speeds[s.a], s.a === 'run')
              : bug
                ? PF.critterCadence(cfg, hero.speeds[s.fast || 'walk'])
                : PF.cadence(cfg, s.a, hero.speeds[s.a]);
    const hold = s.a === 'jump' ? 3 : s.a === 'throw' ? 8 : 0;
    if (!paused) ph = (ph + dt * fps * Number($('speed').value)) % (s.n + hold);
    const t = Math.floor(ph),
      f = Math.min(t, s.n - 1);
    if (poseKey === s.name + t) return;
    bigCv.setAttribute('aria-label', cfg.name + ' · ' + s.name);
    poseKey = s.name + t;
    seek.value = f;
    fillRange(seek);
    $('counter').textContent = f + 1 + ' / ' + s.n;
    const p = sized(bigCv, w, h),
      W = p.W,
      H = p.H,
      b = s.b,
      snow = inkOf('#eceafa');
    const q = (currentShot = cell(s, f));
    let X = W / 2 - (k * (b.x0 + b.x1)) / 2,
      Y = floor * dens() + elevation(s, f) * k;
    if (s.at === 'floor') {
      if (background !== 2) {
        const shade = background ? 0x88463329 : 0x88ca9974;
        const rx = Math.round(
          Math.min(W * 0.33, (b.x1 - b.x0) * k * 0.45) * (1 + (elevation(s, f) / Math.max(1, b.y1 - b.y0)) * 0.45)
        );
        const ry = Math.max(2, Math.round(rx * 0.105));
        for (let j = -ry; j <= ry; j++) {
          const span = Math.round((Math.sqrt(1 - (j / ry) ** 2) * rx) / k) * k;
          bar(p, W / 2 - span, floor * dens() + j, span * 2, 1, shade);
        }
      }
      Y -= Math.max(0, b.y1 - 1) * k;
    }
    if (s.at === 'air') Y = H * 0.48 - (k * (b.y0 + b.y1)) / 2;
    if (s.at === 'ceiling') {
      Y = H * 0.22 - k * b.y0;
      bar(p, W * 0.32, H * 0.22 - k, W * 0.36, k, snow);
    }
    if (s.at === 'wall') {
      X = W * 0.5 - (k * b.x1) / 2;
      Y = H * 0.52 - (k * (b.y0 + b.y1)) / 2;
      bar(p, X + b.x1 * k, H * 0.15, k, H * 0.7, snow);
    }
    if (s.at === 'silk') {
      Y = H * 0.55 - (k * (b.y0 + b.y1)) / 2;
      const a = new Uint32Array(q.img.data.buffer),
        top = q.b.y0 + q.y;
      let x = 0;
      while (x < q.n && !a[top * q.n + x]) x++;
      bar(p, Math.round(X - q.x * k) + x * k, 0, Math.max(1, k), Math.max(0, Y + (top - q.y) * k), snow);
    }
    if (s.a === 'throw' && t >= 3) {
      const m = PF.measure(cfg),
        e = (t - 3) / A.fps,
        z = cfg.giant;
      const o = { img: new ImageData(PF.renderThing(cfg, (t - 3) % 8), C, C), n: C, x: C / 2, y: C / 2 };
      stamp(
        p,
        o,
        X + facing * ((m.arm * 0.9 + 1) * z + e * 185) * k,
        Y + (-(m.leg + m.torso + m.arm * 0.4) * z - e * 95 + e * e * 230) * k,
        k
      );
    }
    stamp(p, q, X, Y, k);
    p.show();
  }
  const tallOf = (c) => Math.max(-shot(c, 'walk', 0).b.y0, -shot(c, 'idle', 0).b.y0);

  // ---------------------------------------------------------------- options
  const TABS = [
    {
      Body: [['size'], ['skin', 'Skin', 'sw'], ['pace'], ['walk', 'Walk', 'body'], ['outline', 'Outline', 'body']],
      Head: [
        ['mood', 'Expression', 'head'],
        ['hair', 'Hair', 'head'],
        ['hairColor', 'Hair colour', 'col'],
        ['hat', 'Hat', 'hat'],
        ['hatColor', 'Hat colour', 'col'],
        ['beard', 'Beard', 'head'],
        ['eyes', 'Eyes', 'head'],
        ['nose', 'Nose', 'head'],
        ['ears', 'Ears', 'head']
      ],
      Clothes: [
        ['top', 'Top', 'mid'],
        ['topColor', 'Top colour', 'col'],
        ['trimColor', 'Second colour', 'col'],
        ['legs', 'Legs', 'low'],
        ['legsColor', 'Legs colour', 'col'],
        ['shoes', 'Shoes', 'low'],
        ['shoesColor', 'Shoe colour', 'col'],
        ['neck', 'Round the neck', 'mid'],
        ['neckColor', 'Scarf colour', 'col'],
        ['hands', 'Hands', 'mid'],
        ['handsColor', 'Mitten colour', 'col']
      ],
      Extras: [
        ['throws', 'Throws', 'thing'],
        ['back', 'On the back', 'body'],
        ['hand', 'In the hand', 'body']
      ]
    },
    {
      Body: [['size'], ['pace'], ['plan', 'Built like', 'bug']],
      Face: [
        ['eyes', 'Eyes', 'bug'],
        ['mood', 'Mood', 'bug'],
        ['feelers', 'Feelers', 'bug']
      ],
      Colours: [
        ['pattern', 'Pattern', 'bug'],
        ['color', 'Main colour', 'col'],
        ['accent', 'Second colour', 'col'],
        ['limbColor', 'Leg colour', 'col']
      ],
      Extras: [
        ['wings', 'Wings', 'bug'],
        ['hat', 'Hat', 'bug'],
        ['outline', 'Outline', 'bug']
      ]
    },
    {
      Body: [['size'], ['pace'], ['tail', 'Tail', 'pet']],
      Head: [
        ['skull'],
        ['ears', 'Ears', 'face'],
        ['horns', 'Horns', 'face'],
        ['face', 'Face', 'face'],
        ['eyes', 'Eyes', 'face'],
        ['nose', 'Nose', 'face']
      ],
      Coat: [
        ['pattern', 'Pattern', 'pet'],
        ['color', 'Main colour', 'fur'],
        ['accent', 'Second colour', 'fur']
      ],
      Extras: [
        ['collar', 'Collar', 'col'],
        ['outline', 'Outline', 'pet']
      ]
    },
    {
      Body: [['size'], ['pace'], ['tail', 'Tail', 'pet'], ['gait', 'Gets about', 'pet']],
      Head: [
        ['skull'],
        ['beak', 'Beak', 'face'],
        ['top', 'On top', 'face'],
        ['face', 'Face', 'face'],
        ['eyes', 'Eyes', 'face']
      ],
      Wings: [['span'], ['wings', 'Wings', 'pet'], ['wingColor', 'Wing colour', 'fur']],
      Colours: [
        ['pattern', 'Pattern', 'pet'],
        ['color', 'Main colour', 'fur'],
        ['accent', 'Second colour', 'fur'],
        ['beakColor', 'Beak colour', 'col'],
        ['legColor', 'Leg colour', 'col']
      ],
      Extras: [['outline', 'Outline', 'pet']]
    },
    {
      Body: [
        ['size'],
        ['skin', 'Skin', 'sw'],
        ['pace'],
        ['fur', 'Fur', 'body'],
        ['arms', 'Arms', 'body'],
        ['tail', 'Tail', 'body'],
        ['walk', 'Walk', 'body'],
        ['outline', 'Outline', 'body']
      ],
      Head: [
        ['mood', 'Expression', 'head'],
        ['eyes', 'Eyes', 'head'],
        ['antennae', 'On top', 'head'],
        ['tipColor', 'Antenna tip colour', 'col'],
        ['mouth', 'Mouth', 'head'],
        ['nose', 'Nose', 'head'],
        ['ears', 'Ears', 'head'],
        ['hairColor', 'Fur colour', 'col'],
        ['hat', 'Hat', 'hat'],
        ['hatColor', 'Hat colour', 'col']
      ],
      Clothes: null,
      Extras: [
        ['back', 'On the back', 'body'],
        ['throws', 'Throws', 'thing'],
        ['hand', 'In the hand', 'body']
      ]
    }
  ];
  TABS[4].Clothes = TABS[0].Clothes;
  const tabIcons = { Face: 'Head', Coat: 'Clothes', Colours: 'palette' };
  const buildTabs = () =>
    ($('tabs').innerHTML = Object.keys(TABS[SL()])
      .map(
        (t) =>
          `<button role="tab" id="tab-${t}" data-t="${t}" aria-controls="panel">${icon(tabIcons[t] || t)}${t}</button>`
      )
      .join(''));
  $('tabs').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) {
      tab = b.dataset.t;
      buildPanel();
    }
  };
  $('tabs').onkeydown = (e) => {
    const k = Object.keys(TABS[SL()]),
      d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (d) {
      tab = k[(k.indexOf(tab) + d + k.length) % k.length];
      buildPanel();
      $('tab-' + tab).focus();
      e.preventDefault();
      e.stopPropagation();
    }
  };
  function buildPanel() {
    $('panel').scrollTop = 0;
    for (const b of $('tabs').children) {
      const on = b.dataset.t === tab;
      b.setAttribute('aria-selected', on);
      b.tabIndex = on ? 0 : -1;
    }
    $('panel').setAttribute('aria-labelledby', 'tab-' + tab);
    $('panel').innerHTML = TABS[SL()][tab]
      .map(([k, title, kind]) => {
        const S = {
          span: [['span', 'Wingspan', 'short', 'wide']],
          skull: bird
            ? [
                ['head', 'Head size', 'small', 'big'],
                ['bill', 'Beak length', 'short', 'long']
              ]
            : [
                ['head', 'Head size', 'small', 'big'],
                ['snout', 'Snout', 'flat', 'long']
              ],
          size: alien
            ? [
                ['giant', 'Size', 'normal', 'giant'],
                ['tall', 'Height', 'short', 'tall'],
                ['wide', 'Width', 'thin', 'fat'],
                ['head', 'Head size', 'small', 'big'],
                ['brain', 'Brain', 'none', 'huge']
              ]
            : bird
              ? [
                  ['size', 'Size', 'small', 'big'],
                  ['length', 'Body length', 'short', 'long'],
                  ['belly', 'Belly', 'slim', 'round'],
                  ['legs', 'Leg length', 'short', 'long'],
                  ['neck', 'Neck', 'short', 'long'],
                  ['stance', 'Posture', 'level', 'upright']
                ]
              : pet
                ? [
                    ['size', 'Size', 'small', 'big'],
                    ['length', 'Body length', 'short', 'long'],
                    ['belly', 'Belly', 'slim', 'round'],
                    ['legs', 'Leg length', 'short', 'long'],
                    ['neck', 'Neck', 'short', 'long'],
                    ['arch', 'Back', 'straight', 'arched']
                  ]
                : bug
                  ? [
                      ['size', 'Size', 'tiny', 'big'],
                      ['round', 'Belly', 'slim', 'round'],
                      ['legs', 'Leg length', 'short', 'long']
                    ]
                  : [
                      ['giant', 'Size', 'normal', 'giant'],
                      ['tall', 'Height', 'tiny', 'tall'],
                      ['wide', 'Width', 'thin', 'round'],
                      ['head', 'Head size', 'small', 'big']
                    ],
          pace: [
            ['pace', 'Walking pace', 'slow', 'brisk'],
            ['rush', 'Run speed', 'slow', 'frantic']
          ]
        }[k];
        if (S)
          return `<div class="sl">${S.map(([s, n, lo, hi]) => `<div><label for="s-${s}">${n}<output></output></label><input type="range" id="s-${s}" data-k="${s}" min="${range()[s][0]}" max="${range()[s][1]}" step="0.01"><span><i>${lo}</i><i>${hi}</i></span></div>`).join('')}</div>`;
        const set =
          kind === 'fur'
            ? FAM().FUR
            : k === 'hairColor'
              ? PF.COLORS.hair
              : k === 'skin'
                ? PF.COLORS.skin
                : PF.COLORS.cloth;
        const custom = (kind === 'col' && k !== 'collar') || kind === 'fur';
        const picker = custom
          ? `<label class="custom" title="Custom colour"><input type="color" data-k="${k}" aria-label="Custom ${title.toLowerCase()}"><i>+</i></label>`
          : '';
        return `<fieldset><legend>${title}</legend><div class="opts">${opts()
          [k].map((v) => {
            const inp = `<input type="radio" name="${k}" value="${v}" aria-label="${title}: ${label(k, v)}">`;
            return kind === 'col' || kind === 'sw' || kind === 'fur'
              ? `<label class="sw" title="${label(k, v)}">${inp}<i style="background:${set[v] || 'linear-gradient(135deg,var(--line) 46%,var(--red) 46% 54%,var(--line) 54%)'}"></i></label>`
              : `<label class="pic${/body|bug|pet/.test(kind) ? ' big' : ''}">${inp}<canvas data-kind="${kind}"></canvas><span>${label(k, v)}</span></label>`;
          })
          .join('')}${picker}</div></fieldset>`;
      })
      .join('');
    stale = true;
  }
  let dragged = -1e4,
    stale = false,
    settle = false; // while a slider moves, the small pictures wait for a pause
  $('panel').addEventListener('input', (e) => {
    const t = e.target;
    if (t.type === 'range') {
      dragged = performance.now();
      settle = true;
      fillRange(t);
      t.previousElementSibling.querySelector('output').textContent = (+t.value).toFixed(2);
      set({ ...cfg, [t.dataset.k]: +t.value }, t.dataset.k);
    } else if (t.type === 'color') set({ ...cfg, [t.dataset.k]: t.value }, t.dataset.k);
    else if (t.type === 'radio') set({ ...cfg, [t.name]: t.value });
  });
  function drawPanel() {
    const m = K ? null : PF.measure(cfg),
      ll = bug && $('panel').querySelector('label[for=s-legs]');
    if (ll) ll.firstChild.nodeValue = cfg.plan === 'caterpillar' ? 'Body length' : 'Leg length';
    for (const r of $('panel').querySelectorAll('input[type=range]')) {
      const value = cfg[r.dataset.k];
      if (+r.value !== value) r.value = value;
      r.previousElementSibling.querySelector('output').textContent = Number(value).toFixed(2);
      fillRange(r);
    }
    for (const set of $('panel').querySelectorAll('fieldset')) {
      const pics = [];
      let room = null;
      for (const i of set.querySelectorAll('input')) {
        if (i.type === 'color') {
          const k = i.dataset.k,
            value = cfg[k];
          const palette =
            k === 'hairColor'
              ? PF.COLORS.hair
              : (pet || bird) && ['color', 'accent', 'wingColor'].includes(k)
                ? FAM().FUR
                : PF.COLORS.cloth;
          i.value = palette[value] || value;
          const selected = value.startsWith('#');
          i.nextElementSibling.style.background = selected ? value : '';
          i.nextElementSibling.textContent = selected ? '' : '+';
          i.parentElement.classList.toggle('selected', selected);
          continue;
        }
        const v = i.value,
          k = i.name;
        i.checked = cfg[k] === v;
        const cv = i.nextElementSibling;
        if (cv.tagName !== 'CANVAS') continue;
        const c = { ...cfg, [k]: v, ...(!K ? { giant: 1 } : {}) },
          kind = cv.dataset.kind;
        let q, b;
        if (kind === 'thing') {
          q = { img: new ImageData(PF.renderThing(c), C, C), n: C, x: C / 2, y: C / 2 };
          b = { x0: -11, x1: 11, y0: -11, y1: 11 };
        } else if (K) {
          q = shot(
            c,
            bug && k === 'wings' && v !== 'none'
              ? 'fly'
              : bird && k === 'wings'
                ? 'glide'
                : k === 'gait'
                  ? 'walk'
                  : 'idle',
            k === 'gait' ? 3 : 0,
            k === 'tail' ? -1 : 1
          );
          b = q.b;
          if (kind === 'face' && bird) {
            const h = PF.birdHead(cfg),
              M = PF.measureBird(cfg),
              R = Math.max(9, M.R * 1.35 + M.bk * 0.5 + 1),
              up = k === 'top' ? M.z * 4 : 0;
            b = { x0: h.x - R + M.bk * 0.4, x1: h.x + R + M.bk * 0.4, y0: h.y - R - up, y1: h.y + R - up * 0.3 };
          } else if (kind === 'face') {
            const h = PF.animalHead(cfg),
              M = PF.measureAnimal(cfg),
              R = Math.max(10, M.R * 1.7 + M.sn * 0.35 + 2),
              up = k === 'horns' ? M.z * 9 : k === 'ears' ? M.z * 3 : 0;
            b = { x0: h.x - R + M.sn * 0.35, x1: h.x + R + M.sn * 0.35, y0: h.y - R - up, y1: h.y + R - up * 0.3 };
          }
        } else {
          if (k === 'ears' && cfg.hat !== 'none') c.hat = 'none';
          if (k === 'hair' && cfg.hat !== 'crown') c.hat = 'none';
          q = shot(c, k === 'walk' ? 'walk' : 'idle', k === 'walk' ? 3 : kind === 'head' && k !== 'nose' ? 16 : 0);
          const hy = -m.leg - m.torso - m.R * 0.8,
            at =
              kind === 'head' ? hy - 14 : kind === 'hat' ? hy - 25 : kind === 'mid' ? -m.leg - m.torso * 0.5 - 16 : -29;
          b = kind === 'body' ? q.b : { x0: -14, x1: 15, y0: Math.round(at), y1: Math.round(at) + 29 };
        }
        pics.push([cv, q]);
        room = join(room, b);
      }
      for (const [cv, q] of pics) {
        const w = /body|bug|pet/.test(cv.dataset.kind) ? 72 : 62,
          p = sized(cv, w, w),
          W = p.W,
          edge = /body|bug|pet/.test(cv.dataset.kind) ? 3 : 0,
          k = times(W, W, room.x1 - room.x0 + edge, room.y1 - room.y0 + edge);
        stamp(p, q, W / 2 - (k * (room.x0 + room.x1)) / 2, W / 2 - (k * (room.y0 + room.y1)) / 2, k);
        p.show();
      }
    }
  }

  // ---------------------------------------------------------------- playground
  const cv = $('play'),
    cx = cv.getContext('2d');
  let S = 2,
    VW = 200,
    VH = 160,
    pal,
    art,
    night;
  const LAND = [
      [-60, 360],
      [428, 900]
    ],
    PLAT = [
      [372, -12, 44],
      [130, -42, 62],
      [222, -80, 54],
      [300, -40, 40],
      [640, -88, 62],
      [726, -48, 50]
    ],
    TUN = [548, 626, -46, -33],
    EDGE = [-34, 874];
  const hash = (n) => {
    n = Math.sin(n * 127.1) * 43758.5;
    return n - Math.floor(n);
  };
  const layer = (w, h, f) => {
    const k = document.createElement('canvas');
    k.width = w;
    k.height = h;
    f(k.getContext('2d'), w, h);
    return k;
  };
  function build() {
    night = background === 1;
    pal = night
      ? {
          sky: '#33235c',
          glow: '#3f2d6e',
          sun: '#f6ecd0',
          far: '#453378',
          mid: '#56438f',
          tree: '#2b1c50',
          tsnow: '#a79bd8',
          snow: '#e6e0fb',
          shade: '#a99dd9',
          earth: '#180f2b',
          stone: '#2c1f4a',
          wood: '#8d3248',
          flake: '#e6e0fb'
        }
      : {
          snow: '#fffef6',
          shade: '#afd7f3',
          earth: '#394560',
          stone: '#515e7c',
          wood: '#b8423f',
          sun: '#ffe084',
          flake: '#fffdf5'
        };
    art = {
      land: layer(960, 110, (g) => {
        g.translate(60, 50);
        const blk = (x0, x1, y, h) => {
          for (let x = x0; x < x1; x++) {
            const e = Math.min(x - x0, x1 - 1 - x);
            g.fillStyle = pal.earth;
            if (e > 0) g.fillRect(x, y, 1, h === 60 ? 60 : h - (e < 4 ? 4 - e : Math.floor(hash(x >> 2) * 3)));
            const d = 5 + Math.floor(hash((x >> 2) + x0) * 5);
            g.fillStyle = pal.shade;
            g.fillRect(x, y, 1, d);
            g.fillStyle = pal.snow;
            g.fillRect(x, y - (e > 1 ? 1 : 0), 1, d - 2 + (e > 1 ? 1 : 0));
          }
          for (let i = 0; i < ((x1 - x0) * h) / 260; i++) {
            g.fillStyle = pal.stone;
            const X = x0 + 5 + Math.floor(hash(i * 3 + x0) * (x1 - x0 - 14)),
              Y = y + 13 + Math.floor(hash(i * 7 + x0) * (h - 18));
            if (Y < y + h - 5) g.fillRect(X, Y, 3 + Math.floor(hash(i) * 4), 2);
          }
        };
        for (const [a, b] of LAND) blk(a, b, 0, 60);
      }),
      plats: [...PLAT, [TUN[0], TUN[2], TUN[1] - TUN[0]]].map(([x, y, w]) =>
        layer(w, 20, (g) => {
          for (let i = 0; i < w; i++) {
            const e = Math.min(i, w - 1 - i);
            g.fillStyle = pal.earth;
            g.fillRect(i, 1, 1, e < 5 ? 9 + e : 14 + Math.floor(hash((i >> 1) + x) * 4));
            const d = 4 + Math.floor(hash((i >> 2) + x) * 4);
            g.fillStyle = pal.shade;
            g.fillRect(i, 1, 1, d + 1);
            g.fillStyle = pal.snow;
            g.fillRect(i, e > 1 ? 0 : 1, 1, d);
          }
        })
      ),
      cabin: layer(64, 60, (g) => {
        const R = (c, x, y, w, h) => {
          g.fillStyle = c;
          g.fillRect(x, y, w, h);
        };
        R(pal.wood, 8, 26, 46, 34);
        for (let i = 12; i < 54; i += 6) R(night ? '#742639' : '#a23635', i, 26, 1, 34);
        R(pal.earth, 42, 6, 7, 14);
        R(pal.snow, 41, 4, 9, 4);
        for (let j = 0; j < 20; j++) {
          const q = 4 + j * 1.35;
          R(j < 15 ? pal.snow : pal.shade, Math.round(31 - q), 8 + j, Math.round(q * 2), 1);
        }
        R(pal.snow, 14, 34, 14, 14);
        R(night ? '#f7c948' : '#8fc9d6', 16, 36, 10, 10);
        R(pal.snow, 20, 36, 2, 10);
        R(pal.snow, 16, 40, 10, 2);
        R(pal.earth, 37, 38, 11, 22);
        R(pal.sun, 45, 48, 1, 2);
      })
    };
  }
  const sz = new ResizeObserver(() => {
    const r = cv.parentNode.getBoundingClientRect();
    if (!r.width) return;
    S = Math.max(1, Math.min(r.width < 560 ? 2 : 3, Math.floor((r.height - 88) / Math.max(130, hero.height + 32))));
    VW = Math.ceil(r.width / S);
    VH = Math.ceil(r.height / S);
    cv.width = VW;
    cv.height = VH;
    cv.style.width = VW * S + 'px';
    cv.style.height = VH * S + 'px';
    build();
    art.sky = document.createElement('canvas');
    const floor = VH - Math.round(88 / S);
    paintLandscape(art.sky, VW + 120, Math.round(floor / 0.78), background === 1 ? 1 : 0, 1);
  });
  sz.observe(document.querySelector('.stage'));

  const me = { x: 72, y: 0, vx: 0, vy: 0, on: true, floor: 0, duck: false, hurt: false, hang: false },
    keys = { l: 0, r: 0, j: 0, c: 0, s: 0 };
  let camX = 0,
    camY = 0,
    run = false,
    mad = false,
    jumpBuffer = 0,
    grace = 0;
  const flakes = Array.from({ length: 46 }, (_, i) => ({
    x: hash(i) * 600,
    y: hash(i + 50) * 300,
    v: 9 + hash(i + 90) * 13,
    s: hash(i + 7) > 0.75 ? 2 : 1
  }));
  // Preserve a brief tap between animation frames and tolerate jumping just past a ledge.
  function press(k) {
    keys[k] = 1;
    if (k === 'j') jumpBuffer = 0.12;
  }
  const drop = () => {
    grace = jumpBuffer = 0;
    me.y = Math.min(me.floor, 0) - VH - 70;
    me.vy = 80;
    me.on = false;
  };

  // two neighbours who do not take a snowball lying down
  const folk = [
    ['elf', 'santa', 262],
    ['zombie', 'skeleton', 722]
  ].map(([a, b, x], i) => ({
    a,
    b,
    home: x,
    x,
    y: 0,
    vx: 0,
    vy: 0,
    on: true,
    hurt: false,
    mood: 0,
    cool: 0,
    t: i * 3,
    hero: new PF.Actor(PF.presets[a], { dir: -1 })
  }));
  let things = [];
  const launch = (w, o) =>
    (w.hero.onThrow = (s) => {
      const t = new PF.Thing(s, o.x, o.y);
      t.by = o;
      things.push(t);
      if (things.length > 14) things.shift();
    });
  for (const n of folk) launch(n, n);
  const toss = () => (bird ? hero.call(1.3) : pet ? hero.sit(1.6) : bug ? hero.flip(1.6) : hero.throw());
  function bonk(o, dir) {
    if (o.hero?.flip || (o === me && K)) {
      (o.hero || hero).flip(2);
      o.vy = -130;
      o.vx = dir * 40;
      if (o === me) {
        o.on = false;
        o.hurt = true;
      }
      return;
    }
    o.vy = -215;
    o.vx = dir * 70;
    o.on = false;
    o.hurt = true;
  }
  // wildlife
  const wild = [
    ['ladybird', 0.62, 'walk', 104, 0, 24],
    ['bee', 0.6, 'fly', 150, -84, 44],
    ['spider', 0.62, 'hang', 249, -30, 0],
    ['ant', 0.6, 'walk', 160, -42, 20],
    ['caterpillar', 0.7, 'walk', 670, -88, 16],
    ['butterfly', 0.7, 'fly', 800, -58, 46],
    ['spider', 0.75, 'walk', 850, 0, 24]
  ].map(([k, size, how, home, y, span], i) => ({
    how,
    home,
    base: y,
    span,
    x: home,
    y,
    vx: 0,
    vy: 0,
    t: i * 2.3,
    hero: new PF.Critter(
      {
        ...PF.critters[k],
        size,
        ...(i === 6 ? { color: 'teal', accent: 'lime', pattern: 'stripes', mood: 'sweet', eyes: 'googly' } : {})
      },
      { time: i }
    )
  }));
  function nature(dt) {
    for (const b of wild) {
      const h = b.hero,
        ox = b.x;
      b.t += dt;
      if (h.flipped) {
        const f = b.how === 'walk' ? b.base : 0;
        b.vy += 520 * dt;
        b.y += b.vy * dt;
        b.x += b.vx * dt;
        if (b.y >= f) {
          b.y = f;
          b.vy = b.vx = 0;
        }
        h.update(dt, { grounded: b.y === f });
        continue;
      }
      if (b.how === 'walk') {
        const go = b.t % 6 < 3.2 && !calm,
          aim = b.home + Math.sin(Math.floor(b.t / 6) * 2.1 + b.home) * b.span;
        b.vx = go && Math.abs(aim - b.x) > 2 ? Math.sign(aim - b.x) * h.speeds.walk : 0;
        b.x += b.vx * dt;
        b.y += (b.base - b.y) * Math.min(1, dt * 4);
        h.update(dt, { vx: b.vx });
      } else {
        const k = Math.min(1, dt * 2),
          tx = b.home + Math.sin(b.t * 0.6) * b.span,
          ty = b.how === 'fly' ? b.base + Math.sin(b.t * 1.7) * 8 : b.base - 14 + Math.sin(b.t * 0.8) * 13;
        b.x += (tx - b.x) * k;
        b.y += (ty - b.y) * k;
        h.update(dt, {
          vx: b.how === 'fly' ? (b.x - ox) / dt : 0,
          grounded: false,
          flying: true,
          hanging: b.how === 'hang'
        });
      }
      b.vy = 0;
      if (
        !bug &&
        !me.on &&
        me.vy > 60 &&
        Math.abs(me.x - b.x) < h.width / 2 + 6 &&
        Math.abs(me.y - (b.y - h.height * 0.8)) < 7
      ) {
        h.flip(2.6);
        b.vy = 0;
        me.vy = -190;
      } // boing
    }
  }
  function others(dt) {
    nature(dt);
    for (const n of folk) {
      n.t += dt;
      n.mood = Math.max(0, n.mood - dt);
      n.cool -= dt;
      const dx = me.x - n.x,
        near = Math.abs(dx) < 230 && Math.abs(me.y - n.y) < 70,
        s = n.hero.speeds;
      if (n.on) {
        if (n.mood && near) {
          n.vx = Math.abs(dx) > 120 ? Math.sign(dx) * s.run * 0.6 : 0;
          if (!n.vx) n.hero.dir = Math.sign(dx) || 1;
          if (n.cool < 0 && Math.abs(dx) < 150 && !me.hurt) {
            n.hero.dir = Math.sign(dx) || 1;
            if (n.hero.throw()) n.cool = 1.5;
          }
        } else {
          const aim = n.home + Math.sin(Math.floor(n.t / 5) * 2.4) * 34;
          n.vx = calm || n.t % 5 < 2.6 || Math.abs(aim - n.x) < 3 ? 0 : Math.sign(aim - n.x) * s.walk;
        }
      }
      n.vy += 640 * dt;
      n.x = Math.max(n.home - 70, Math.min(n.home + 75, n.x + n.vx * dt));
      n.y += n.vy * dt;
      if (n.y >= 0) {
        if (n.hurt) {
          n.hurt = false;
          n.mood = 6;
          n.cool = 0.6;
        }
        n.y = 0;
        n.vy = 0;
        n.on = true;
      }
      n.hero.update(dt, { vx: n.vx, vy: n.on ? 0 : n.vy, grounded: n.on, agitated: n.mood > 0, tumble: n.hurt });
    }
    for (const t of things) {
      let floor = Infinity;
      for (const [a, b] of LAND) if (t.x > a && t.x < b && t.y < 4) floor = 0;
      for (const [x, y, w] of [...PLAT, [TUN[0], TUN[2], TUN[1] - TUN[0]]])
        if (t.x > x && t.x < x + w && t.y <= y) floor = Math.min(floor, y);
      t.update(dt, { floor });
      if (t.y > 160) t.done = true;
      if (t.burst >= 0) continue;
      if (t.x > TUN[0] && t.x < TUN[1] && t.y > TUN[2] + 2 && t.y < TUN[3]) t.hit();
      const pest = wild.find(
        (b) =>
          !b.hero.flipped &&
          Math.abs(t.x - b.x) < b.hero.width / 2 + 5 &&
          t.y > b.y - b.hero.height - 4 &&
          t.y < b.y + 3
      );
      if (pest && t.bounces < 2) {
        t.hit();
        bonk(pest, Math.sign(t.vx) || 1);
        continue;
      }
      for (const o of [me, ...folk]) {
        const h = o === me ? hero : o.hero;
        if (t.by === o || o.hurt || t.bounces > 1) continue;
        if (
          Math.abs(t.x - o.x) < h.width / 2 + 5 &&
          t.y > o.y - (h.crouched ? h.crouchHeight : h.height) &&
          t.y < o.y
        ) {
          t.hit();
          if (K || !(o === me && me.duck)) bonk(o, Math.sign(t.vx) || 1);
          break;
        }
      }
    }
    things = things.filter((t) => !t.done);
  }
  const tall = {};
  function step(dt) {
    grace = me.on ? 0.09 : Math.max(0, grace - dt);
    jumpBuffer = Math.max(0, jumpBuffer - dt);
    const inside = me.x > TUN[0] - 6 && me.x < TUN[1] + 6 && me.y > TUN[3],
      v = hero.speeds;
    if (pet && tall.c !== cfg) {
      tall.c = cfg;
      tall.v = tallOf(cfg);
    }
    const small = pet && tall.v < 31;
    me.duck = bug || bird || small || !!keys.c || (inside && me.duck);
    if (pet) hero.low = !!keys.c || (inside && !small);
    if (bird) hero.low = !!keys.c;
    const lying = K && hero.flipped > 0,
      wings = (bug || bird) && hero.canFly;
    me.hang = bug && !!keys.c && !lying; // no standing up under the ice
    let speed = run || keys.s || mad ? v.run : v.walk;
    if (wings && !me.on) speed = v.fly;
    if (me.on && pet && hero.low) speed = v.walk * 0.55;
    if (me.on && !K && me.duck) speed = v.crawl * (mad ? 1.8 : 1);
    if (me.hang) speed *= 0.4;
    if (lying) speed = 0;
    const want = (keys.r - keys.l) * speed;
    if (!me.hurt) me.vx += (want - me.vx) * Math.min(1, dt * (me.on ? 16 : 7));
    if (Math.abs(me.vx) < 3 && !want) me.vx = 0;
    if ((jumpBuffer > 0 || (wings && keys.j)) && grace > 0 && !inside && !lying && !me.hurt) {
      me.vy = [-272, -248, -262, -190][K];
      me.on = false;
      grace = jumpBuffer = 0;
    }
    const oy = me.y,
      ox = me.x;
    me.vy = Math.min(me.vy + 640 * dt, wings && !lying ? (bird ? (keys.c ? 300 : 75) : 130) : 330);
    if (wings && keys.j && !me.on && !lying) me.vy = me.y > -170 ? Math.max(me.vy - 1500 * dt, -105) : 0;
    if (me.hang) {
      me.vy = me.y > me.floor - 58 ? -62 : 0;
      me.on = false;
    }
    me.x = Math.max(EDGE[0], Math.min(EDGE[1], me.x + me.vx * dt));
    if (!me.duck && me.y > TUN[2] + 1 && me.x > TUN[0] - 6 && me.x < TUN[1] + 6) {
      me.x = ox <= TUN[0] - 6 ? TUN[0] - 6 : ox >= TUN[1] + 6 ? TUN[1] + 6 : me.x;
      if (me.on) me.vx = 0;
    }
    me.y += me.vy * dt;
    let floor = null;
    if (me.vy >= 0) {
      for (const [a, b] of LAND) if (me.x > a - 3 && me.x < b + 3 && oy <= 0.5 && me.y >= 0) floor = 0;
      for (const [x, y, w] of [...PLAT, [TUN[0], TUN[2], TUN[1] - TUN[0]]])
        if (me.x > x - 3 && me.x < x + w + 3 && oy <= y + 0.5 && me.y >= y && (floor === null || y < floor)) floor = y;
    }
    me.on = floor !== null && !me.hang;
    if (me.on) {
      me.hurt = false;
      me.y = floor;
      me.vy = 0;
      me.floor = floor;
    }
    if (me.y > 0 && !me.on)
      for (const [a, b] of LAND) {
        if (me.x > a - 5 && me.x < b + 5) me.x = a === 428 ? a - 5 : b + 5;
      }
    if (me.y > 150) {
      me.x = me.x < 394 ? 336 : 452;
      me.floor = 0;
      drop();
    }
    hero.update(dt, {
      vx: me.vx,
      vy: me.on ? 0 : me.vy,
      grounded: me.on,
      crouch: me.duck,
      agitated: mad,
      tumble: me.hurt || undefined,
      flying: wings,
      hanging: me.hang
    });
    others(dt);
    const tx = Math.max(-58, Math.min(898 - VW, me.x - VW / 2));
    camX += (tx - camX) * Math.min(1, dt * 6);
    const ty = Math.min(0, me.floor + 26, Math.max(-170, me.y) - hero.height + VH - 120 / S);
    camY += (ty - camY) * Math.min(1, dt * 4);
  }
  function scene(t) {
    const g = cx,
      gy = VH - Math.round(88 / S) - Math.round(camY),
      X = Math.round(camX);
    g.imageSmoothingEnabled = false;
    const offset = Math.round((camX + 60) * 0.12);
    const skyY = Math.round(-camY * 0.25);
    g.fillStyle = pal.shade;
    g.fillRect(0, 0, VW, VH);
    g.drawImage(art.sky, -offset, skyY);
    if (skyY > 0) g.drawImage(art.sky, 0, 0, art.sky.width, 1, -offset, 0, art.sky.width, skyY);
    g.drawImage(art.cabin, 478 - X, gy - 59);
    g.drawImage(art.land, -60 - X, gy - 50);
    g.fillStyle = pal.earth;
    for (const [a, b] of LAND) g.fillRect(a - X + 1, gy + 58, b - a - 2, 60);
    g.fillStyle = pal.stone;
    g.fillRect(TUN[0] + 5 - X, gy + TUN[3], TUN[1] - TUN[0] - 10, -TUN[3]);
    g.fillStyle = pal.earth;
    g.fillRect(TUN[0] + 9 - X, gy + TUN[2] + 8, TUN[1] - TUN[0] - 18, -TUN[2] - 8);
    PLAT.forEach(([x, y], i) => g.drawImage(art.plats[i], x - X, gy + y));
    if (me.y > -90) {
      const f = me.on ? me.y : me.floor,
        over = LAND.some(([a, b]) => me.x > a && me.x < b) || f < 0;
      if (over && me.y <= f) {
        const w = Math.max(3, Math.round(hero.width * 0.8 - (f - me.y) * 0.08));
        g.fillStyle = pal.shade;
        g.fillRect(Math.round(me.x) - X - w, gy + f + 1, w * 2, 2);
      }
    }
    for (const b of wild) b.hero.draw(g, Math.round(b.x) - X, gy + Math.round(b.y) + 1, { thread: b.y + 68 });
    for (const n of folk) {
      if (n.y > -60) {
        const w = Math.max(3, Math.round(n.hero.width * 0.8 + n.y * 0.08));
        g.fillStyle = pal.shade;
        g.fillRect(Math.round(n.x) - X - w, gy + 1, w * 2, 2);
      }
      n.hero.draw(g, Math.round(n.x) - X, gy + Math.round(n.y) + 1);
    }
    hero.draw(g, Math.round(me.x) - X, gy + Math.round(me.y) + 1, { thread: gy + me.y + 2 });
    for (const t of things) t.draw(g, Math.round(t.x) - X, gy + Math.round(t.y) + 1);
    g.drawImage(art.plats[PLAT.length], TUN[0] - X, gy + TUN[2]);
    g.fillStyle = pal.flake;
    for (const f of flakes) {
      const x = (((f.x + Math.sin(t * 0.8 + f.y) * 7 - camX * 0.6) % 600) + 600) % 600,
        y = (((f.y + (calm ? 0 : t * f.v) - camY * 0.6) % 300) + 300) % 300;
      if (x < VW) g.fillRect(Math.round(x), Math.round(y), f.s, f.s);
    }
  }

  // controls
  const hold = (id, k) => {
    const b = $(id);
    b.addEventListener('pointerdown', (e) => {
      press(k);
      try {
        b.setPointerCapture(e.pointerId);
      } catch (_) {}
      e.preventDefault();
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => (keys[k] = 0));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('click', (e) => {
      if (e.detail === 0) {
        press(k);
        setTimeout(() => (keys[k] = 0), 350);
      }
    });
  };
  hold('bl', 'l');
  hold('br', 'r');
  hold('bj', 'j');
  hold('bc', 'c');
  $('bt').onclick = () => {
    toss();
  };
  $('bs').onclick = () => {
    run = !run;
    $('bs').setAttribute('aria-pressed', run);
  };
  $('mad').onclick = () => {
    mad = !mad;
    $('mad').setAttribute('aria-pressed', mad);
  };
  // after a mouse click the keys go back to playing, so space jumps instead of pressing the button again
  addEventListener('click', (e) => {
    if (e.detail && e.target.closest?.('.stage button')) {
      cv.focus({ preventScroll: true });
    }
  });
  $('bd').onclick = () => {
    drop();
  };
  const KEY = {
    ArrowLeft: 'l',
    a: 'l',
    ArrowRight: 'r',
    d: 'r',
    ArrowUp: 'j',
    w: 'j',
    ' ': 'j',
    ArrowDown: 'c',
    s: 'c',
    c: 'c',
    Shift: 's'
  };
  const typing = (e) =>
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.closest?.('input,textarea,pre,.scroll,.tabs') ||
    (e.key === ' ' && e.target.closest?.('button'));
  addEventListener('keydown', (e) => {
    if (!$('game').open || typing(e)) return;
    const k = KEY[e.key] || KEY[e.key.toLowerCase()];
    if (e.key.toLowerCase() === 'x') {
      toss();
      return;
    }
    if (!k) return;
    if (!e.repeat) press(k);
    if (k !== 's') e.preventDefault();
  });
  addEventListener('keyup', (e) => {
    const k = KEY[e.key] || KEY[e.key.toLowerCase()];
    if (k) keys[k] = 0;
  });
  addEventListener('blur', () => {
    for (const k in keys) keys[k] = 0;
  });

  // ---------------------------------------------------------------- buttons
  $('shuffle').onclick = () => {
    set(fresh());
  };
  $('kid').onclick = () => {
    set(PF.randomKid());
  };
  $('colors').onclick = () => {
    const r = fresh(),
      o = { ...cfg };
    if (pet) {
      const q = PF.ANIMAL.OPTIONS,
        any = (a) => a[Math.floor(Math.random() * a.length)];
      r.color = any(q.color);
      r.accent = any(q.accent);
    }
    if (bird) for (const k of ['color', 'accent', 'wingColor', 'beakColor', 'legColor']) r[k] = anyOf(opts()[k]);
    for (const k of alien
      ? ['skin', 'hairColor', 'tipColor', 'topColor', 'trimColor', 'legsColor', 'shoesColor']
      : bird
        ? ['color', 'accent', 'wingColor', 'beakColor', 'legColor']
        : pet
          ? ['color', 'accent']
          : bug
            ? ['color', 'accent', 'limbColor']
            : ['hairColor', 'hatColor', 'topColor', 'trimColor', 'legsColor', 'shoesColor', 'neckColor', 'handsColor'])
      o[k] = r[k];
    set(o);
  };
  function historyStep(from, to) {
    if (!from.length) return;
    to.push(cfg);
    cfg = from.pop();
    set.tag = null;
    changed();
  }
  $('undo').onclick = () => historyStep(past, future);
  $('redo').onclick = () => historyStep(future, past);
  addEventListener('keydown', (e) => {
    if (e.target.matches('input,textarea,select') || $('game').open || $('kit').open) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      $(e.shiftKey ? 'redo' : 'undo').click();
    } else if (e.key === ' ' && !e.target.closest('button')) {
      e.preventDefault();
      $('pause').click();
    }
  });
  $('name').oninput = (e) => set({ ...cfg, name: e.target.value }, 'name');
  $('name').onkeydown = (e) => {
    if (e.key === 'Enter') e.target.blur();
  };
  const say = (t) => ($('note').textContent = t);

  // ---------------------------------------------------------------- export
  const literal = () => JSON.stringify(cfg, null, 2).replace(/</g, '\\u003c');
  const canvasExample = () => `<!doctype html>
<canvas width="420" height="${Math.max(200, hero.height + 80)}"></canvas>
<script src="pixelfolk.js"></script>
<script>
const ctx = document.querySelector('canvas').getContext('2d');
const recipe = ${literal()};
const hero = PixelFolk.create(recipe);
const scale = ${Math.max(1, Math.min(3, Math.floor(166 / hero.height)))};
let x = 100, direction = 1, last = performance.now();
requestAnimationFrame(function tick(now) {
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  if (x >= 330) direction = -1;
  if (x <= 90) direction = 1;
  const vx = direction * hero.speeds.walk;
  x += vx * dt * scale;
  hero.update(dt, { vx, grounded: true });
  ctx.clearRect(0, 0, 420, ctx.canvas.height);
  hero.draw(ctx, x, ctx.canvas.height - 12, { scale });
  requestAnimationFrame(tick);
});
</script>`;
  const CODE = {
    Canvas: null,
    Phaser: `// preload
this.load.atlas('hero', 'character.png', 'character.json');
this.load.json('heroInfo', 'character.json');

// create (game config: pixelArt: true)
const { anims } = this.cache.json.get('heroInfo').meta;
for (const a of anims) this.anims.create({
  key: a.key, frameRate: a.frameRate, repeat: a.repeat,
  frames: a.frames.map(frame => ({ key: 'hero', frame }))
});
this.add.sprite(200, 300, 'hero').setScale(3).play('walk-right');`,
    PixiJS: `const sheet = await PIXI.Assets.load('character.json');
sheet.textureSource.scaleMode = 'nearest';

const hero = new PIXI.AnimatedSprite(sheet.animations['walk-right']);
hero.updateAnchor = true;      // keeps the feet in place
hero.animationSpeed = 12 / 60;
hero.scale.set(3);
hero.play();
app.stage.addChild(hero);`
  };
  let lang = 'Canvas';
  $('langs').innerHTML = Object.keys(CODE)
    .map((k) => `<button data-l="${k}">${k}</button>`)
    .join('');
  const code = () => (lang === 'Canvas' ? canvasExample() : CODE[lang]);
  const showCode = () => {
    $('code').textContent = code();
    for (const b of $('langs').children) b.setAttribute('aria-pressed', b.dataset.l === lang);
  };
  $('langs').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) {
      lang = b.dataset.l;
      showCode();
    }
  };
  const copy = async (btn, text) => {
    const was = btn.textContent;
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = 'Copied';
    } catch (e) {
      btn.textContent = 'Select and copy by hand';
    }
    setTimeout(() => (btn.textContent = was), 1500);
  };
  $('copycode').onclick = (e) => copy(e.target, code());
  $('copyrecipe').onclick = (e) => copy(e.target, recipe());

  const CRC = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  function zip(files) {
    const enc = new TextEncoder(),
      parts = [],
      dir = [];
    let off = 0;
    const now = new Date(),
      time = (now.getHours() << 11) | (now.getMinutes() << 5),
      date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const [name, data] of files) {
      const n = enc.encode(name),
        d = typeof data === 'string' ? enc.encode(data) : data;
      let c = ~0;
      for (const b of d) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
      c = ~c >>> 0;
      const head = (sig, extra) => {
        const v = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46));
        let p = 0;
        const w2 = (x) => {
            v.setUint16(p, x, true);
            p += 2;
          },
          w4 = (x) => {
            v.setUint32(p, x, true);
            p += 4;
          };
        w4(sig);
        if (extra) w2(20);
        w2(20);
        w2(0x800);
        w2(0);
        w2(time);
        w2(date);
        w4(c);
        w4(d.length);
        w4(d.length);
        w2(n.length);
        w2(0);
        if (extra) {
          w2(0);
          w2(0);
          w2(0);
          w4(0);
          w4(off);
        }
        return new Uint8Array(v.buffer);
      };
      const h = head(0x04034b50);
      dir.push(head(0x02014b50, true), n);
      parts.push(h, n, d);
      off += h.length + n.length + d.length;
    }
    const size = dir.reduce((a, b) => a + b.length, 0),
      v = new DataView(new ArrayBuffer(22));
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, files.length, true);
    v.setUint16(10, files.length, true);
    v.setUint32(12, size, true);
    v.setUint32(16, off, true);
    return new Blob([...parts, ...dir, new Uint8Array(v.buffer)], { type: 'application/zip' });
  }
  const DEMO = () => `<!DOCTYPE html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pixel Folk demo</title>
<style>
body{margin:0;background:#292332;display:grid;place-content:center;justify-items:center;gap:12px;min-height:100dvh}
canvas{image-rendering:pixelated}
button{background:#ffcc49;color:#292332;font:bold 16px sans-serif;border:0;padding:12px;min-width:44px;touch-action:none;border-radius:6px;user-select:none;-webkit-user-select:none}
button:active{background:#fff}
div{display:flex;gap:5px;flex-wrap:wrap;justify-content:center}
</style>
<canvas id="c" width="320" height="180"></canvas>
<div>
<button data-key="ArrowLeft" aria-label="Left">◀</button>
<button data-key="ArrowRight" aria-label="Right">▶</button>
<button data-key="ArrowDown">Down</button>
<button data-key="Shift">Run</button>
<button data-key="x">${$('bt').textContent}</button>
<button data-key=" ">Jump</button>
</div>
<script src="pixelfolk.js"><\/script>
<script>
// Arrow keys walk, down crouches and crawls, Shift agitates, X throws, space jumps. Jump twice and fall far enough to see the wheel.
const recipe = ${literal()};
const ctx = document.getElementById('c').getContext('2d'), hero = PixelFolk.create(recipe), key = {};
const FLOOR = Math.max(180, hero.height + 145);
ctx.canvas.height = FLOOR + 20;
const me = { x: 160, y: FLOOR, vx: 0, vy: 0, jumps: 0 };
let things = [];
hero.onThrow = shot => things.push(new PixelFolk.Thing(shot, me.x, me.y));
function press(k) {
  if (k === ' ' && (me.jumps < 2 || hero.canFly)) { me.vy = -290; me.jumps++; }
  if (k === 'x') hero.throw ? hero.throw() : hero.sit ? hero.sit() : hero.call ? hero.call() : hero.flip();
  key[k] = 1;
}
onkeydown = e => {
  if (!e.repeat) press(e.key);
  if (/Arrow| /.test(e.key)) e.preventDefault();
};
onkeyup = e => key[e.key] = 0;
onblur = () => { for (const k in key) key[k]=0; };
for (const button of document.querySelectorAll('button')) {
  button.onpointerdown = e => {
    button.setPointerCapture(e.pointerId);
    press(button.dataset.key);
  };
  button.onlostpointercapture = () => key[button.dataset.key] = 0;
}
onresize = () => {
  const scale = Math.max(1, Math.floor(Math.min(innerWidth / 320, (innerHeight-80) / ctx.canvas.height)));
  ctx.canvas.style.width = 320 * scale + 'px';
};
onresize();
let last = performance.now();
requestAnimationFrame(function tick(now) {
  const dt = Math.min(.04, (now - last) / 1000); last = now;
  me.vx = ((key.ArrowRight || 0) - (key.ArrowLeft || 0)) * (key.Shift ? hero.speeds.run : hero.pace);
  me.vy += 640 * dt; me.x = Math.max(12, Math.min(308, me.x + me.vx * dt)); me.y += me.vy * dt;
  const grounded = me.y >= FLOOR; if (grounded) { me.y = FLOOR; me.vy = 0; me.jumps = 0; }
  hero.low = !!key.ArrowDown;
  hero.update(dt, { vx: me.vx, vy: me.vy, grounded, crouch: !!key.ArrowDown, agitated: !!key.Shift, flying: !!hero.canFly });
  ctx.fillStyle = '#99d8fa'; ctx.fillRect(0, 0, 320, FLOOR+20); ctx.fillStyle = '#394560'; ctx.fillRect(0, FLOOR, 320, 20); ctx.fillStyle = '#fff8ea'; ctx.fillRect(0, FLOOR, 320, 5);
  hero.draw(ctx, me.x, me.y + 1);
  for (const t of things) { t.update(dt, { floor: FLOOR }); t.draw(ctx); }
  things = things.filter(t => !t.done);
  requestAnimationFrame(tick);
});
<\/script></html>`;
  const slug = () =>
    cfg.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'character';
  function asPNG(canvas) {
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Cannot encode image'))), 'image/png')
    );
  }
  let sheet;
  function prepareSheet() {
    if (sheet?.config === cfg && (sheet.url || !$('kit').open)) return sheet;
    clearSheet();
    const { canvas, atlas } = PF.bake(cfg);
    const n = Object.values(atlas.frames)[0].frame.w;
    $('fc').textContent = Object.keys(atlas.frames).length + ' frames · ' + n + ' × ' + n + ' px each';
    const entry = (sheet = { config: cfg, atlas, png: asPNG(canvas) });
    entry.png
      .then((blob) => {
        if (sheet === entry && $('kit').open) {
          entry.url = URL.createObjectURL(blob);
          $('sheetimg').src = entry.url;
        }
      })
      .catch(() => say('The sprite sheet is too large for this browser. Try a smaller size.'));
    return entry;
  }
  function clearSheet() {
    if (sheet?.url) URL.revokeObjectURL(sheet.url);
    sheet = null;
    $('sheetimg').removeAttribute('src');
  }
  async function makeKit() {
    const { atlas, png, config } = prepareSheet();
    const demo = DEMO();
    return zip([
      ['pixelfolk.js', PF.source()],
      ['recipe.json', JSON.stringify(config, null, 2)],
      ['character.png', new Uint8Array(await (await png).arrayBuffer())],
      ['character.json', JSON.stringify(atlas)],
      ['demo.html', demo]
    ]);
  }
  window.pixelKit = makeKit;
  async function save(filename, make) {
    say('Preparing download…');
    try {
      const blob = await make(),
        link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      say('Download ready · ' + filename);
    } catch (e) {
      say('Download failed. Try a smaller sprite or a different browser.');
    }
  }
  $('zip').onclick = () => save(slug() + '-kit.zip', makeKit);
  $('png').onclick = () => save(slug() + '.png', () => prepareSheet().png);
  $('frame').onclick = () =>
    save(slug() + '-' + MOVES[pose][1] + '-' + seek.value + '.png', () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = currentShot.n;
      canvas.getContext('2d').putImageData(currentShot.img, 0, 0);
      return asPNG(canvas);
    });
  $('export').onclick = () => {
    settle = false;
    dirty = true;
    drawMoves(0);
    $('recipe').value = recipe();
    showCode();
    say('');
    $('kit').showModal();
    prepareSheet();
  };
  $('kit').onclose = clearSheet;
  $('apply').onclick = () => {
    try {
      const o = JSON.parse($('recipe').value);
      if (
        !o ||
        Array.isArray(o) ||
        typeof o !== 'object' ||
        !Object.keys(o).some((k) => k in PF.presets.santa || k === 'plan' || k === 'kin')
      )
        throw Error();
      if (
        !['animal', 'bird', 'alien', undefined].includes(o.kin) ||
        Object.values(o).some((x) => x != null && typeof x === 'object')
      )
        throw Error();
      set(o);
      $('kit').close();
    } catch {
      say('Paste a complete character recipe before loading it.');
    }
  };
  $('test').onclick = () => {
    $('game').showModal();
    Object.assign(me, { x: 72, y: 0, on: true, vx: 0, vy: 0, floor: 0, hurt: false, duck: false, hang: false });
    camX = -58;
    camY = 0;
    things = [];
    jumpBuffer = grace = 0;
    cv.focus();
  };
  $('game').onclose = () => {
    for (const k in keys) keys[k] = 0;
  };
  for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close();
  for (const d of document.querySelectorAll('dialog'))
    d.onclick = (e) => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    };

  // ---------------------------------------------------------------- start
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem('pixelfolk'));
  } catch {}
  cfg = norm(saved && typeof saved === 'object' ? saved : cfg);
  changed();
  let prev = performance.now(),
    clock = 0;
  requestAnimationFrame(function loop(now) {
    const dt = Math.max(0.0001, Math.min(0.05, (now - prev) / 1000));
    prev = now;
    clock += dt;
    if ($('game').open) {
      for (let k = 0; k < 2; k++) step(dt / 2);
      if (art) scene(clock);
    } else if (!$('kit').open) {
      if (!$('enlarge').open) drawCast(paused ? 0 : dt);
      if (settle && now - dragged > 110) {
        settle = false;
        dirty = true;
      }
      drawMoves(dt);
      if (dirty) {
        stale = true;
        dirty = false;
      }
      if (stale && now - dragged > 140 && !$('enlarge').open) {
        drawPanel();
        stale = false;
      }
    }
    requestAnimationFrame(loop);
  });
}
