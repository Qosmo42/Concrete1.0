(() => {
  'use strict';
  const C = window.TeumCore;
  const $ = id => document.getElementById(id);
  const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const icon = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const money = n => Number(n).toLocaleString('ko-KR') + '원';
  const base = new URL('.', location.href).pathname;
  const key = 'teum-v1:' + base;
  let mode = 'real', page = 'find', state = C.empty(), actor, token, db, chosen, search, timer;
  let server = document.documentElement.dataset.backend === 'server';
  const tomorrow = () => C.dayAt(Date.now() + 86400000);
  function message(text, error = false) {
    clearTimeout(timer);
    $('notice').textContent = text;
    $('notice').style.color = error ? 'var(--danger)' : 'var(--ink)';
    timer = setTimeout(() => { $('notice').textContent = ''; }, 5000);
  }
  async function identity() {
    if (!window.crypto || !crypto.subtle) throw new Error('HTTPS 또는 localhost에서 열어 주세요.');
    token = localStorage.getItem(key + ':token');
    if (!token || !/^[a-f0-9]{64}$/.test(token)) {
      token = Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2,'0')).join('');
      localStorage.setItem(key + ':token', token);
    }
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
    actor = Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2,'0')).join('');
  }
  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(key, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('states');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  function localState(command) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('states', 'readwrite');
      const store = tx.objectStore('states');
      const request = store.get(mode);
      let result, failure;
      request.onsuccess = () => {
        try {
          let previous = request.result;
          if (!previous || (mode === 'demo' && !previous.spots.some(s => s.day >= tomorrow())))
            previous = mode === 'demo' ? C.demo(Date.now(), actor) : C.empty();
          result = command ? C.apply(previous, { ...command, actor }) : previous;
          store.put(result, mode);
        } catch (e) { failure = e; tx.abort(); }
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(failure || tx.error || new Error('저장하지 못했어요.'));
    });
  }
  async function fetchState(command) {
    if (!server) return localState(command);
    const url = './api/' + (command ? 'command' : 'state') + '?mode=' + mode;
    const headers = { 'X-Teum-Token': token };
    if (command) headers['Content-Type'] = 'application/json';
    const response = await fetch(url, { method: command ? 'POST' : 'GET', headers,
      body: command ? JSON.stringify(command) : undefined, cache: 'no-store' });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || '요청을 처리하지 못했어요.');
    return body.state;
  }
  async function update(command, success) {
    try {
      state = await fetchState(command);
      render();
      if (success) message(success);
    } catch (e) {
      try { state = await fetchState(); render(); } catch (_) {}
      message(e.message, true);
      throw e;
    }
  }
  function currentPage(next) {
    if (!['find','bookings','host'].includes(next)) next = 'find';
    page = next;
    for (const p of ['find','bookings','host']) $(p + 'Page').hidden = p !== page;
    document.querySelectorAll('[data-page]').forEach(el => {
      el.classList.toggle('current', el.dataset.page === page);
      if (el.dataset.page === page) el.setAttribute('aria-current','page');
      else el.removeAttribute('aria-current');
    });
    if (location.hash !== '#' + page) history.replaceState(null, '', '#' + page);
    render();
  }
  const readSearch = () => ({ area: $('areaQuery').value.trim(), day: $('dayQuery').value,
    start: $('startQuery').value, end: $('endQuery').value });
  function searchError(q) {
    if (!C.validDay(q.day) || q.day < C.dayAt()) return '오늘 이후 날짜를 선택해 주세요.';
    if (!/^([01]\d|2[0-3]):(00|30)$/.test(q.start) || !/^([01]\d|2[0-3]):(00|30)$/.test(q.end) ||
        C.minutes(q.start) >= C.minutes(q.end)) return '입차와 출차 시간을 30분 단위로 확인해 주세요.';
    return '';
  }
  function emptyBlock(title, description, actions = '') {
    return '<div class="empty"><span class="card-icon">' + icon('pin') + '</span><div><h3>' +
      esc(title) + '</h3><p class="hint">' + esc(description) + '</p>' + actions + '</div></div>';
  }
  function renderFind() {
    const q = search || readSearch();
    const matches = searchError(q) ? [] : state.spots.filter(s =>
      s.day === q.day && (!q.area || (s.area + ' ' + s.label).toLowerCase().includes(q.area.toLowerCase())) &&
      !C.canBook(state, s, q.start, q.end));
    $('resultCount').textContent = matches.length;
    $('storageNote').textContent = (mode === 'demo' ? '체험 데이터 · ' : '') +
      (server ? '로컬 서버에 저장' : '이 브라우저에만 저장');
    $('modeButton').textContent = mode === 'demo' ? '체험 중 · 모드 변경' : '직접 등록 · 모드 변경';
    if (!matches.length) {
      const err = searchError(q);
      const actions = '<div class="empty-actions"><button class="primary" data-go="host">' + icon('plus') +
        ' 공간 등록</button><button class="secondary" data-action="demo">체험 데이터 열기</button></div>';
      $('results').innerHTML = emptyBlock(err || '조건에 맞는 공간이 없어요',
        err ? '검색 조건을 수정한 뒤 다시 찾아주세요.' :
        '지역이나 시간을 바꾸거나 제공 권한이 있는 공간을 등록해 보세요.', actions);
      return;
    }
    $('results').innerHTML = matches.map(s =>
      '<article class="space-card"><div class="card-top"><span class="card-icon">' + icon('car') +
      '</span><div><h3>' + esc(s.label) + '</h3><p class="card-meta">' + esc(s.area) +
      '</p></div></div><div class="card-details"><span class="detail">' + icon('calendar') + esc(s.day) +
      '</span><span class="detail">' + icon('clock') + esc(s.start + '–' + s.end) +
      '</span><span>출차 여유 ' + s.buffer + '분</span></div><div class="card-bottom"><div><span class="price">' +
      money(s.price) + '</span><span class="hint"> / 30분</span></div><button class="primary" data-reserve="' +
      esc(s.id) + '">주차 요청 ' + icon('arrow') + '</button></div></article>'
    ).join('');
  }
  function status(b, s) {
    if (b.status === 'cancelled') return '취소';
    if (b.status === 'pending' && b.expiresAt <= Date.now()) return '만료';
    if (C.stamp(s.day, b.end) <= Date.now()) return '이용 종료';
    return b.status === 'confirmed' ? '승인 완료' : '승인 대기';
  }
  function bookingCard(b, hostView = false) {
    const s = state.spots.find(x => x.id === b.spotId);
    if (!s) return '';
    const st = status(b, s);
    const pending = st === '승인 대기', mutable = pending || st === '승인 완료';
    const buttons = (hostView && pending ? '<button class="primary" data-confirm="' + esc(b.id) + '">승인</button>' : '') +
      (mutable ? '<button class="secondary" data-cancel="' + esc(b.id) + '">' + (hostView ? '거절·취소' : '요청 취소') + '</button>' : '');
    return '<article class="list-card"><span class="status">' + st + '</span><h3>' + esc(s.label) +
      '</h3><p class="hint">' + esc(s.day + '  ' + b.start + '–' + b.end) + ' · ' + money(b.amount) +
      '</p>' + (buttons ? '<div class="actions">' + buttons + '</div>' : '') + '</article>';
  }
  function renderLists() {
    const mine = state.bookings.filter(b => b.owner === actor).slice().reverse();
    $('bookingList').innerHTML = mine.length ? mine.map(b => bookingCard(b)).join('') :
      emptyBlock('아직 요청한 예약이 없어요', '공간을 찾고 원하는 시간으로 승인 요청을 보내세요.',
        '<div class="actions"><button class="primary" data-go="find">공간 찾기</button></div>');
    const owned = state.spots.filter(s => s.host === actor).slice().reverse();
    $('hostList').innerHTML = owned.length ? owned.map(s => {
      const requests = state.bookings.filter(b => b.spotId === s.id).slice().reverse();
      return '<article class="list-card"><h3>' + esc(s.label) + '</h3><p class="hint">' +
        esc(s.area + ' / ' + s.day + ' ' + s.start + '–' + s.end) + '</p><p class="hint">' +
        money(s.price) + ' / 30분 · 출차 여유 ' + s.buffer + '분</p><div class="actions"><button class="secondary" data-remove="' +
        esc(s.id) + '">등록 삭제</button></div></article>' +
        requests.map(b => bookingCard(b, true)).join('');
    }).join('') : emptyBlock('등록한 공간이 없어요', '왼쪽 양식에서 개방 시간을 등록하세요.');
  }
  function render() {
    if (!actor) return;
    renderFind(); renderLists();
  }
  async function switchMode(next) {
    mode = next;
    localStorage.setItem(key + ':mode', mode);
    $('modeDialog').close();
    $('dayQuery').value = tomorrow();
    $('areaQuery').value = '';
    $('startQuery').value = '10:00'; $('endQuery').value = '11:00';
    search = readSearch();
    state = await fetchState();
    currentPage('find');
    message(mode === 'demo' ? '체험 공간을 열었어요. 표시된 공간에서 요청을 시험해 보세요.' : '직접 등록 공간으로 돌아왔어요.');
  }
  function openReserve(id) {
    chosen = state.spots.find(s => s.id === id);
    if (!chosen) return;
    $('reserveInfo').textContent = chosen.area + ' / ' + chosen.label + ' / ' + chosen.day + ' · 출차 여유 ' + chosen.buffer + '분';
    $('reserveStart').value = search.start; $('reserveEnd').value = search.end;
    showPrice();
    $('reserveDialog').showModal();
  }
  function showPrice() {
    if (!chosen) return;
    const start = $('reserveStart').value, end = $('reserveEnd').value;
    const n = start && end ? C.priceFor(chosen, start, end) : 0;
    $('reservePrice').textContent = n > 0 ? '예상 요금 ' + money(n) : '시간을 확인해 주세요';
  }
  document.addEventListener('click', async e => {
    const el = e.target.closest('button, a.brand');
    if (!el) return;
    if (el.matches('a.brand')) { e.preventDefault(); currentPage('find'); return; }
    const d = el.dataset;
    try {
      if (d.page || d.go) { currentPage(d.page || d.go); return; }
      if (d.mode) { await switchMode(d.mode); return; }
      if (d.action === 'demo') { await switchMode('demo'); return; }
      if (d.reserve) { openReserve(d.reserve); return; }
      if (d.confirm || d.cancel || d.remove) {
        const type = d.confirm ? 'confirm' : d.cancel ? 'cancel' : 'removeSpot';
        await update({ type, id: d.confirm || d.cancel || d.remove }, d.confirm ? '요청을 승인했어요.' : d.cancel ? '요청을 취소했어요.' : '공간 등록을 삭제했어요.');
      }
    } catch (error) { message(error.message, true); }
  });
  $('searchForm').addEventListener('submit', e => {
    e.preventDefault();
    const q = readSearch(), error = searchError(q);
    if (error) { message(error, true); return; }
    search = q; renderFind();
  });
  $('spotForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const cmd = Object.fromEntries(f.entries());
    cmd.type = 'createSpot'; cmd.consent = f.has('consent');
    try {
      await update(cmd, '공간을 등록했어요.');
      e.target.reset(); e.target.elements.day.value = tomorrow();
    } catch (_) {}
  });
  $('reserveForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (!chosen) return;
    try {
      await update({ type:'reserve', spotId:chosen.id, start:$('reserveStart').value, end:$('reserveEnd').value }, '승인 요청을 보냈어요.');
      $('reserveDialog').close(); currentPage('bookings');
    } catch (error) { $('reserveDialog').close(); message(error.message, true); }
  });
  $('reserveStart').addEventListener('input', showPrice);
  $('reserveEnd').addEventListener('input', showPrice);
  $('closeDialog').onclick = () => $('reserveDialog').close();
  $('modeButton').onclick = () => $('modeDialog').showModal();
  $('closeMode').onclick = () => $('modeDialog').close();
  $('refresh').onclick = async () => { try { await update(null, '공간 목록을 새로고침했어요.'); } catch (_) {} };
  window.addEventListener('hashchange', () => currentPage(location.hash.slice(1)));
  window.addEventListener('focus', async () => { if (actor) { try { state = await fetchState(); render(); } catch (_) {} } });
  setInterval(async () => { if (actor && !document.hidden) { try { state = await fetchState(); render(); } catch (_) {} } }, 15000);
  (async () => {
    try {
      await identity();
      const savedMode = localStorage.getItem(key + ':mode');
      if (savedMode === 'demo' || savedMode === 'real') mode = savedMode;
      if (!server) db = await openDb();
      $('dayQuery').min = C.dayAt(); $('dayQuery').value = tomorrow();
      $('spotForm').elements.day.min = C.dayAt(); $('spotForm').elements.day.value = tomorrow();
      search = readSearch(); state = await fetchState();
      currentPage(location.hash.slice(1));
    } catch (error) { message(error.message || '저장소를 열지 못했어요.', true); }
  })();
})();
