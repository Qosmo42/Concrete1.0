// Shared whiteboard client — draw with mouse or finger, strokes are
// shared with the other person through /api/whiteboard. Coordinates
// are stored normalised 0–1 so the same drawing looks the same on
// any screen size. The board is polled every 2 seconds for new
// strokes; clearing wipes it for both of them.
(function () {
  const user = localStorage.getItem('charlotte-user') || 'Unknown';
  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');
  const wrap = document.getElementById('boardWrap');
  const statusEl = document.getElementById('boardStatus');
  const countEl = document.getElementById('boardCounts');
  const POLL_MS = 2000;

  let strokes = [];      // strokes confirmed by the server
  let pending = [];      // strokes drawn locally, save in flight
  const saveQueue = [];    // strokes waiting to be saved, in draw order
  let saving = false;    // a save is in flight
  let knownIds = {};
  let lastClearedAt = null;
  let polling = false;

  let tool = 'pen';
  let color = '#143f5f';
  let size = 0.009; // fraction of board width

  const SIZES = { small: 0.004, medium: 0.009, large: 0.016 };

  let drawing = false;
  let current = null;
  let anchor = null; // drag start for shape tools (line, box, circle, arrow)

  function boardSize() {
    const rect = canvas.getBoundingClientRect();
    return { w: rect.width, h: rect.height };
  }

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render();
  }

  function drawStroke(stroke) {
    const sizePx = boardSize();
    const pts = stroke.points || [];
    if (!pts.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (stroke.eraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.fillStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = Math.max(2, stroke.size * sizePx.w * 3);
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = stroke.color || '#143f5f';
      ctx.fillStyle = stroke.color || '#143f5f';
      ctx.lineWidth = Math.max(1, stroke.size * sizePx.w);
    }
    if (pts.length === 1) {
      // A tap is a dot, not an invisible stroke.
      ctx.beginPath();
      ctx.arc(pts[0][0] * sizePx.w, pts[0][1] * sizePx.h, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * sizePx.w, pts[0][1] * sizePx.h);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0] * sizePx.w, pts[i][1] * sizePx.h);
    }
    ctx.stroke();
    ctx.restore();
  }

  function render() {
    const sizePx = boardSize();
    ctx.clearRect(0, 0, sizePx.w, sizePx.h);
    const all = strokes.concat(pending);
    for (let i = 0; i < all.length; i++) drawStroke(all[i]);
    updateCounts();
  }

  function updateCounts() {
    let alex = 0;
    let chloe = 0;
    strokes.forEach(function (s) {
      if (s.author === 'Alex') alex++;
      else if (s.author === 'Chloe') chloe++;
    });
    countEl.textContent = 'Alex: ' + alex + ' strokes · Chloe: ' + chloe + ' strokes';
  }

  function setStatus(text) {
    statusEl.textContent = text || '';
  }

  function pointFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    return [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];
  }

  function startStroke(e) {
    e.preventDefault();
    drawing = true;
    current = {
      id: 'local-' + Date.now() + '-' + Math.random().toString(16).slice(2),
      author: user,
      color: color,
      size: size,
      eraser: tool === 'eraser',
      points: [pointFromEvent(e)],
      createdAt: new Date().toISOString()
    };
    pending.push(current);
    anchor = current.points[0];
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    render();
  }

  function moveStroke(e) {
    if (!drawing || !current) return;
    e.preventDefault();
    const lib = window.WhiteboardShapes;
    if (lib && lib.isShapeTool(tool) && anchor) {
      // Shapes redraw from the drag start on every move, so the
      // shape follows the finger until it is let go.
      const sizePx = boardSize();
      current.points = lib.shapePoints(tool, anchor, pointFromEvent(e),
        sizePx.w / Math.max(1, sizePx.h)) || [anchor];
    } else {
      current.points.push(pointFromEvent(e));
    }
    render();
  }

  function endStroke(e) {
    if (!drawing || !current) return;
    drawing = false;
    anchor = null;
    const finished = current;
    current = null;
    saveStroke(finished);
  }

  // ----- Saving -----
  // Strokes are saved one at a time, in the order they were drawn.
  // Sending them all at once used to clash on the server and the
  // loser was deleted — now each waits its turn, and a stroke that
  // fails is tried again instead of being thrown away.
  function saveStroke(stroke) {
    saveQueue.push({ stroke: stroke, attempts: 0 });
    processSaveQueue();
  }

  function processSaveQueue() {
    if (saving || saveQueue.length === 0) return;
    saving = true;
    const item = saveQueue[0];
    const stroke = item.stroke;
    setStatus('Saving…');
    fetch('/api/whiteboard', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'add', user: user, stroke: stroke })
    })
      .then(function (res) { return res.json().then(function (json) { return { res: res, json: json }; }); })
      .then(function (out) {
        if (!out.res.ok) throw new Error(out.json.error || 'Could not save that stroke');
        knownIds[out.json.id] = true;
        pending = pending.filter(function (p) { return p.id !== stroke.id; });
        if (Array.isArray(out.json.strokes)) {
          strokes = out.json.strokes;
          out.json.strokes.forEach(function (s) { knownIds[s.id] = true; });
          if (out.json.clearedAt !== undefined) lastClearedAt = out.json.clearedAt;
        }
        saveQueue.shift();
        render();
        saving = false;
        setStatus(saveQueue.length ? 'Saving…' : 'Saved ✓');
        processSaveQueue();
      })
      .catch(function (err) {
        item.attempts += 1;
        if (item.attempts < 3) {
          // Usually just a clash with the other person's save — wait
          // a beat and try the same stroke again.
          saving = false;
          setTimeout(processSaveQueue, 300 * item.attempts);
          return;
        }
        // Give up on this one so the rest can still save.
        saveQueue.shift();
        pending = pending.filter(function (p) { return p.id !== stroke.id; });
        render();
        setStatus(err.message || 'Could not save that stroke — check your connection and try again.');
        saving = false;
        processSaveQueue();
      });
  }

  // ----- Polling -----
  function poll() {
    if (polling || drawing) return;
    polling = true;
    // A request that never answers must not freeze syncing forever.
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, 8000);
    fetch('/api/whiteboard', { cache: 'no-store', signal: controller.signal })
      .then(function (res) { return res.json(); })
      .then(function (json) {
        if (json.error) {
          setStatus('The shared board could not load — it may need the live site, not this preview.');
          return;
        }
        // A clear from the other person wipes everything we have.
        if (json.clearedAt && json.clearedAt !== lastClearedAt) {
          lastClearedAt = json.clearedAt;
          strokes = [];
          knownIds = {};
          pending = [];
          if (json.clearedBy) setStatus('Board cleared by ' + json.clearedBy + '.');
        }
        const fresh = Array.isArray(json.strokes) ? json.strokes : [];
        // Drop pending strokes the server now has, then draw new ones.
        pending = pending.filter(function (p) {
          return !fresh.some(function (s) { return s.id === p.id; });
        });
        let added = 0;
        fresh.forEach(function (s) {
          if (s && s.id && !knownIds[s.id]) {
            knownIds[s.id] = true;
            strokes.push(s);
            added++;
          }
        });
        // Keep our list in server order (oldest first) for eraser replay.
        if (added) {
          const order = {};
          fresh.forEach(function (s, i) { order[s.id] = i; });
          strokes.sort(function (a, b) { return (order[a.id] || 0) - (order[b.id] || 0); });
          render();
        }
        if (json.clearedAt !== undefined) lastClearedAt = json.clearedAt;
        if (!statusEl.textContent
          || statusEl.textContent.indexOf('Saved') === 0
          || statusEl.textContent.indexOf('Loading') === 0) {
          setStatus('Synced · ' + strokes.length + ' strokes on the board');
        }
      })
      .catch(function () {
        setStatus('Could not reach the board — retrying…');
      })
      .finally(function () { clearTimeout(timer); polling = false; });
  }

  // ----- Toolbar -----
  function markActive(container, button) {
    container.querySelectorAll('.active').forEach(function (el) { el.classList.remove('active'); });
    if (button) button.classList.add('active');
  }

  // Only the drawing tools (pen, eraser, shapes) share one active
  // state — the grid toggle, undo, clear and expand buttons keep
  // their own state.
  function markToolActive(button) {
    document.querySelectorAll('#toolRow button[data-tool]').forEach(function (b) { b.classList.remove('active'); });
    if (button) button.classList.add('active');
  }

  document.querySelectorAll('#colourRow button').forEach(function (btn) {
    btn.addEventListener('click', function () {
      color = btn.dataset.color;
      tool = 'pen';
      markActive(document.getElementById('colourRow'), btn);
      markToolActive(document.querySelector('#toolRow button[data-tool="pen"]'));
    });
  });

  document.getElementById('colourPicker').addEventListener('input', function () {
    color = this.value;
    tool = 'pen';
    markActive(document.getElementById('colourRow'), this);
    markToolActive(document.querySelector('#toolRow button[data-tool="pen"]'));
  });

  document.querySelectorAll('#sizeRow button').forEach(function (btn) {
    btn.addEventListener('click', function () {
      size = SIZES[btn.dataset.size] || SIZES.medium;
      markActive(document.getElementById('sizeRow'), btn);
    });
  });

  document.querySelectorAll('#toolRow button').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!btn.dataset.tool) return; // grid toggle, undo and clear have their own handlers
      tool = btn.dataset.tool;
      markToolActive(btn);
    });
  });

  document.getElementById('expandBtn').addEventListener('click', function () {
    const expanded = document.body.classList.toggle('board-expanded');
    this.textContent = expanded ? '⛶ Shrink' : '⛶ Expand';
    resizeCanvas();
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && document.body.classList.contains('board-expanded')) {
      document.body.classList.remove('board-expanded');
      document.getElementById('expandBtn').textContent = '⛶ Expand';
      resizeCanvas();
    }
  });

  document.getElementById('gridToggle').addEventListener('click', function () {
    wrap.classList.toggle('grid-on');
    this.classList.toggle('active');
    this.textContent = wrap.classList.contains('grid-on') ? '▦ Squared paper: on' : '▦ Squared paper: off';
  });

  document.getElementById('undoBtn').addEventListener('click', function () {
    fetch('/api/whiteboard', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'undo', user: user })
    })
      .then(function (res) { return res.json().then(function (json) { return { res: res, json: json }; }); })
      .then(function (out) {
        if (!out.res.ok) throw new Error(out.json.error || 'Nothing to undo');
        strokes = Array.isArray(out.json.strokes) ? out.json.strokes : strokes;
        knownIds = {};
        strokes.forEach(function (s) { knownIds[s.id] = true; });
        render();
        setStatus('Undid your last stroke.');
      })
      .catch(function (err) { setStatus(err.message); });
  });

  document.getElementById('clearBtn').addEventListener('click', async function () {
    const ok = await window.siteDialog.confirm(
      'Clear the whole board for both of you? This cannot be undone.',
      { title: 'Clear the board?', confirmText: 'Clear it', cancelText: 'Keep it', danger: true });
    if (!ok) return;
    fetch('/api/whiteboard', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'clear', user: user })
    })
      .then(function (res) { return res.json().then(function (json) { return { res: res, json: json }; }); })
      .then(function (out) {
        if (!out.res.ok) throw new Error(out.json.error || 'Could not clear the board');
        strokes = [];
        pending = [];
        // Anything still waiting to save was drawn before the clear
        // — drop it so it cannot reappear on the empty board.
        saveQueue.length = 0;
        knownIds = {};
        lastClearedAt = out.json.clearedAt || lastClearedAt;
        render();
        setStatus('Board cleared.');
      })
      .catch(function (err) { setStatus(err.message); });
  });

  // ----- Drawing input: mouse and touch, without scrolling the page -----
  canvas.addEventListener('pointerdown', startStroke);
  canvas.addEventListener('pointermove', moveStroke);
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', function () {
    drawing = false;
    current = null;
    anchor = null;
  });

  window.addEventListener('resize', resizeCanvas);
  if ('ResizeObserver' in window) {
    new ResizeObserver(resizeCanvas).observe(wrap);
  }

  resizeCanvas();
  poll();
  setInterval(poll, POLL_MS);
})();
