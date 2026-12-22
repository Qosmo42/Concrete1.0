/**
 * Collapsible 4-tab Inspector Drawer:
 * - Scene (preset switcher, HUD title/artist, theme colors, bloom & camera energy)
 * - Patchbay (grouped signal pickers, live 60fps meters, native <details> wire shapers)
 * - Signals (live monitor of ALL discovered DAW signals + quick Route →)
 * - Export (save/load patch.json, download signals.json + signals.bin, Phase 3 MP4 slot)
 */

import { isWebCodecsSupported } from '../core/mp4Exporter.js';
import { NOTE_MOTION_MODES, createDefaultRoute, nextRouteColor } from '../core/routeEvaluator.js';
import { PALETTE_PRESETS } from '../core/palettes.js';

const KIND_GROUPS = [
  ['Master', (s) => s.groupName === 'Master'],
  ['Drums / Pulses', (s) => s.kind === 'pulse' && s.groupName !== 'Master'],
  ['MIDI Notes', (s) => s.kind === 'notes'],
  ['Automation / CC', (s) => s.kind === 'curve'],
  ['Audio Envelopes', (s) => s.kind === 'envelope'],
  ['Audio Transients', (s) => s.kind === 'transient'],
  ['Oscilloscopes', (s) => s.kind === 'waveform'],
];

function groupSignalsForSelect(catalog, inputKind) {
  const allowed = catalog.filter((s) => {
    if (inputKind === 'notes') return s.kind === 'notes';
    if (inputKind === 'waveform') return s.kind === 'waveform';
    return s.kind === 'scalar' || s.kind === 'pulse' || s.kind === 'envelope' || s.kind === 'transient' || s.kind === 'curve';
  });

  const groups = [];
  const seen = new Set();
  for (const [label, fn] of KIND_GROUPS) {
    const items = allowed.filter((s) => !seen.has(s.id) && fn(s));
    if (items.length > 0) {
      items.forEach((it) => seen.add(it.id));
      groups.push({ label, items });
    }
  }
  const rest = allowed.filter((s) => !seen.has(s.id));
  if (rest.length > 0) groups.push({ label: 'Other', items: rest });
  return groups;
}

