const state = {
  simulate: false,
  bridge: { state: 'offline', permitJoin: false, permitJoinRemaining: 0 },
  sun: null,
  devices: [],
  automations: [],
  logs: [],
  settings: {},
};

const els = {
  bridgeDot: document.getElementById('bridge-dot'),
  bridgeMeta: document.getElementById('bridge-meta'),
  sunLabel: document.getElementById('sun-label'),
  permitRouter: document.getElementById('permit-router'),
  btnPermitJoin: document.getElementById('btn-permit-join'),
  z2mLink: document.getElementById('z2m-link'),
  simBanner: document.getElementById('sim-banner'),
  deviceCount: document.getElementById('device-count'),
  deviceGrid: document.getElementById('device-grid'),
  rulesList: document.getElementById('rules-list'),
  logList: document.getElementById('log-list'),
  wsStatus: document.getElementById('ws-status'),
  deviceNamesList: document.getElementById('device-names'),
  dialog: document.getElementById('automation-dialog'),
  dialogTitle: document.getElementById('dialog-title'),
  form: document.getElementById('automation-form'),
  ruleType: document.getElementById('rule-type'),
  fieldTrigger: document.getElementById('field-trigger'),
};

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function api(url, method = 'GET', body = null) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`API ${method} ${url} failed (${res.status})`);
  return res.json();
}

function renderBridge() {
  const online = state.bridge.state === 'online';
  els.bridgeDot.classList.toggle('online', online);
  const channel = state.bridge.network?.channel ? ` • Ch ${state.bridge.network.channel}` : '';
  const coord = state.bridge.coordinator?.type ? ` • ${state.bridge.coordinator.type}` : '';
  els.bridgeMeta.textContent = online
    ? `Zigbee2MQTT Online${channel}${coord}`
    : 'Local MQTT Ready — waiting for Zigbee2MQTT to connect…';

  if (state.bridge.permitJoin) {
    els.btnPermitJoin.textContent = `Pairing Open (${state.bridge.permitJoinRemaining}s) — Stop`;
  } else {
    els.btnPermitJoin.textContent = 'Pair Devices (2m)';
  }

  if (state.settings?.zigbee2mqttFrontendUrl) {
    els.z2mLink.href = state.settings.zigbee2mqttFrontendUrl;
  }

  if (state.sun) {
    const icon = state.sun.isNight ? '🌙 Night' : '☀️ Day';
    els.sunLabel.textContent = `${icon} (↑${state.sun.sunrise} ↓${state.sun.sunset})`;
  }

  els.simBanner.classList.toggle('hidden', !state.simulate);
}

