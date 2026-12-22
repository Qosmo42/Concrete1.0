const View = (() => {
  'use strict';

  const paths = {
    pulse: 'M2 12h5l3-9 4 18 3-9h5',
    wave: 'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
    person: 'M20 21v-2a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    users:
      'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 3a4 4 0 0 1 0 8m1 4q4 1 4 6',
    book: 'M12 6q-4-3-10-2v15q7-1 10 2 3-3 10-2V4q-6-1-10 2v15',
    shield: 'M12 2Q9 5 3.5 5.5V11Q4 18 12 22q8-4 8.5-11V5.5Q15 5 12 2Z M8.5 12l2.5 2.5 5-5',
    sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    moon: 'M20.8 14.5A9 9 0 0 1 9.5 3.2 9 9 0 1 0 20.8 14.5Z',
    keyboard:
      'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2 M5.4 9h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1 M5.4 12h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1 M8 15.4h8',
    clipboard: 'M9 5H6q-2 0-2 2v13q0 2 2 2h12q2 0 2-2V7q0-2-2-2h-3M9 3h6v4H9ZM8 12h8m-8 4h5',
    arrow: 'M4 12h16m-7-7 7 7-7 7',
    info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 16v-5m0-4v.2',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.2M3 12h.2M3 18h.2',
    check: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M7.5 12l3 3 6-6',
    download: 'M12 3v12m-5-5 5 5 5-5 M4 15v4q0 2 2 2h12q2 0 2-2v-4',
    enter: 'M21 5v9H4m5-5-5 5 5 5',
    x: 'M6 6l12 12M6 18 18 6',
    lock: 'M7 11V8a5 5 0 1 1 10 0v3M5 11h14v10H5ZM12 15v2',
    settings:
      'M3 6h4m4 0h10M3 18h10m4 0h4M11 6a2 2 0 1 0-4 0 2 2 0 0 0 4 0M17 18a2 2 0 1 0-4 0 2 2 0 0 0 4 0',
    mark: 'M2 12a10 10 0 1 1 20 0v3M3 17q2-2 2-5a7 7 0 0 1 14 0q0 5 1 6M5 20q3-4 3-8a4 4 0 0 1 8 0q0 5 1 9M12 12q0 6-2.5 10',
  };
  function icon(name) {
    return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="${paths[name]}"/></svg>`;
  }

  const byId = id => document.getElementById(id);
  const text = key => strings[key][document.documentElement.lang === 'ka' ? 1 : 0];
  const round = value => value.toFixed(1);
  const signed = value => (value > 0 ? '+' : '') + round(value);
  const escaped = value =>
    String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const visible = char => (char === ' ' ? '␣' : escaped(char));

  function translate() {
    document.querySelectorAll('[data-i]').forEach(el => {
      el.textContent = text(el.dataset.i);
    });
    document.querySelectorAll('[data-title]').forEach(el => {
      const label = text(el.dataset.title);
      el.title = label;
      el.setAttribute('aria-label', label);
    });
  }

  function gauge(score) {
    const value = score == null ? '—' : Math.round(score);
    const ticks = Array.from({ length: 100 }, (_, i) => {
      const length = i % 5 === 0 ? 9 : 5;
      const color = i < value ? 'var(--tone)' : 'var(--grid)';
      return `<path d="M120 6v${length}" stroke="${color}" stroke-width="1.65" transform="rotate(${i * 3.6} 120 120)"/>`;
    });
    return `<svg viewBox="0 0 240 240" role="img" aria-label="${text('score')} ${value}">
      ${ticks.join('')}
      <circle cx="120" cy="120" r="94" fill="none" stroke="var(--grid)" stroke-width="10"/>
      <circle cx="120" cy="120" r="94" fill="none" class="ring" pathLength="100"
        stroke="var(--tone)" stroke-linecap="round" stroke-width="10"
        stroke-dasharray="${score || 0} 100" transform="rotate(-90 120 120)" opacity="${score ? 1 : 0}"/>
      <text x="120" y="126" text-anchor="middle">${value}${score == null ? '' : '<tspan class="suffix">%</tspan>'}</text>
      <text x="120" y="153" text-anchor="middle" class="dial-label">${text(score == null ? 'short' : 'score')}</text>
    </svg>`;
  }

  function drawTable(rows, labels, hold = false) {
    const header = [
      'pair',
      'reference',
      'measured',
      'adjusted',
      'delta',
      'tolerance',
      'score',
      'evidence',
    ];
    if (hold) header.splice(0, 5, 'keyName', 'reference', 'measured', 'difference');
    byId(hold ? 'holdColumns' : 'columns').innerHTML = header
      .map(k => `<th scope="col">${text(k)}</th>`)
      .join('');
    byId(hold ? 'holdRows' : 'rows').innerHTML = rows
      .map((r, i) => {
        const color = r.weak ? 'muted' : r.error > 1 ? 'warn' : 'good';
        const status = r.weak ? 'excluded' : r.error > 1 ? 'outRange' : 'inRange';
        const key = labels ? `<span class="key">${visible(labels[i])}</span>` : '#' + (i + 1);
        const pair = hold
          ? key
          : labels
            ? `<span class="key">${visible(labels[i])}</span><span class="arrow">→</span><span class="key">${visible(labels[i + 1])}</span>`
            : `#${i + 1} → ${i + 2}`;
        const bar = `<svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
        <rect width="100" height="6" rx="3" fill="var(--grid)"/>
        <rect width="${r.similarity}" height="6" rx="3" fill="currentColor" class="${color}"/></svg>`;
        return `<tr>
        <td>${pair}</td><td>${round(r.baseline)}</td><td>${round(r.observed)}</td>
        ${hold ? '' : '<td>' + round(r.adjusted) + '</td>'}<td class="${color}">${signed(r.adjusted - r.baseline)}</td>
        <td>±${round(r.tolerance)}</td>
        <td><div class="similarity">${r.weak ? '—' : bar + Math.round(r.similarity) + '%'}</div></td>
        <td><span class="status ${color}">${text(status)}</span></td></tr>`;
      })
      .join('');
    byId('tableNote').textContent = text('footnote');
  }

  // Each segment stays between its two sample heights. The dots are the data.
  function curve(points) {
    let path = `M${points[0].join(' ')}`;
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      const control = (x1 - x0) * 0.42;
      path += ` C${x0 + control} ${y0} ${x1 - control} ${y1} ${x1} ${y1}`;
    }
    return path;
  }

  function plot(rows, labels, adjusted) {
    const chart = byId('chart');
    const tip = byId('tooltip');
    const value = adjusted ? 'adjusted' : 'observed';
    byId('observed').textContent = text(adjusted ? 'aligned' : 'observed');
    const h = chart.clientHeight;
    const compact = chart.clientWidth < 520;
    const left = compact ? 31 : 41;
    const length = rows.length;
    const width = Math.max(chart.clientWidth, left + (length - 1) * (compact ? 29 : 43) + 21);
    const step = (width - left - 21) / (length - 1);
    const x = i => left + i * step;
    const peak = Math.max(...rows.flatMap(r => [r.baseline, r[value]]));
    const floor = Math.min(...rows.flatMap(r => [r.baseline, r[value]]));
    const interval = [10, 20, 25, 40, 50, 75, 100, 150, 200, 250, 500, 750, 1000, 1500].find(
      v => peak - floor <= v * 3.5
    );
    const min = Math.max(0, Math.floor(floor / interval - 0.15) * interval);
    const steps = Math.max(3, Math.ceil((peak - min) / interval + 0.12));
    const bottom = h - 35;
    const y = t => bottom - ((t - min) / (steps * interval)) * (bottom - 21);
    const grid = Array.from({ length: steps + 1 }, (_, i) => {
      const label = min + i * interval;
      return `<text x="${left - 12}" y="${y(label) + 4}" text-anchor="end">${label}</text>
        <path d="M${left} ${y(label)}H${width - 14}" class="guide"/>`;
    });
    const pair = i => (labels ? visible(labels[i]) + '→' + visible(labels[i + 1]) : String(i + 1));
    const ticks = rows.map(
      (r, i) => `<text class="pair" x="${x(i)}" y="${h - 9}" text-anchor="middle">${pair(i)}</text>`
    );
    const series = type => rows.map((r, i) => [x(i), y(r[type])]);
    const base = series('baseline');
    const actual = series(value);
    const dots = (points, color, radius) =>
      points
        .map(
          ([cx, cy]) =>
            `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="var(--panel)" stroke="${color}" stroke-width="2.3"/>`
        )
        .join('');
    chart.innerHTML = `<svg width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" aria-hidden="true">
      <defs><linearGradient id="wash" x2="0" y2="1">
        <stop stop-color="var(--accent)" stop-opacity=".23"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".012"/>
      </linearGradient></defs>
      ${grid.join('')}${ticks.join('')}
      <path d="${curve(actual)} L${x(length - 1)} ${bottom} H${left} Z" fill="url(#wash)"/>
      <path d="${curve(base)}" stroke-width="2.4" stroke-dasharray="6 5" stroke-linecap="round" stroke="var(--violet)" fill="none"/>
      ${dots(base, 'var(--violet)', 3.2)}
      <path d="${curve(actual)}" stroke-width="2.8" stroke="var(--accent)" fill="none"/>
      ${dots(actual, 'var(--accent)', 3.8)}
      <g id="cursor"></g>
    </svg>`;
    let index = -1;
    function inspect(i) {
      index = Math.max(0, Math.min(length - 1, i));
      const r = rows[index];
      const cx = x(index);
      byId('cursor').innerHTML =
        `<path d="M${cx} 12V${bottom}" stroke="var(--sub)" stroke-dasharray="3 4"/>
        <circle cx="${cx}" cy="${y(r[value])}" r="9" fill="var(--accent)" opacity=".25"/>`;
      tip.innerHTML = `<strong>${pair(index)}</strong>
        <span>${text('reference')} · ${round(r.baseline)} ms</span>
        <span>${text(adjusted ? 'adjusted' : 'measured')} · ${round(r[value])} ms</span>`;
      tip.hidden = false;
      const anchor = cx - chart.scrollLeft;
      const pos =
        anchor + tip.offsetWidth + 18 > chart.clientWidth ? anchor - tip.offsetWidth - 15 : anchor + 15;
      tip.style.left = Math.max(0, Math.min(pos, chart.clientWidth - tip.offsetWidth)) + 'px';
    }
    function hide() {
      tip.hidden = true;
      byId('cursor').replaceChildren();
    }
    chart.onpointermove = chart.onclick = event => {
      const local = event.clientX - chart.getBoundingClientRect().left + chart.scrollLeft;
      inspect(Math.round((local - left) / step));
    };
    chart.onpointerleave = chart.onblur = hide;
    chart.onkeydown = event => {
      if (event.key === 'Escape') hide();
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const i = Math.max(0, Math.min(length - 1, index + (event.key === 'ArrowRight' ? 1 : -1)));
      chart.scrollLeft = Math.max(0, x(i) - chart.clientWidth / 2);
      inspect(i);
    };
  }

  function analysis(result, labels, explanation) {
    const rows = result.rows || [];
    const matched = result.match;
    const tone = matched ? 'accent' : result.reason === 'denied' ? 'bad' : 'warn';
    byId('dial').parentNode.style.setProperty('--tone', 'var(--' + tone + ')');
    byId('dial').innerHTML = gauge(result.score);
    const verdict = matched
      ? 'match'
      : rows.length
        ? 'review'
        : result.reason === 'denied'
          ? 'denied'
          : 'absent';
    byId('verdict').innerHTML = icon(matched ? 'check' : 'info') + text(verdict);
    byId('reason').textContent = text('result_' + explanation);
    byId('breakdown').hidden = !rows.length;
    byId('raw').disabled = byId('adjusted').disabled = !rows.length;
    const metric = (label, value) => `<div><dt>${text(label)}</dt><dd>${value}</dd></div>`;
    const count = rows.filter(r => !r.weak).length;
    const mean = rows.reduce((s, r) => s + r.observed, 0) / rows.length;
    const pace = count >= 5 ? signed((result.pace - 1) * 100) + '%' : '—';
    byId('metrics').innerHTML = [
      metric('avg', rows.length ? Math.round(mean) + ' <small>ms</small>' : '—'),
      metric('pace', pace),
      metric('within', rows.length ? `${count - result.outside} <small>/ ${count}</small>` : '—'),
    ].join('');
    byId('tooltip').hidden = true;
    byId('tooltip').replaceChildren();
    const chart = byId('chart');
    chart.scrollLeft = 0;
    if (rows.length) {
      drawTable(rows, labels);
      drawTable(result.holds, labels, true);
      byId('scores').textContent =
        `${text('gapScore')} ${round(result.gapScore)}%  ·  ${text('held')} ${round(result.holdScore)}%`;
    } else {
      chart.onpointermove = chart.onclick = chart.onpointerleave = chart.onblur = chart.onkeydown = null;
      chart.innerHTML = `<div class="empty">${icon('keyboard')}<h3>${text('noPlot')}</h3><p>${text('noData')}</p></div>`;
      byId('rows').replaceChildren();
      byId('holdRows').replaceChildren();
    }
  }

  function cards(entries) {
    return entries
      .map(
        ([glyph, title, body]) => `<article class="panel info">
      ${icon(glyph)}<h2>${text(title)}</h2><p>${text(body)}</p></article>`
      )
      .join('');
  }

  function method() {
    const percent = ([hits, total]) => ((100 * hits) / total).toFixed(2) + '%';
    const people = Object.entries(Benchmarks.cmu).map(
      ([label, group]) =>
        `<tr><td>${text(label)}</td><td>${percent(group.same)}</td><td>${percent(group.other)}</td></tr>`
    );
    const table = Benchmarks.simulated.map(
      ([key, total, ...values]) =>
        `<tr><td>${text(key)}</td>${values.map(n => `<td>${((100 * n) / total).toFixed(1)}%</td>`).join('')}</tr>`
    );
    byId('method').innerHTML = `<div class="explain">${cards([
      ['wave', 'method1', 'detail1'],
      ['pulse', 'method2', 'detail2'],
      ['shield', 'method3', 'detail3'],
    ])}</div>
      <article class="panel details human">
        <div class="detail-head"><h2>${icon('users')}${text('cmu')}</h2><p>${text('cmuIntro')}</p></div>
        <div class="scroll" tabindex="0"><table><thead><tr>
          <th>${text('window')}</th><th>${text('same')}</th><th>${text('otherPerson')}</th>
        </tr></thead><tbody>${people.join('')}</tbody></table></div>
        <p class="footnote">${text('cmuNote')}</p>
      </article>
      <article class="panel details">
        <div class="detail-head"><h2>${icon('list')}${text('study')}</h2></div>
        <div class="scroll" tabindex="0"><table><thead><tr>
          <th>${text('condition')}</th><th>v2.1</th><th>${text('only')}</th><th>Keyprint</th>
        </tr></thead><tbody>${table.join('')}</tbody></table></div>
        <p class="footnote">${text('testNote')}</p>
      </article>
      <article class="panel info details"><p>${text('rule')}</p><p>${text('limits')}</p><p>${text('caution')}</p>
      <a href="#sim" class="button small">${text('sim')}${icon('arrow')}</a></article>`;
  }

  return { byId, text, icon, translate, analysis, plot, cards, method };
})();