export function createInspector({
  presets,
  onSelectPreset,
  onThemeChange,
  onHudMetaChange,
  onPatchChange,
  onDownloadPatch,
  onUploadPatch,
  onDownloadBundle,
  onExportMp4,
  onCancelExport,
}) {
  const drawer = document.getElementById('inspector-drawer');
  const tabBtns = Array.from(drawer.querySelectorAll('[role="tab"]'));
  const panels = {
    scene: document.getElementById('panel-scene'),
    patchbay: document.getElementById('panel-patchbay'),
    signals: document.getElementById('panel-signals'),
    export: document.getElementById('panel-export'),
  };

  let activeTab = 'scene';
  let patchMeters = {}; // inputId -> { combinedEl, routes: Array<fillEl> }
  let signalMeters = []; // { id, kind, fillEl, valEl }
  let currentBundle = null;
  let currentPreset = presets[0];
  let currentRoutes = {};
  let signalFilter = 'all';

  function switchTab(name) {
    activeTab = name;
    for (const btn of tabBtns) {
      const match = btn.dataset.tab === name;
      btn.setAttribute('aria-selected', match ? 'true' : 'false');
    }
    for (const [k, panel] of Object.entries(panels)) {
      panel.hidden = k !== name;
    }
  }

  for (const btn of tabBtns) {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  }

  // ---- SCENE TAB ----
  function renderSceneTab({ preset, theme, artist, title, hudVisible }) {
    currentPreset = preset;
    const el = panels.scene;
    el.innerHTML = '';

    const presetWrap = document.createElement('div');
    presetWrap.className = 'panel-section';
    presetWrap.innerHTML = '<h2>Visual Preset</h2>';
    const grid = document.createElement('div');
    grid.className = 'preset-grid';
    for (const p of presets) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `preset-card${p.id === preset.id ? ' is-selected' : ''}`;
      card.innerHTML = `<strong>${p.name}</strong><span>${p.description}</span>`;
      card.addEventListener('click', () => onSelectPreset(p.id));
      grid.appendChild(card);
    }
    presetWrap.appendChild(grid);
    el.appendChild(presetWrap);

    const hudWrap = document.createElement('div');
    hudWrap.className = 'panel-section';
    hudWrap.innerHTML = `
      <h2>Track Card HUD</h2>
      <label class="field"><span>Title</span><input id="inp-hud-title" type="text" value="${escapeAttr(title)}" /></label>
      <label class="field"><span>Artist</span><input id="inp-hud-artist" type="text" value="${escapeAttr(artist)}" /></label>
      <label class="check-field"><input id="chk-hud-vis" type="checkbox" ${hudVisible ? 'checked' : ''} /><span>Show HUD overlay</span></label>
    `;
    hudWrap.querySelector('#inp-hud-title').addEventListener('input', (e) => onHudMetaChange({ title: e.target.value }));
    hudWrap.querySelector('#inp-hud-artist').addEventListener('input', (e) => onHudMetaChange({ artist: e.target.value }));
    hudWrap.querySelector('#chk-hud-vis').addEventListener('change', (e) => onHudMetaChange({ visible: e.target.checked }));
    el.appendChild(hudWrap);

    const lookWrap = document.createElement('div');
    lookWrap.className = 'panel-section';
    lookWrap.innerHTML = `
      <h2>Look &amp; Colors</h2>
      <label class="field">
        <span>Color Theme</span>
        <select id="sel-palette"></select>
      </label>
      <div class="color-row">
        <label class="color-field"><span>Accent 1</span><input id="inp-col-a" type="color" value="${escapeAttr(theme.accent)}" /></label>
        <label class="color-field"><span>Accent 2</span><input id="inp-col-b" type="color" value="${escapeAttr(theme.accent2)}" /></label>
        <label class="color-field"><span>Sky / BG</span><input id="inp-col-bg" type="color" value="${escapeAttr(theme.bg)}" /></label>
      </div>
      <label class="slider-field">
        <div class="slider-head"><span>Bloom Glow</span><span class="mono" id="val-bloom">${Number(theme.bloomStrength).toFixed(2)}</span></div>
        <input id="inp-bloom" type="range" min="0" max="1.2" step="0.02" value="${theme.bloomStrength}" />
      </label>
      <label class="slider-field">
        <div class="slider-head"><span>Camera Energy</span><span class="mono" id="val-cam">${Number(theme.cameraEnergy).toFixed(2)}</span></div>
        <input id="inp-cam" type="range" min="0" max="2" step="0.05" value="${theme.cameraEnergy}" />
      </label>
    `;
    const colAInp = lookWrap.querySelector('#inp-col-a');
    const colBInp = lookWrap.querySelector('#inp-col-b');
    const colBgInp = lookWrap.querySelector('#inp-col-bg');
    const palSel = lookWrap.querySelector('#sel-palette');

    const customOpt = document.createElement('option');
    customOpt.value = '';
    customOpt.textContent = 'Custom';
    palSel.appendChild(customOpt);
    for (const pal of PALETTE_PRESETS) {
      const opt = document.createElement('option');
      opt.value = pal.id;
      opt.textContent = pal.name;
      palSel.appendChild(opt);
    }

    const syncPaletteSelect = () => {
      const a = colAInp.value.toLowerCase();
      const b = colBInp.value.toLowerCase();
      const bg = colBgInp.value.toLowerCase();
      const match = PALETTE_PRESETS.find(
        (pal) =>
          pal.accent.toLowerCase() === a &&
          pal.accent2.toLowerCase() === b &&
          pal.bg.toLowerCase() === bg
      );
      palSel.value = match ? match.id : '';
    };

    palSel.addEventListener('change', () => {
      const pal = PALETTE_PRESETS.find((p) => p.id === palSel.value);
      if (!pal) return;
      colAInp.value = pal.accent;
      colBInp.value = pal.accent2;
      colBgInp.value = pal.bg;
      onThemeChange({ accent: pal.accent, accent2: pal.accent2, bg: pal.bg });
    });
    syncPaletteSelect();

    colAInp.addEventListener('input', (e) => {
      onThemeChange({ accent: e.target.value });
      syncPaletteSelect();
    });
    colBInp.addEventListener('input', (e) => {
      onThemeChange({ accent2: e.target.value });
      syncPaletteSelect();
    });
    colBgInp.addEventListener('input', (e) => {
      onThemeChange({ bg: e.target.value });
      syncPaletteSelect();
    });
    const valBloom = lookWrap.querySelector('#val-bloom');
    lookWrap.querySelector('#inp-bloom').addEventListener('input', (e) => {
      const v = Number.parseFloat(e.target.value);
      valBloom.textContent = v.toFixed(2);
      onThemeChange({ bloomStrength: v });
    });
    const valCam = lookWrap.querySelector('#val-cam');
    lookWrap.querySelector('#inp-cam').addEventListener('input', (e) => {
      const v = Number.parseFloat(e.target.value);
      valCam.textContent = v.toFixed(2);
      onThemeChange({ cameraEnergy: v });
    });
    el.appendChild(lookWrap);
  }

  // ---- PATCHBAY TAB (Multi-source routing + per-route color/boost/shaper) ----
  function populateSignalOptions(select, catalog, inputKind, selectedId) {
    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = '— Unassigned —';
    select.appendChild(noneOpt);

    const groups = groupSignalsForSelect(catalog, inputKind);
    for (const g of groups) {
      const og = document.createElement('optgroup');
      og.label = g.label;
      for (const s of g.items) {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = s.label;
        if (s.id === selectedId) opt.selected = true;
        og.appendChild(opt);
      }
      select.appendChild(og);
    }
  }

  function renderPatchbayTab({ bundle, preset, routes }) {
    currentBundle = bundle;
    currentPreset = preset;
    currentRoutes = routes || {};
    patchMeters = {};

    const el = panels.patchbay;
    el.innerHTML = '';

    if (!bundle) {
      el.innerHTML = '<p class="muted-note">Load a project or click <strong>Try Demo</strong> to wire signals.</p>';
      return;
    }

    const intro = document.createElement('p');
    intro.className = 'muted-note';
    intro.innerHTML = `Route <strong>one or more</strong> signals to each <strong>${preset.name}</strong> target. Stack multiple colored MIDI tracks on keyboards or combine drum/audio sources.`;
    el.appendChild(intro);

    for (const input of preset.inputs) {
      const card = document.createElement('div');
      card.className = 'wire-card';

      const header = document.createElement('div');
      header.className = 'wire-header';
      const label = document.createElement('span');
      label.className = 'wire-label';
      label.textContent = input.label;
      const badge = document.createElement('span');
      badge.className = 'wire-kind';
      badge.textContent = input.kind;
      header.append(label, badge);
      card.appendChild(header);

      // Combined output meter bar for scalar/notes inputs
      let combinedEl = null;
      if (input.kind !== 'waveform') {
        const meterTrack = document.createElement('div');
        meterTrack.className = 'meter-track combined';
        combinedEl = document.createElement('div');
        combinedEl.className = 'meter-fill';
        meterTrack.appendChild(combinedEl);
        card.appendChild(meterTrack);
      }

      const routeList = currentRoutes[input.id] || [];
      currentRoutes[input.id] = routeList;
      const routeMeterEls = [];

      const listWrap = document.createElement('div');
      listWrap.className = 'route-list';

      routeList.forEach((route, rIdx) => {
        const row = document.createElement('div');
        row.className = 'route-item';

        const topRow = document.createElement('div');
        topRow.className = 'route-top-row';

        if (input.kind === 'notes' || input.kind === 'waveform') {
          const colorInp = document.createElement('input');
          colorInp.type = 'color';
          colorInp.className = 'route-color';
          colorInp.value = route.color || nextRouteColor(rIdx);
          colorInp.title = 'Route color';
          colorInp.setAttribute('aria-label', `Color for route ${rIdx + 1} of ${input.label}`);
          colorInp.addEventListener('input', () => {
            route.color = colorInp.value;
            onPatchChange(currentRoutes);
          });
          topRow.appendChild(colorInp);
        }

        const select = document.createElement('select');
        select.setAttribute('aria-label', `Signal ${rIdx + 1} for ${input.label}`);
        populateSignalOptions(select, bundle.catalog, input.kind, route.source || '');
        select.addEventListener('change', () => {
          route.source = select.value;
          onPatchChange(currentRoutes);
        });
        topRow.appendChild(select);

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'btn btn-icon btn-sm';
        rmBtn.textContent = '✕';
        rmBtn.title = 'Remove route';
        rmBtn.setAttribute('aria-label', `Remove route ${rIdx + 1} from ${input.label}`);
        rmBtn.addEventListener('click', () => {
          routeList.splice(rIdx, 1);
          onPatchChange(currentRoutes);
          renderPatchbayTab({ bundle, preset, routes: currentRoutes });
        });
        topRow.appendChild(rmBtn);
        row.appendChild(topRow);

        // Per-route live meter bar
        const rTrack = document.createElement('div');
        rTrack.className = 'meter-track thin';
        const rFill = document.createElement('div');
        rFill.className = 'meter-fill';
        if (route.color) {
          rFill.style.background = route.color;
        }
        rTrack.appendChild(rFill);
        row.appendChild(rTrack);
        routeMeterEls.push(rFill);

        if (input.kind === 'notes' || input.kind === 'waveform') {
          const levelKey = input.kind === 'notes' ? 'boost' : 'gain';
          const levelLabel = input.kind === 'notes' ? 'Intensity' : 'Gain';
          const curVal = route[levelKey] ?? 1.0;
          const slWrap = document.createElement('label');
          slWrap.className = 'slider-field compact route-inline-slider';
          slWrap.innerHTML = `
            <div class="slider-head"><span>${levelLabel}</span><span class="mono">${Number(curVal).toFixed(2)}</span></div>
            <input type="range" min="0.2" max="2.0" step="0.05" value="${curVal}" />
          `;
          const valSpan = slWrap.querySelector('.mono');
          const rangeInp = slWrap.querySelector('input[type="range"]');
          rangeInp.addEventListener('input', () => {
            const v = Number.parseFloat(rangeInp.value);
            valSpan.textContent = v.toFixed(2);
            route[levelKey] = v;
            onPatchChange(currentRoutes);
          });
          row.appendChild(slWrap);
          if (input.kind === 'notes') {
            const motionRow = document.createElement('label');
            motionRow.className = 'route-motion-row';
            const motionLbl = document.createElement('span');
            motionLbl.textContent = 'Motion';
            const motionSel = document.createElement('select');
            motionSel.className = 'route-motion-select';
            motionSel.setAttribute('aria-label', `Motion mode for route ${rIdx + 1} of ${input.label}`);
            const curMotion = route.motion || 'alive';
            for (const mode of NOTE_MOTION_MODES) {
              const opt = document.createElement('option');
              opt.value = mode.id;
              opt.textContent = mode.label;
              if (mode.id === curMotion) opt.selected = true;
              motionSel.appendChild(opt);
            }
            motionSel.addEventListener('change', () => {
              route.motion = motionSel.value;
              onPatchChange(currentRoutes);
            });
            motionRow.append(motionLbl, motionSel);
            row.appendChild(motionRow);
          }
        } else {
          // Per-wire scalar shaper inside native <details> (NO headings inside <summary>!)
          const details = document.createElement('details');
          details.className = 'shaper-details';
          const summary = document.createElement('summary');
          summary.textContent = 'Shape wire (gate, curve, gain)';
          details.appendChild(summary);

          const body = document.createElement('div');
          body.className = 'shaper-body';
          body.innerHTML = `
            <label class="slider-field compact">
              <div class="slider-head"><span>Gate</span><span class="mono" data-v="gate">${Number(route.gate ?? 0).toFixed(2)}</span></div>
              <input type="range" min="0" max="0.8" step="0.01" data-k="gate" value="${route.gate ?? 0}" />
            </label>
            <label class="slider-field compact">
              <div class="slider-head"><span>Softness</span><span class="mono" data-v="gateSoftness">${Number(route.gateSoftness ?? 0.08).toFixed(2)}</span></div>
              <input type="range" min="0.01" max="0.4" step="0.01" data-k="gateSoftness" value="${route.gateSoftness ?? 0.08}" />
            </label>
            <label class="slider-field compact">
              <div class="slider-head"><span>Curve</span><span class="mono" data-v="curve">${Number(route.curve ?? 1).toFixed(2)}</span></div>
              <input type="range" min="0.25" max="3" step="0.05" data-k="curve" value="${route.curve ?? 1}" />
            </label>
            <label class="slider-field compact">
              <div class="slider-head"><span>Gain</span><span class="mono" data-v="gain">${Number(route.gain ?? 1).toFixed(2)}</span></div>
              <input type="range" min="0" max="3" step="0.05" data-k="gain" value="${route.gain ?? 1}" />
            </label>
            <div class="shaper-row">
              <label class="check-field"><input type="checkbox" data-k="invert" ${route.invert ? 'checked' : ''} /><span>Invert</span></label>
              <button type="button" class="btn btn-sm" data-reset>Reset</button>
            </div>
          `;

          for (const slider of body.querySelectorAll('input[type="range"]')) {
            const k = slider.dataset.k;
            const vEl = body.querySelector(`[data-v="${k}"]`);
            slider.addEventListener('input', () => {
              const val = Number.parseFloat(slider.value);
              vEl.textContent = val.toFixed(2);
              route[k] = val;
              onPatchChange(currentRoutes);
            });
          }
          const inv = body.querySelector('input[data-k="invert"]');
          inv.addEventListener('change', () => {
            route.invert = inv.checked;
            onPatchChange(currentRoutes);
          });
          body.querySelector('[data-reset]').addEventListener('click', () => {
            Object.assign(route, createDefaultRoute('scalar', route.source || '', 0));
            onPatchChange(currentRoutes);
            renderPatchbayTab({ bundle, preset, routes: currentRoutes });
          });
          details.appendChild(body);
          row.appendChild(details);
        }

        listWrap.appendChild(row);
      });

      card.appendChild(listWrap);

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'btn btn-sm btn-add-route';
      addBtn.textContent = '+ Add Source';
      addBtn.addEventListener('click', () => {
        const nextRoute = createDefaultRoute(input.kind, '', routeList.length);
        routeList.push(nextRoute);
        onPatchChange(currentRoutes);
        renderPatchbayTab({ bundle, preset, routes: currentRoutes });
      });
      card.appendChild(addBtn);

      patchMeters[input.id] = { combinedEl, routeEls: routeMeterEls };
      el.appendChild(card);
    }
  }

  // ---- SIGNALS MONITOR TAB ----
  function renderSignalsTab(bundle) {
    currentBundle = bundle;
    signalMeters = [];
    const el = panels.signals;
    el.innerHTML = '';

    if (!bundle) {
      el.innerHTML = '<p class="muted-note">No signals extracted yet.</p>';
      return;
    }

    const filterRow = document.createElement('div');
    filterRow.className = 'filter-row';
    const filters = ['all', 'pulse', 'notes', 'curve', 'envelope', 'transient', 'waveform'];
    for (const f of filters) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `chip-filter${signalFilter === f ? ' is-active' : ''}`;
      b.textContent = f;
      b.addEventListener('click', () => {
        signalFilter = f;
        renderSignalsTab(bundle);
      });
      filterRow.appendChild(b);
    }
    el.appendChild(filterRow);

    const list = document.createElement('div');
    list.className = 'signals-list';
    const shown = bundle.catalog.filter((s) => signalFilter === 'all' || s.kind === signalFilter);
    for (const s of shown) {
      const row = document.createElement('div');
      row.className = 'signal-row';

      const top = document.createElement('div');
      top.className = 'signal-row-top';
      const title = document.createElement('span');
      title.className = 'signal-name';
      title.textContent = s.label;
      const val = document.createElement('span');
      val.className = 'mono signal-val';
      val.textContent = s.kind === 'waveform' ? 'WAVE' : s.kind === 'bands' ? 'BANDS' : '0.00';
      top.append(title, val);
      row.appendChild(top);

      if (s.kind !== 'bands' && s.kind !== 'waveform') {
        const track = document.createElement('div');
        track.className = 'meter-track thin';
        const fill = document.createElement('div');
        fill.className = 'meter-fill';
        track.appendChild(fill);
        row.appendChild(track);
        signalMeters.push({ id: s.id, kind: s.kind, fillEl: fill, valEl: val });
      }

      // Quick Route → dropdown for compatible targets on current preset
      const compatible = (currentPreset?.inputs || []).filter((inp) => {
        if (s.kind === 'notes') return inp.kind === 'notes';
        if (s.kind === 'waveform') return inp.kind === 'waveform';
        return inp.kind === 'scalar' && s.kind !== 'bands';
      });
      if (compatible.length > 0) {
        const routeSel = document.createElement('select');
        routeSel.className = 'route-select';
        routeSel.setAttribute('aria-label', `Route ${s.label}`);
        const ph = document.createElement('option');
        ph.value = '';
        ph.textContent = 'Route →';
        routeSel.appendChild(ph);
        for (const inp of compatible) {
          const opt = document.createElement('option');
          opt.value = inp.id;
          opt.textContent = inp.label;
          routeSel.appendChild(opt);
        }
        routeSel.addEventListener('change', () => {
          const targetId = routeSel.value;
          if (!targetId) return;
          const targetInp = (currentPreset?.inputs || []).find((inp) => inp.id === targetId);
          if (!targetInp) return;
          const list = currentRoutes[targetId] || [];
          currentRoutes[targetId] = list;
          // Append cleanly (avoiding exact duplicate) with next neon palette / DAW track color!
          if (!list.some((r) => r.source === s.id)) {
            const color = nextRouteColor(list.length, s.color);
            list.push(createDefaultRoute(targetInp.kind, s.id, list.length, { color }));
            onPatchChange(currentRoutes);
            renderPatchbayTab({ bundle: currentBundle, preset: currentPreset, routes: currentRoutes });
          }
          routeSel.value = '';
        });
        row.appendChild(routeSel);
      }

      list.appendChild(row);
    }
    el.appendChild(list);
  }

  // ---- EXPORT TAB ----
  let exportUi = null;

  function renderExportTab() {
    const supported = isWebCodecsSupported();
    const el = panels.export;
    el.innerHTML = `
      <div class="panel-section">
        <h2>MP4 Video Export</h2>
        <p class="muted-note">Deterministic client-side H.264 + AAC export right in your browser via WebCodecs — zero uploads.</p>
        <label class="field">
          <span>Resolution &amp; Frame Rate</span>
          <select id="sel-export-preset">
            <option value="1920x1080@60">1080p 60fps (YouTube HD)</option>
            <option value="1920x1080@30">1080p 30fps (Fast HD)</option>
            <option value="1280x720@60">720p 60fps (Quick Share)</option>
            <option value="1280x720@30">720p 30fps (Ultra-Fast)</option>
          </select>
        </label>
        <label class="field">
          <span>Range</span>
          <select id="sel-export-range">
            <option value="full">Full Track</option>
            <option value="section">Active Section Only</option>
          </select>
        </label>
        <div class="stack-btns">
          <button id="btn-export-mp4" type="button" class="btn btn-primary" ${supported ? '' : 'disabled'}>Export MP4</button>
          <button id="btn-cancel-mp4" type="button" class="btn" hidden>Cancel Export</button>
        </div>
        <div id="mp4-progress-wrap" class="progress-wrap" style="margin-top:10px;" hidden>
          <progress id="mp4-progress" max="100" value="0">0%</progress>
          <span id="mp4-status" class="mono muted-note" style="margin:0;">Ready</span>
        </div>
        ${supported ? '' : '<p class="muted-note" style="margin-top:8px;">WebCodecs VideoEncoder is not available in this browser. Try Chrome, Edge, or Safari 16.4+.</p>'}
      </div>
      <div class="panel-section">
        <h2>Patch Configuration</h2>
        <p class="muted-note">Save or restore your wire routing, thresholds, and theme look.</p>
        <div class="stack-btns">
          <button id="btn-dl-patch" type="button" class="btn">Download patch.json</button>
          <label class="btn btn-file">Load patch.json<input id="inp-ul-patch" type="file" accept=".json,application/json" hidden /></label>
        </div>
      </div>
      <div class="panel-section">
        <h2>Story Video Bridge</h2>
        <p class="muted-note">Export the extracted bundle to drop directly into a bespoke <code>@monquixote/music-viz</code> Three.js story repo (like <em>Synthesanta</em>).</p>
        <div class="stack-btns">
          <button id="btn-dl-bundle" type="button" class="btn">Download signals.json + signals.bin</button>
        </div>
      </div>
    `;
    const selPreset = el.querySelector('#sel-export-preset');
    const selRange = el.querySelector('#sel-export-range');
    const btnExport = el.querySelector('#btn-export-mp4');
    const btnCancel = el.querySelector('#btn-cancel-mp4');
    const progWrap = el.querySelector('#mp4-progress-wrap');
    const progBar = el.querySelector('#mp4-progress');
    const statusEl = el.querySelector('#mp4-status');

    exportUi = { btnExport, btnCancel, progWrap, progBar, statusEl };

    btnExport.addEventListener('click', () => {
      const [dims, fpsStr] = selPreset.value.split('@');
      const [wStr, hStr] = dims.split('x');
      const width = Number.parseInt(wStr, 10);
      const height = Number.parseInt(hStr, 10);
      const fps = Number.parseInt(fpsStr, 10);
      const bitrate = width >= 1920 ? (fps >= 60 ? 12_000_000 : 8_000_000) : (fps >= 60 ? 7_500_000 : 5_000_000);
      onExportMp4?.({ width, height, fps, bitrate, rangeMode: selRange.value });
    });
    btnCancel.addEventListener('click', () => onCancelExport?.());

    el.querySelector('#btn-dl-patch').addEventListener('click', () => onDownloadPatch());
    el.querySelector('#inp-ul-patch').addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (f) onUploadPatch(f);
      e.target.value = '';
    });
    el.querySelector('#btn-dl-bundle').addEventListener('click', () => onDownloadBundle());
  }

  function setExportState({ active, pct = 0, label = '' }) {
    if (!exportUi) return;
    exportUi.btnExport.disabled = active || !isWebCodecsSupported();
    exportUi.btnCancel.hidden = !active;
    exportUi.progWrap.hidden = !active && !label;
    exportUi.progBar.value = Math.max(0, Math.min(100, pct));
    exportUi.progBar.textContent = `${Math.round(pct)}%`;
    exportUi.statusEl.textContent = label;
  }

  renderExportTab();

  function updateMeters(t, engine, evaluated) {
    if (!engine || drawer.classList.contains('is-collapsed')) return;
    if (activeTab === 'patchbay') {
      const { values = {}, notes = {}, routeValues = {} } = evaluated || {};
      for (const [inputId, entry] of Object.entries(patchMeters)) {
        if (entry.combinedEl) {
          let v = 0;
          if (inputId in values) v = values[inputId];
          else if (inputId in notes) v = Math.min(1, notes[inputId].length * 0.3);
          entry.combinedEl.style.transform = `scaleX(${Math.max(0, Math.min(1, v)).toFixed(3)})`;
        }
        const rv = routeValues[inputId] || [];
        for (let i = 0; i < entry.routeEls.length; i++) {
          const val = Math.max(0, Math.min(1, rv[i] ?? 0));
          entry.routeEls[i].style.transform = `scaleX(${val.toFixed(3)})`;
        }
      }
    } else if (activeTab === 'signals') {
      for (let i = 0; i < signalMeters.length; i++) {
        const sm = signalMeters[i];
        const v = Math.max(0, Math.min(1, engine.getScalar(sm.id, t)));
        sm.fillEl.style.transform = `scaleX(${v.toFixed(3)})`;
        sm.valEl.textContent = v.toFixed(2);
      }
    }
  }

  return {
    switchTab,
    renderSceneTab,
    renderPatchbayTab,
    renderSignalsTab,
    setExportState,
    updateMeters,
  };
}

function escapeAttr(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}