function renderDevices() {
  const nonCoord = state.devices.filter((d) => d.category !== 'coordinator');
  els.deviceCount.textContent = `${nonCoord.length} device${nonCoord.length === 1 ? '' : 's'}`;

  // Update router dropdown & datalist
  const prevRouter = els.permitRouter.value;
  const routers = nonCoord.filter((d) => d.type === 'Router');
  els.permitRouter.innerHTML =
    '<option value="">Pair via Any Router</option>' +
    routers.map((r) => `<option value="${escapeHtml(r.friendlyName)}">Via ${escapeHtml(r.friendlyName)}</option>`).join('');
  els.permitRouter.value = prevRouter;

  els.deviceNamesList.innerHTML = nonCoord
    .map((d) => `<option value="${escapeHtml(d.friendlyName)}">`)
    .join('');

  if (nonCoord.length === 0) {
    els.deviceGrid.innerHTML =
      '<p class="empty-state">No paired devices yet. Click <strong>Pair Devices</strong> and hold the pairing button on your Sonoff smart plug or light for 5 seconds.</p>';
    return;
  }

  els.deviceGrid.innerHTML = nonCoord
    .map((d) => {
      const s = d.state || {};
      const isOn = String(s.state || '').toUpperCase() === 'ON';
      const occupied = s.occupancy === true;
      const isSwitchable = d.category === 'light' || d.category === 'plug';
      const hasBrightness = d.category === 'light' && typeof s.brightness === 'number';
      const cardClass = [
        'device-card',
        isOn ? 'active' : '',
        occupied ? 'motion-detected' : '',
      ].join(' ');

      const badge =
        d.category === 'pir'
          ? `<span class="badge ${occupied ? 'motion' : ''}">${occupied ? 'Motion' : 'Clear'}</span>`
          : isSwitchable
            ? `<span class="badge ${isOn ? 'on' : ''}">${isOn ? 'ON' : 'OFF'}</span>`
            : `<span class="badge">${escapeHtml(d.type)}</span>`;

      const metaParts = [];
      if (d.type === 'Router') metaParts.push('Mesh Router');
      if (typeof s.power === 'number') metaParts.push(`⚡ ${s.power} W`);
      if (s.illumination) metaParts.push(`💡 ${escapeHtml(s.illumination)}`);
      if (typeof s.battery === 'number') metaParts.push(`🔋 ${s.battery}%`);
      if (typeof s.linkquality === 'number') metaParts.push(`📶 LQI ${s.linkquality}`);

      const controls = isSwitchable
        ? `<div class="device-controls">
             <button type="button" class="btn btn-small ${isOn ? 'btn-primary' : 'btn-ghost'}" data-toggle="${escapeHtml(d.friendlyName)}" data-next="${isOn ? 'OFF' : 'ON'}">
               Turn ${isOn ? 'OFF' : 'ON'}
             </button>
             ${
               hasBrightness
                 ? `<input type="range" min="1" max="254" value="${s.brightness}" aria-label="Brightness for ${escapeHtml(d.friendlyName)}" data-brightness="${escapeHtml(d.friendlyName)}">`
                 : ''
             }
           </div>`
        : '';

      return `
        <article class="${cardClass}">
          <div class="device-head">
            <div>
              <div class="device-name">${escapeHtml(d.friendlyName)}</div>
              <div class="device-sub">${escapeHtml(d.vendor)} ${escapeHtml(d.model)}</div>
            </div>
            ${badge}
          </div>
          <div class="device-meta">${metaParts.map((m) => `<span>${m}</span>`).join('')}</div>
          ${controls}
        </article>`;
    })
    .join('');
}

function describeRule(r) {
  const targets = (r.targetDevices || []).join(', ');
  if (r.type === 'motion_light') {
    const conds = [];
    if (r.onlyAtNight) conds.push('night only');
    if (r.onlyWhenDim) conds.push('dim only');
    const condText = conds.length ? ` (${conds.join(', ')})` : '';
    return `PIR "${r.triggerDevice}" → ${targets}${condText} • Auto-off after ${r.offDelaySeconds ?? 180}s`;
  }
  if (r.type === 'schedule') {
    return `Targets: ${targets} • ON: ${r.onTime || '—'} • OFF: ${r.offTime || '—'}`;
  }
  if (r.type === 'idle_power_off') {
    return `Plug "${r.triggerDevice}" < ${r.thresholdWatts ?? 5}W for ${r.delaySeconds ?? 900}s → OFF`;
  }
  return r.type;
}

function renderAutomations() {
  if (!state.automations.length) {
    els.rulesList.innerHTML = '<p class="empty-state">No automation rules yet. Click <strong>+ New Rule</strong> to create one.</p>';
    return;
  }

  els.rulesList.innerHTML = state.automations
    .map(
      (r) => `
      <div class="rule-card ${r.enabled ? '' : 'disabled'}">
        <div>
          <div class="rule-title">${escapeHtml(r.name)}</div>
          <div class="rule-detail">${escapeHtml(describeRule(r))}</div>
        </div>
        <div class="rule-actions">
          <input type="checkbox" ${r.enabled ? 'checked' : ''} aria-label="Enable ${escapeHtml(r.name)}" data-rule-toggle="${escapeHtml(r.id)}">
          <button type="button" class="btn btn-small btn-ghost" data-rule-edit="${escapeHtml(r.id)}">Edit</button>
          <button type="button" class="btn btn-small btn-ghost btn-danger" data-rule-delete="${escapeHtml(r.id)}">Delete</button>
        </div>
      </div>`
    )
    .join('');
}

