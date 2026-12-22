(() => {
  'use strict';

  const { byId: el, text: t, icon } = View;
  const route = () =>
    ['profile', 'method'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'sim';
  const contexts = ['primary', 'alternate', 'relaxed'];
  const phrase = el('phrase');
  const modal = el('modal');
  const capture = captureField(phrase, submit, changed);
  const demoPhrase = 'OrbitLane12';
  const traces = {
    usual: [122, 201, 105, 132, 217, 123, 179, 100, 154, 95],
    tired: [158, 267, 129, 194, 247, 170, 227, 116, 200, 126],
    keyboard: [90, 172, 179, 108, 246, 179, 134, 179, 198, 122],
    different: [214, 112, 162, 179, 90, 202, 112, 159, 146, 100],
  };

  const holds = {
    usual: [80, 72, 98, 78, 71, 96, 78, 67, 69, 89, 80],
    tired: [85, 72, 103, 76, 74, 99, 72, 69, 79, 84, 82],
    keyboard: [59, 98, 82, 120, 58, 122, 99, 63, 95, 70, 98],
    different: [142, 87, 76, 129, 95, 135, 109, 98, 101, 123, 116],
  };

  function fixture(centers, durations) {
    const offsets = [-8, 6, 4, -3, 3, 8, -6, -4];
    const samples = offsets.map((_, i) => ({
      gaps: centers.map((c, j) => c + offsets[(i + j) % 8]),
      holds: durations.map((c, j) => c + offsets[(i + j) % 8]),
    }));
    return Rhythm.train(samples, Rhythm.exclusions(demoPhrase));
  }
  const baseline = fixture(
    [128, 193, 108, 145, 205, 127, 172, 104, 157, 93],
    [83, 70, 97, 78, 71, 96, 73, 68, 74, 87, 81]
  );
  const otherKeyboard = fixture(
    [98, 163, 182, 116, 238, 191, 129, 170, 210, 118],
    [63, 91, 80, 117, 62, 115, 100, 68, 93, 69, 103]
  );

  let scenario = 'tired';
  let adjusted = false;
  let current = null;
  let account = null;
  let active = 'primary';
  let training = 'primary';
  let samples = [];
  let recent = [];
  let attempt = 0;
  let last = null;
  let busy = false;
  let message = 'manual';
  let tone = '';
  let layoutFrame;

  function notify(key, color = '') {
    message = key;
    tone = color;
    el('note').className = color;
    el('note').textContent = t(key);
  }

  function changed(source) {
    if (source === 'clear') notify('cleared');
    else if (source === 'invalid' || source === 'missing' || (source === 'paste' && training)) {
      notify('needTyped', 'warn');
    } else if (source === 'paste') notify('pastedHint');
    else notify('manual');
  }

  function download(name, contents, type) {
    const url = URL.createObjectURL(new Blob([contents], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportRows() {
    if (!current?.result.rows) return;
    const header =
      'channel,position,baseline_ms,typed_ms,adjusted_ms,delta_ms,tolerance_ms,excluded,similarity';
    const lines = entries =>
      entries.map((r, i) =>
        [
          i + 1,
          r.baseline,
          r.observed,
          r.adjusted,
          r.adjusted - r.baseline,
          r.tolerance,
          Number(r.weak),
          r.weak ? '' : r.similarity,
        ]
          .map(x => (typeof x === 'number' ? Number(x.toFixed(3)) : x))
          .join(',')
      );
    const rows = [
      ...lines(current.result.rows).map(row => 'interval,' + row),
      ...lines(current.result.holds).map(row => 'hold,' + row),
    ];
    download('keyprint-intervals.csv', [header, ...rows].join('\r\n') + '\r\n', 'text/csv');
  }

  function compare(template, sample, labels, description) {
    const result = Rhythm.analyze(template, sample);
    const original = Rhythm.analyze(template, sample, false);
    return { result, labels, description: description || result.reason, rawScore: original.score };
  }

  function noEvidence(reason) {
    return { result: { reason }, description: reason };
  }

  function runScenario() {
    document.querySelectorAll('[data-case]').forEach(button => {
      button.setAttribute('aria-pressed', button.dataset.case === scenario);
    });
    el('keyboardChoice').hidden = scenario !== 'keyboard';
    el('tune').disabled = scenario === 'pasted';
    if (scenario === 'pasted') return noEvidence('paste');
    const second = scenario === 'keyboard' && el('calibrated').checked;
    const factor = Number(el('speed').value) / 100;
    const pause = Number(el('pause').value);
    el('multiplier').textContent = factor.toFixed(2) + '×';
    el('milliseconds').textContent = pause + ' ms';
    const gaps = traces[scenario].map((v, i) => v * factor + (i === 4 ? pause : 0));
    const sample = { gaps, holds: holds[scenario] };
    if (factor !== 1 || pause !== 0) {
      return compare(second ? otherKeyboard : baseline, sample, Array.from(demoPhrase));
    }
    return compare(
      second ? otherKeyboard : baseline,
      sample,
      Array.from(demoPhrase),
      second ? 'calibrated' : scenario
    );
  }

  function refreshPlot() {
    el('raw').setAttribute('aria-pressed', !adjusted);
    el('adjusted').setAttribute('aria-pressed', adjusted);
    el('tooltip').hidden = true;
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(() => {
      if (current?.result.rows && !el('analysis').hidden) {
        View.plot(current.result.rows, current.labels, adjusted);
      }
    });
  }

  function renderLive() {
    const ready = !training;
    el('stage').textContent = t(ready ? 'verify' : 'enroll');
    el('count').hidden = ready;
    el('count').textContent = `${t(training || active)} · ${samples.length}/${Rhythm.samplesRequired}`;
    el('context').hidden = !ready;
    el('context').innerHTML = Object.keys(account?.templates ?? {})
      .map(name => `<option value="${name}">${t(name)}</option>`)
      .join('');
    el('context').value = active;
    el('progress').hidden = ready;
    el('progress').innerHTML = Array.from(
      { length: Rhythm.samplesRequired },
      (_, i) => `<span class="${i < samples.length ? 'done' : ''}"></span>`
    ).join('');
    el('guide').innerHTML = ready
      ? t('verifyHint')
      : training === 'primary'
        ? `${t('guide')} <code>${demoPhrase}</code>.`
        : t('more');
    el('submit').firstElementChild.textContent = t(ready ? 'analyze' : 'sample');
    el('revealLabel').hidden = !ready;
    el('cancel').hidden = ready || training === 'primary';
    el('paste').hidden = !ready;
    el('activity').hidden = !ready || !recent.length;
    el('history').innerHTML = recent
      .map(item => {
        const kind = item.match
          ? 'match'
          : item.reason === 'denied'
            ? 'denied'
            : item.score == null
              ? 'absent'
              : 'review';
        const color = item.match ? 'good' : kind === 'denied' ? 'bad' : 'warn';
        const score = item.score == null ? '—' : Math.round(item.score) + '%';
        return `<li class="${color}">#${item.id} &nbsp; ${t(kind)}<span>${t(item.context)} · ${score}</span></li>`;
      })
      .join('');
    el('tips').hidden = ready && Boolean(last);
    el('tips').innerHTML = View.cards([
      ['pulse', 'tip1', 'hint1'],
      ['keyboard', 'tip2', 'hint2'],
      ['lock', 'tip3', 'hint3'],
    ]);
    notify(message, tone);
    if (!crypto.subtle) {
      notify('unavailable', 'warn');
      phrase.disabled = el('submit').disabled = el('manage').disabled = true;
    }
  }

  function render() {
    const page = route();
    const demo = page === 'sim';
    const live = page === 'profile';
    for (const link of document.querySelectorAll('[data-route]')) {
      if (link.dataset.route === page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    el('title').textContent = t(demo ? 'title' : page);
    el('intro').textContent = t(demo ? 'intro' : live ? 'personal' : 'methodIntro');
    el('label').hidden = !demo && !live;
    el('label').textContent = t(demo ? 'simulated' : 'session');
    el('try').hidden = live;
    el('options').hidden = !live;
    el('simulator').hidden = !demo;
    el('live').hidden = !live;
    el('method').hidden = page !== 'method';
    if (page === 'method') View.method();
    if (live) renderLive();
    current = demo ? runScenario() : live && !training ? last : null;
    el('analysis').hidden = !current;
    if (current) {
      View.analysis(current.result, current.labels, current.description);
    } else {
      el('rows').replaceChildren();
      el('holdRows').replaceChildren();
      el('chart').replaceChildren();
      el('tooltip').replaceChildren();
      el('chart').onpointermove = el('chart').onkeydown = el('chart').onclick = null;
    }
    refreshPlot();
  }

  function clearSession(imported = null) {
    account = imported;
    training = account ? null : 'primary';
    active = 'primary';
    last = null;
    samples = [];
    recent = [];
    attempt = 0;
    message = account ? 'ready' : 'manual';
    tone = '';
    el('reveal').checked = false;
    capture.clear();
    render();
  }

  async function enroll({ value, gaps, holds, source }) {
    const weak = Rhythm.exclusions(value);
    if (weak.length < 7 || weak.length > 63 || weak.filter(x => !x).length < 3) {
      return notify('range', 'warn');
    }
    if (source !== 'typed' || !Rhythm.complete({ gaps, holds }, weak.length))
      return notify('needTyped', 'warn');
    if (!account) account = await Vault.create(value);
    else if ((await Vault.phraseHash(value, account.salt)) !== account.hash)
      return notify('wrong', 'warn');
    samples.push({ gaps, holds });
    if (samples.length < Rhythm.samplesRequired) {
      notify('saved', 'good');
      return;
    }
    const template = Rhythm.train(samples, weak);
    const key = training === 'primary' ? await Vault.issueKey(account) : null;
    active = training;
    account.templates[active] = template;
    samples = [];
    training = null;
    notify('ready', 'good');
    if (key) showKey(key);
  }

  async function verify({ value, gaps, holds, source }) {
    const reveal = el('reveal').checked;
    el('reveal').checked = false;
    if ((await Vault.phraseHash(value, account.salt)) !== account.hash) last = noEvidence('denied');
    else if (source === 'paste') last = noEvidence('paste');
    else if (
      source !== 'typed' ||
      !Rhythm.complete({ gaps, holds }, account.templates[active].pairs.length)
    ) {
      last = noEvidence('missing');
    } else {
      const labels = reveal && route() === 'profile' ? Array.from(value) : null;
      last = compare(account.templates[active], { gaps, holds }, labels);
    }
    const { match, score, reason } = last.result;
    recent.unshift({ id: ++attempt, context: active, match, score, reason });
    recent.length = Math.min(recent.length, 4);
    notify('manual');
  }

  async function submit() {
    if (busy || !phrase.value || !crypto.subtle) return;
    if (capture.holding()) return notify('release', 'warn');
    const sample = capture.read();
    capture.clear();
    busy = true;
    const controls = [
      phrase,
      el('submit'),
      el('context'),
      el('manage'),
      el('cancel'),
      el('paste'),
      el('reveal'),
    ];
    controls.forEach(control => {
      control.disabled = true;
    });
    try {
      if (training) await enroll(sample);
      else await verify(sample);
    } catch {
      notify('unavailable', 'warn');
    } finally {
      busy = false;
      controls.forEach(control => {
        control.disabled = false;
      });
      render();
      if (!modal.open && route() === 'profile') phrase.focus({ preventScroll: true });
    }
  }

  function show(title, html) {
    el('modalTitle').textContent = t(title);
    el('body').innerHTML = html;
    el('alert').textContent = '';
    if (!modal.open) modal.showModal();
  }

  function showKey(key) {
    show(
      'keyTitle',
      `<p>${t('keyHint')}</p><code id="secret"></code>
      <div class="actions"><button class="button" id="copy">${t('copy')}</button>
      <button class="button primary" id="finish">${t('ok')}</button></div>`
    );
    el('secret').textContent = key;
    el('copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(key);
        if (el('copy')) el('copy').textContent = t('copied');
      } catch {
        el('alert').textContent = t('copyHint');
      }
    };
    el('finish').onclick = () => modal.close();
  }

  function explain() {
    if (!current) return;
    const { result, description, rawScore } = current;
    const limited = result.rows?.filter(r => !r.weak).length < 5;
    show(
      'why',
      `<p>${t('result_' + description)}</p>
      ${
        rawScore == null
          ? ''
          : `<p>${t('rawScore')} <b>${rawScore.toFixed(1)}%</b></p>
      <p>${t(limited ? 'fewer' : 'explanation')}</p><p>${t('rule')}</p>`
      }
      <p>${t('caution')}</p>`
    );
  }

  function settings() {
    const actions = ['import', 'reset'];
    if (!training) {
      actions.unshift('export');
      if (Object.keys(account.templates).length < contexts.length) actions.unshift('add');
    }
    show(
      'manage',
      `<p>${t('hint3')}</p>` +
        actions
          .map(
            name =>
              `<button class="button ${name === 'reset' ? 'danger' : ''}" data-action="${name}">${t(name)}</button>`
          )
          .join('')
    );
    el('body')
      .querySelectorAll('button')
      .forEach(button => {
        button.onclick = () => manage(button.dataset.action);
      });
  }

  function manage(action) {
    if (action === 'reset') {
      show(
        'reset',
        `<p>${t('confirm')}</p><button class="button danger" id="erase">${t('reset')}</button>`
      );
      el('erase').onclick = () => {
        clearSession();
        modal.close();
      };
      return;
    }
    const button = { add: 'start', export: 'download', import: 'replace' }[action];
    let extra = '';
    if (action === 'import') {
      extra = `<label>${t('file')}<input id="file" type="file" accept=".keyprint,.json"></label>`;
    } else if (action === 'add') {
      const options = contexts
        .filter(name => !account.templates[name])
        .map(name => `<option value="${name}">${t(name)}</option>`);
      extra = `<label>${t('choose')}<select id="choice">${options.join('')}</select></label>`;
    }
    show(
      action,
      `<p>${t(action + 'Hint')}</p>${extra}
      <label>${t('key')}<input id="key" type="password" autocomplete="off" maxlength="80" spellcheck="false"></label>
      <button class="button primary" id="apply">${t(button)}</button>`
    );
    el('apply').onclick = async () => {
      const apply = el('apply');
      apply.disabled = true;
      const key = el('key').value;
      try {
        if (action === 'import') {
          const file = el('file').files[0];
          if (!file || file.size > 65536) throw new Error('Invalid file');
          const imported = await Vault.open(await file.text(), key);
          if (!apply.isConnected || !modal.open) return;
          clearSession(imported);
        } else if (action === 'export') {
          const file = await Vault.seal(account, key);
          if (!apply.isConnected || !modal.open) return;
          download('profile.keyprint', file, 'application/octet-stream');
        } else {
          await Vault.checkKey(account, key);
          if (!apply.isConnected || !modal.open) return;
          training = el('choice').value;
          samples = [];
          last = null;
          notify('manual');
          render();
        }
        modal.close();
      } catch {
        if (apply.isConnected) el('alert').textContent = t('failed');
        apply.disabled = false;
      }
    };
  }

  document.querySelectorAll('[data-icon]').forEach(node => {
    node.outerHTML = icon(node.dataset.icon);
  });
  el('why').onclick = explain;
  el('csv').onclick = exportRows;
  el('manage').onclick = () => {
    capture.clear();
    settings();
  };
  function pilotInfo() {
    show(
      'pilot',
      `<p>${t('pilotIntro')}</p><p>${t('pilotGuide')}</p>
      <code class="instructions">python -m pip install -r pilot/requirements.txt
python -m pilot</code><p>${t('pilotFeedback')}</p>`
    );

    // A fork deployed at its default project Pages URL links back to its own repo.
    const owner = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i)?.[1];
    const project = location.pathname.split('/')[1];
    if (!owner || !/^[\w-][\w.-]*$/.test(project) || project === 'index.html') return;
    const url = 'https://github.com/' + owner + '/' + project;
    for (const [label, suffix] of [
      ['guideLink', '/blob/HEAD/pilot/README.md'],
      ['issueLink', '/issues/new?template=server-test.yml'],
    ]) {
      const link = document.createElement('a');
      link.className = 'button';
      link.textContent = t(label);
      link.href = url + suffix;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      el('body').append(link);
    }
  }

  el('pilot').onclick = pilotInfo;
  el('close').onclick = () => modal.close();
  modal.addEventListener('close', () => {
    el('body').replaceChildren();
    el('alert').textContent = '';
    if (route() === 'profile') phrase.focus({ preventScroll: true });
  });
  el('lang').onclick = () => {
    const ka = document.documentElement.lang !== 'ka';
    document.documentElement.lang = ka ? 'ka' : 'en';
    el('lang').textContent = ka ? 'EN' : 'KA';
    el('lang').title = ka ? 'English' : 'ქართული';
    View.translate();
    render();
  };
  el('lang').title = 'ქართული';
  el('theme').onclick = () => {
    const light = document.documentElement.classList.toggle('light');
    el('theme').innerHTML = icon(light ? 'moon' : 'sun');
  };
  function restore() {
    el('speed').value = 100;
    el('pause').value = 0;
  }
  el('speed').oninput = el('pause').oninput = render;
  el('restore').onclick = () => {
    restore();
    render();
  };
  el('tune').onclick = () => {
    el('controls').hidden = !el('controls').hidden;
    el('tune').setAttribute('aria-expanded', !el('controls').hidden);
    if (el('controls').hidden) {
      restore();
      render();
    }
  };
  el('scenarios').onclick = event => {
    const button = event.target.closest('[data-case]');
    if (!button) return;
    scenario = button.dataset.case;
    restore();
    if (scenario === 'pasted') {
      el('controls').hidden = true;
      el('tune').setAttribute('aria-expanded', false);
    }
    el('calibrated').checked = false;
    render();
  };
  el('calibrated').onchange = render;
  el('raw').onclick = () => {
    adjusted = false;
    refreshPlot();
  };
  el('adjusted').onclick = () => {
    adjusted = true;
    refreshPlot();
  };
  el('context').onchange = event => {
    active = event.target.value;
    last = null;
    capture.clear();
    notify('manual');
    render();
    phrase.focus();
  };
  el('clear').onclick = () => {
    capture.clear();
    changed('clear');
    phrase.focus();
  };
  el('paste').onclick = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (route() === 'profile' && !training && !busy && !modal.open) capture.paste(text);
    } catch {
      notify('clipboard');
    }
    phrase.focus();
  };
  el('submit').onclick = submit;
  el('cancel').onclick = () => {
    capture.clear();
    training = null;
    samples = [];
    notify('manual');
    render();
  };
  window.addEventListener('hashchange', () => {
    if (modal.open) modal.close();
    if (last) last.labels = null;
    capture.clear();
    el('reveal').checked = false;
    adjusted = false;
    render();
    window.scrollTo(0, 0);
  });
  new ResizeObserver(refreshPlot).observe(el('chart'));
  View.translate();
  render();
})();