function renderLogs() {
  if (!state.logs.length) {
    els.logList.innerHTML = '<li class="empty-state">Events will appear here as sensors and automations fire.</li>';
    return;
  }
  els.logList.innerHTML = state.logs
    .slice(0, 40)
    .map((entry) => {
      const time = new Date(entry.timestamp).toLocaleTimeString([], { hour12: false });
      return `<li class="log-item ${escapeHtml(entry.level)}">
        <span class="log-time">${escapeHtml(time)}</span>
        <strong>${escapeHtml(entry.ruleName)}:</strong> ${escapeHtml(entry.message)}
      </li>`;
    })
    .join('');
}

function syncDialogFields() {
  const type = els.ruleType.value;
  els.fieldTrigger.classList.toggle('hidden', type === 'schedule');
  for (const group of els.form.querySelectorAll('.type-group')) {
    group.classList.toggle('hidden', group.dataset.for !== type);
  }
}

function openRuleDialog(existing = null) {
  els.form.reset();
  document.getElementById('rule-id').value = existing?.id || '';
  els.dialogTitle.textContent = existing ? 'Edit Automation Rule' : 'New Automation Rule';

  if (existing) {
    document.getElementById('rule-name').value = existing.name || '';
    els.ruleType.value = existing.type || 'motion_light';
    document.getElementById('rule-trigger').value = existing.triggerDevice || '';
    document.getElementById('rule-targets').value = (existing.targetDevices || []).join(', ');
    document.getElementById('rule-off-delay').value = existing.offDelaySeconds ?? 180;
    document.getElementById('rule-brightness').value = existing.brightness ?? 254;
    document.getElementById('rule-night').checked = Boolean(existing.onlyAtNight);
    document.getElementById('rule-dim').checked = Boolean(existing.onlyWhenDim);
    document.getElementById('rule-on-time').value = existing.onTime || 'sunset-15';
    document.getElementById('rule-off-time').value = existing.offTime || '23:00';
    document.getElementById('rule-watts').value = existing.thresholdWatts ?? 5;
    document.getElementById('rule-idle-delay').value = existing.delaySeconds ?? 900;
  }
  syncDialogFields();
  els.dialog.showModal();
}

// Event delegation for devices
els.deviceGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-toggle]');
  if (!btn) return;
  api(`/api/devices/${encodeURIComponent(btn.dataset.toggle)}/set`, 'POST', {
    state: btn.dataset.next,
  }).catch(console.error);
});

els.deviceGrid.addEventListener('change', (e) => {
  const slider = e.target.closest('input[data-brightness]');
  if (!slider) return;
  api(`/api/devices/${encodeURIComponent(slider.dataset.brightness)}/set`, 'POST', {
    state: 'ON',
    brightness: Number(slider.value),
  }).catch(console.error);
});

// Event delegation for automations
els.rulesList.addEventListener('change', (e) => {
  const cb = e.target.closest('input[data-rule-toggle]');
  if (!cb) return;
  api(`/api/automations/${encodeURIComponent(cb.dataset.ruleToggle)}`, 'PUT', {
    enabled: cb.checked,
  }).catch(console.error);
});

els.rulesList.addEventListener('click', (e) => {
  const editBtn = e.target.closest('button[data-rule-edit]');
  if (editBtn) {
    const rule = state.automations.find((r) => r.id === editBtn.dataset.ruleEdit);
    if (rule) openRuleDialog(rule);
    return;
  }
  const delBtn = e.target.closest('button[data-rule-delete]');
  if (delBtn) {
    api(`/api/automations/${encodeURIComponent(delBtn.dataset.ruleDelete)}`, 'DELETE').catch(console.error);
  }
});

// Topbar & simulator actions
els.btnPermitJoin.addEventListener('click', () => {
  const seconds = state.bridge.permitJoin ? 0 : 120;
  const device = els.permitRouter.value || null;
  api('/api/permit-join', 'POST', { seconds, device }).catch(console.error);
});

document.getElementById('btn-new-rule').addEventListener('click', () => openRuleDialog(null));
document.getElementById('btn-close-dialog').addEventListener('click', () => els.dialog.close());
document.getElementById('btn-cancel-dialog').addEventListener('click', () => els.dialog.close());
els.ruleType.addEventListener('change', syncDialogFields);

els.dialog.addEventListener('close', () => {
  els.dialog.returnValue = '';
});

// Light-dismiss fallback for browsers without <dialog closedby="any">
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const isOutside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  els.dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = isOutside(e, els.dialog);
  });
  els.dialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && isOutside(e, els.dialog)) els.dialog.close();
  });
}

els.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('rule-id').value;
  const type = els.ruleType.value;
  const targets = document
    .getElementById('rule-targets')
    .value.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const payload = {
    name: document.getElementById('rule-name').value.trim(),
    type,
    targetDevices: targets,
    enabled: true,
  };

  if (type === 'motion_light') {
    payload.triggerDevice = document.getElementById('rule-trigger').value.trim();
    payload.offDelaySeconds = Number(document.getElementById('rule-off-delay').value || 180);
    payload.brightness = Number(document.getElementById('rule-brightness').value || 254);
    payload.onlyAtNight = document.getElementById('rule-night').checked;
    payload.onlyWhenDim = document.getElementById('rule-dim').checked;
  } else if (type === 'schedule') {
    payload.onTime = document.getElementById('rule-on-time').value.trim();
    payload.offTime = document.getElementById('rule-off-time').value.trim();
  } else if (type === 'idle_power_off') {
    payload.triggerDevice = document.getElementById('rule-trigger').value.trim();
    payload.thresholdWatts = Number(document.getElementById('rule-watts').value || 5);
    payload.delaySeconds = Number(document.getElementById('rule-idle-delay').value || 900);
  }

  if (id) {
    await api(`/api/automations/${encodeURIComponent(id)}`, 'PUT', payload);
  } else {
    await api('/api/automations', 'POST', payload);
  }
  els.dialog.close();
});

// Simulator buttons
document.getElementById('sim-motion-on').addEventListener('click', () => {
  api('/api/simulate/motion', 'POST', { device: 'hallway_pir', occupancy: true, illumination: 'dim' }).catch(console.error);
});
document.getElementById('sim-motion-off').addEventListener('click', () => {
  api('/api/simulate/motion', 'POST', { device: 'hallway_pir', occupancy: false, illumination: 'dim' }).catch(console.error);
});
document.getElementById('sim-power-low').addEventListener('click', () => {
  api('/api/simulate/power', 'POST', { device: 'desk_plug', watts: 2 }).catch(console.error);
});

// Live WebSocket connection
function connectWs() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}`);
  ws.addEventListener('open', () => {
    els.wsStatus.textContent = 'Live';
  });
  ws.addEventListener('close', () => {
    els.wsStatus.textContent = 'Reconnecting…';
    setTimeout(connectWs, 2000);
  });
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === 'snapshot') {
      Object.assign(state, msg);
      renderBridge();
      renderDevices();
      renderAutomations();
      renderLogs();
    } else if (msg.type === 'bridge') {
      state.bridge = msg.bridge;
      renderBridge();
    } else if (msg.type === 'devices' || msg.type === 'device_state') {
      if (msg.devices) state.devices = msg.devices;
      renderDevices();
    } else if (msg.type === 'automations') {
      state.automations = msg.automations;
      renderAutomations();
    } else if (msg.type === 'log') {
      state.logs.unshift(msg.entry);
      if (state.logs.length > 100) state.logs.pop();
      renderLogs();
    } else if (msg.type === 'sun') {
      state.sun = msg.sun;
      renderBridge();
    }
  });
}

connectWs();
