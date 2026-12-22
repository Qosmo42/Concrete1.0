'use strict';

const state = {
  route: { name: 'apps' },
  apps: [],
  app: null,
  tab: 'clusters',
  clusters: [],
  loadBalancers: [],
  firewalls: [],
  pipelines: [],
  executions: [],
  audit: [],
  routes: {},
  editingPipeline: null,
  preview: null,
  previewError: null,
  openRunId: null,
  execution: null,
  flash: null,
  pendingFlash: null,
};

let pollTimer = null;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function pretty(value) {
  return JSON.stringify(value ?? null, null, 2);
}

function enc(value) {
  return encodeURIComponent(value);
}

function fmtTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, { hour12: false });
}

function statusBadge(status) {
  const cls = String(status || '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  return `<span class="badge badge-${cls}">${esc(status)}</span>`;
}

async function api(method, path, body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const response = await fetch(`/api/v1${path}`, opts);
  let data = null;
  try {
    data = await response.json();
  } catch (err) {
    data = null;
  }
  if (!response.ok) {
    const message = (data && data.error && data.error.message) || `Request failed (${response.status})`;
    const error = new Error(message);
    error.code = data && data.error && data.error.code;
    error.details = data && data.error && data.error.details;
    throw error;
  }
  return data;
}

function parseRoute() {
  const raw = (location.hash || '#/apps').slice(1);
  const [pathPart] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch (err) { return part; }
  });
  if (parts[0] === 'apps' && parts[1]) {
    const tabs = ['clusters', 'load-balancers', 'firewalls', 'pipelines', 'executions'];
    const tab = tabs.includes(parts[2]) ? parts[2] : 'clusters';
    return { name: 'app', app: parts[1], tab };
  }
  if (parts[0] === 'executions' && parts[1]) {
    return { name: 'execution', id: parts[1] };
  }
  return { name: 'apps' };
}

function clearPoll() {
  if (pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function flash(type, message) {
  state.flash = { type, message };
}

async function loadApps() {
  const data = await api('GET', '/applications');
  state.apps = data.applications || [];
}

async function loadAppData(appName, tab) {
  const base = `/applications/${enc(appName)}`;
  const [appData, clustersData, lbData, fwData, pipeData, execData, auditData] = await Promise.all([
    api('GET', base),
    api('GET', `${base}/clusters`),
    api('GET', `${base}/load-balancers`),
    api('GET', `${base}/firewalls`),
    api('GET', `${base}/pipelines`),
    api('GET', `${base}/executions?limit=50`),
    api('GET', `${base}/audit?limit=50`),
  ]);
  state.app = appData;
  state.clusters = clustersData.clusters || [];
  state.loadBalancers = lbData.loadBalancers || [];
  state.firewalls = fwData.firewalls || [];
  state.pipelines = pipeData.pipelines || [];
  state.executions = execData.executions || [];
  state.audit = auditData.events || [];
  state.tab = tab;
  const routePairs = await Promise.all(
    state.loadBalancers.map(async (lb) => [
      lb.name,
      await api('GET', `${base}/load-balancers/${enc(lb.name)}/route`),
    ])
  );
  state.routes = Object.fromEntries(routePairs);
}

async function onRouteChange() {
  clearPoll();
  state.flash = state.pendingFlash;
  state.pendingFlash = null;
  state.editingPipeline = null;
  state.preview = null;
  state.previewError = null;
  state.openRunId = null;
  state.execution = null;
  const route = parseRoute();
  state.route = route;
  try {
    if (route.name === 'apps') {
      await loadApps();
    } else if (route.name === 'app') {
      await loadAppData(route.app, route.tab);
    } else {
      state.execution = await api('GET', `/executions/${enc(route.id)}`);
    }
  } catch (err) {
    flash('error', err.message);
  }
  render();
  schedulePoll();
}

async function reloadApp(tab) {
  const targetTab = tab || state.tab;
  if (!state.route || state.route.name !== 'app') return;
  await loadAppData(state.route.app, targetTab);
  render();
  schedulePoll();
}

function schedulePoll() {
  clearPoll();
  const route = state.route;
  if (!route) return;
  if (route.name === 'execution' && state.execution && state.execution.status === 'RUNNING') {
    pollTimer = setInterval(async () => {
      try {
        state.execution = await api('GET', `/executions/${enc(route.id)}`);
        const active = document.activeElement;
        const typing = active && ['SELECT', 'INPUT', 'TEXTAREA'].includes(active.tagName);
        if (!typing) render();
        if (state.execution.status !== 'RUNNING') clearPoll();
      } catch (err) {
        clearPoll();
      }
    }, 800);
  } else if (
    route.name === 'app' &&
    state.tab === 'executions' &&
    state.executions.some((ex) => ex.status === 'RUNNING')
  ) {
    pollTimer = setInterval(async () => {
      try {
        const base = `/applications/${enc(route.app)}`;
        const data = await api('GET', `${base}/executions?limit=50`);
        state.executions = data.executions || [];
        const active = document.activeElement;
        const typing = active && ['SELECT', 'INPUT', 'TEXTAREA'].includes(active.tagName);
        if (!typing) render();
        if (!state.executions.some((ex) => ex.status === 'RUNNING')) clearPoll();
      } catch (err) {
        clearPoll();
      }
    }, 800);
  }
}

// ------------------------------------------------------------------ rendering

function render() {
  const root = document.getElementById('app');
  let html = '';
  if (state.flash) {
    html += `<div class="flash flash-${esc(state.flash.type)}" data-testid="flash" role="status">${esc(state.flash.message)}</div>`;
  }
  if (state.route.name === 'apps') html += viewApps();
  else if (state.route.name === 'app') html += viewApp();
  else html += viewExecution();
  root.innerHTML = html;
}

function viewApps() {
  const cards = state.apps.map((app) => `
    <article class="app-card" data-testid="app-card-${esc(app.name)}">
      <div>
        <h3><a href="#/apps/${enc(app.name)}/clusters">${esc(app.displayName || app.name)}</a></h3>
        <code>${esc(app.name)}</code>
        <p>${esc(app.description || 'No description')}</p>
      </div>
      <div class="row-actions">
        <a class="btn small" href="#/apps/${enc(app.name)}/clusters">Open</a>
        <button class="btn small danger" type="button" data-action="delete-app" data-app="${esc(app.name)}">Delete</button>
      </div>
    </article>`).join('');
  return `
    <section data-testid="apps-page">
      <div class="page-head">
        <div>
          <p class="eyebrow">Continuous delivery, locally</p>
          <h1>Applications</h1>
          <p class="muted">Model a service, define a pipeline, and watch simulated deployments move traffic safely.</p>
        </div>
      </div>
      <div class="grid two-col">
        <section class="card">
          <h2>Create application</h2>
          <form class="form" data-form="create-app">
            <label>Name <input name="name" required placeholder="shop" title="lowercase slug: a-z, 0-9, hyphen"></label>
            <label>Display name <input name="displayName" placeholder="Shop"></label>
            <label>Description <input name="description" placeholder="Service description"></label>
            <div class="button-row"><button class="btn primary" type="submit">Create application</button></div>
          </form>
        </section>
        <section class="card">
          <h2>Your applications</h2>
          <div class="app-list">${cards || '<p class="empty">No applications yet. Create one on the left, then add a load balancer, firewall, and pipeline.</p>'}</div>
        </section>
      </div>
    </section>`;
}

function viewApp() {
  const app = state.app;
  const tabs = [
    ['clusters', 'Clusters'],
    ['load-balancers', 'Load Balancers'],
    ['firewalls', 'Firewalls'],
    ['pipelines', 'Pipelines'],
    ['executions', 'Executions'],
  ];
  let content = '';
  if (state.tab === 'clusters') content = viewClusters();
  else if (state.tab === 'load-balancers') content = viewLoadBalancers();
  else if (state.tab === 'firewalls') content = viewFirewalls();
  else if (state.tab === 'pipelines') content = viewPipelines();
  else content = viewExecutions();
  return `
    <section data-testid="app-workspace">
      <div class="page-head">
        <div>
          <p class="eyebrow">Application</p>
          <h1>${esc(app.displayName || app.name)} <code class="muted-code">${esc(app.name)}</code></h1>
          <p class="muted">${esc(app.description || '')}</p>
        </div>
        <a class="btn small" href="#/apps">All applications</a>
      </div>
      <nav class="tabs" aria-label="Application sections">
        ${tabs.map(([id, label]) => `<a data-testid="tab-${id}" href="#/apps/${enc(app.name)}/${id}" class="${state.tab === id ? 'active' : ''}" ${state.tab === id ? 'aria-current="page"' : ''}>${label}</a>`).join('')}
      </nav>
      <div class="tab-body">${content}</div>
    </section>`;
}

function trafficFor(sg) {
  if (!sg.loadBalancer) return null;
  const route = state.routes[sg.loadBalancer];
  if (!route) return null;
  return (route.routes || []).find((entry) => entry.serverGroupId === sg.id) || null;
}

function serverGroupRow(sg) {
  const healthy = sg.instances.filter((inst) => inst.health === 'HEALTHY').length;
  const total = sg.instances.length;
  const override = sg.instances.some((inst) => inst.healthOverride);
  const traffic = trafficFor(sg);
  const trafficText = traffic ? `${traffic.trafficPercent}%` : '0%';
  return `
    <tr data-testid="sg-row-${esc(sg.id)}">
      <td><strong>${esc(sg.name)}</strong><br><code class="muted-code">${esc(sg.id)}</code></td>
      <td><code>${esc(sg.image)}</code></td>
      <td>${sg.capacity.desired} <span class="muted">(min ${sg.capacity.min}, max ${sg.capacity.max})</span></td>
      <td>${statusBadge(sg.health)} ${statusBadge(sg.enabled ? 'ENABLED' : 'DISABLED')}</td>
      <td>${healthy}/${total} healthy</td>
      <td><strong>${esc(trafficText)}</strong>${sg.loadBalancer ? `<br><span class="muted">${esc(sg.loadBalancer)}</span>` : ''}</td>
      <td>
        <div class="action-stack">
          <div class="inline-form">
            <input class="num" type="number" min="1" max="${sg.capacity.max}" value="${sg.capacity.desired}" data-resize-input="${esc(sg.id)}" aria-label="Desired capacity for ${esc(sg.name)}">
            <button class="btn tiny" type="button" data-action="resize-sg" data-id="${esc(sg.id)}">Resize</button>
          </div>
          <div class="button-row">
            ${sg.enabled
              ? `<button class="btn tiny" type="button" data-action="disable-sg" data-id="${esc(sg.id)}">Disable</button>`
              : `<button class="btn tiny" type="button" data-action="enable-sg" data-id="${esc(sg.id)}">Enable</button>`}
            <button class="btn tiny" type="button" data-action="health-set" data-id="${esc(sg.id)}" data-healthy="false">Mark unhealthy</button>
            <button class="btn tiny" type="button" data-action="health-set" data-id="${esc(sg.id)}" data-healthy="true">Mark healthy</button>
            ${override ? `<button class="btn tiny" type="button" data-action="health-set" data-id="${esc(sg.id)}" data-healthy="none">Clear override</button>` : ''}
            <button class="btn tiny danger" type="button" data-action="destroy-sg" data-id="${esc(sg.id)}">Destroy</button>
          </div>
        </div>
      </td>
    </tr>`;
}

function viewClusters() {
  if (!state.clusters.length) {
    return `<section class="card"><p class="empty">No live server groups yet. Run a deploy pipeline from the Pipelines tab to create one.</p></section>`;
  }
  return state.clusters.map((cluster) => `
    <section class="card cluster-card" data-testid="cluster-${esc(cluster.cluster)}">
      <div class="section-head">
        <div><p class="eyebrow">Cluster</p><h2>${esc(cluster.cluster)}</h2></div>
        <button class="btn small" type="button" data-action="rollback-cluster" data-cluster="${esc(cluster.cluster)}">Rollback cluster</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Server group</th><th>Image</th><th>Capacity</th><th>State</th><th>Instances</th><th>Traffic</th><th>Actions</th></tr></thead>
          <tbody>${cluster.serverGroups.map(serverGroupRow).join('')}</tbody>
        </table>
      </div>
    </section>`).join('');
}

function viewLoadBalancers() {
  const list = state.loadBalancers.map((lb) => {
    const route = state.routes[lb.name];
    const rows = (route && route.routes || []).map((entry) => `
      <li><span>${esc(entry.name)} <code class="muted-code">${esc(entry.serverGroupId)}</code></span><strong>${esc(entry.trafficPercent)}%</strong></li>`).join('');
    return `
      <article class="card" data-testid="lb-card-${esc(lb.name)}">
        <div class="section-head">
          <div><h3>${esc(lb.name)}</h3><p class="meta"><span>${esc(lb.protocol)}</span><span>port ${lb.port}</span><span>health ${esc(lb.healthCheckPath)}</span></p></div>
          <button class="btn small danger" type="button" data-action="delete-lb" data-name="${esc(lb.name)}">Delete</button>
        </div>
        <h4>Traffic routes</h4>
        ${rows ? `<ul class="route-list">${rows}</ul>` : '<p class="empty">No enabled healthy server groups currently receive traffic.</p>'}
      </article>`;
  }).join('');
  return `
    <section class="grid two-col">
      <div class="card">
        <h2>Create load balancer</h2>
        <form class="form" data-form="create-lb">
          <label>Name <input name="name" required placeholder="shop-lb"></label>
          <label>Protocol
            <select name="protocol"><option>HTTP</option><option>HTTPS</option><option>TCP</option></select>
          </label>
          <label>Port <input name="port" type="number" min="1" max="65535" value="80" required></label>
          <label>Health check path <input name="healthCheckPath" value="/" required></label>
          <div class="button-row"><button class="btn primary" type="submit">Create load balancer</button></div>
        </form>
      </div>
      <div>${list || '<div class="card"><p class="empty">No load balancers yet.</p></div>'}</div>
    </section>`;
}

function viewFirewalls() {
  const list = state.firewalls.map((fw) => `
    <article class="card" data-testid="fw-card-${esc(fw.name)}">
      <div class="section-head">
        <div><h3>${esc(fw.name)}</h3><p class="meta"><span>${fw.rules.length} rule(s)</span></p></div>
        <button class="btn small danger" type="button" data-action="delete-fw" data-name="${esc(fw.name)}">Delete</button>
      </div>
      <ul class="route-list">
        ${fw.rules.map((rule) => `<li><span>${esc(rule.cidr)} · ${esc(rule.protocol)} · ports ${esc(rule.portRange)}</span></li>`).join('')}
      </ul>
    </article>`).join('');
  return `
    <section class="grid two-col">
      <div class="card">
        <h2>Create firewall</h2>
        <form class="form" data-form="create-fw">
          <label>Name <input name="name" required placeholder="shop-fw"></label>
          <label>CIDR <input name="cidr" value="0.0.0.0/0" required></label>
          <label>Protocol
            <select name="protocol"><option value="tcp">tcp</option><option value="udp">udp</option><option value="icmp">icmp</option><option value="any">any</option></select>
          </label>
          <label>Port range <input name="portRange" value="80" required placeholder="80 or 8000-8080 or *"></label>
          <div class="button-row"><button class="btn primary" type="submit">Create firewall</button></div>
        </form>
      </div>
      <div>${list || '<div class="card"><p class="empty">No firewalls yet.</p></div>'}</div>
    </section>`;
}

function runForm(pipeline) {
  const params = pipeline.parameters || [];
  const fields = params.map((param) => {
    const inputId = `run-${pipeline.id}-${param.name}`;
    let control = '';
    if (param.type === 'boolean') {
      control = `<input id="${esc(inputId)}" type="checkbox" name="param_${esc(param.name)}" data-param-type="boolean" ${param.default ? 'checked' : ''}>`;
    } else if (param.type === 'json') {
      control = `<textarea id="${esc(inputId)}" name="param_${esc(param.name)}" data-param-type="json" rows="3">${esc(pretty(param.default ?? null))}</textarea>`;
    } else {
      const inputType = param.type === 'number' ? 'number' : 'text';
      control = `<input id="${esc(inputId)}" type="${inputType}" name="param_${esc(param.name)}" data-param-type="${esc(param.type)}" value="${esc(param.default ?? '')}" ${inputType === 'number' ? 'step="any"' : ''}>`;
    }
    return `<label>${esc(param.name)} <span class="badge">${esc(param.type)}</span>${param.required ? ' *' : ''}${control}</label>`;
  }).join('');
  return `
    <form class="form run-form" data-form="run-pipeline" data-pipeline-id="${esc(pipeline.id)}">
      <h4>Start manual execution</h4>
      ${fields || '<p class="muted">No parameters; this pipeline will use its defaults.</p>'}
      <div class="button-row"><button class="btn small primary" type="submit">Start run</button></div>
    </form>`;
}

function viewPipelines() {
  if (state.editingPipeline) return viewPipelineEditor();
  const cards = state.pipelines.map((pipeline) => {
    const triggerText = (pipeline.triggers || []).map((trigger) => {
      if (trigger.type === 'cron') return `cron ${trigger.schedule}`;
      return `webhook POST /api/v1/webhooks/${trigger.token}`;
    }).join(' · ') || 'manual only';
    const paramText = (pipeline.parameters || []).map((param) => param.name).join(', ') || 'none';
    return `
      <article class="card pipeline-card" data-testid="pipeline-card-${esc(pipeline.name)}">
        <div class="section-head">
          <div>
            <h3>${esc(pipeline.name)} ${statusBadge(pipeline.enabled ? 'ENABLED' : 'DISABLED')}</h3>
            <p class="muted">${esc(pipeline.description || 'No description')}</p>
            <p class="meta"><span>${pipeline.stages.length} stage(s)</span><span>params: ${esc(paramText)}</span><span>triggers: <code>${esc(triggerText)}</code></span></p>
          </div>
          <div class="button-row">
            <button class="btn small primary" type="button" data-action="toggle-run" data-id="${esc(pipeline.id)}">Run</button>
            <button class="btn small" type="button" data-action="edit-pipeline" data-id="${esc(pipeline.id)}">Edit</button>
            <button class="btn small" type="button" data-action="${pipeline.enabled ? 'disable-pipeline' : 'enable-pipeline'}" data-id="${esc(pipeline.id)}">${pipeline.enabled ? 'Disable' : 'Enable'}</button>
            <button class="btn small danger" type="button" data-action="delete-pipeline" data-id="${esc(pipeline.id)}">Delete</button>
          </div>
        </div>
        ${state.openRunId === pipeline.id ? runForm(pipeline) : ''}
      </article>`;
  }).join('');
  return `
    <section>
      <div class="section-head">
        <div><h2>Pipelines</h2><p class="muted">Pipelines are DAGs of stages. Edit JSON, validate it, and preview dependencies before running.</p></div>
        <button class="btn primary" type="button" data-action="new-pipeline">New pipeline</button>
      </div>
      ${cards || '<div class="card"><p class="empty">No pipelines yet. Create one, or run <code>python -m mini_spinnaker seed-demo</code> against the database for samples.</p></div>'}
    </section>`;
}

function pipelineLevels(stages) {
  const levels = {};
  const byId = Object.fromEntries(stages.map((stage) => [stage.id, stage]));
  function level(id, stack) {
    if (Object.prototype.hasOwnProperty.call(levels, id)) return levels[id];
    const stage = byId[id];
    if (!stage || (stack && stack.has(id))) return 0;
    const nextStack = new Set(stack || []);
    nextStack.add(id);
    const deps = stage.dependsOn || [];
    const value = deps.length ? Math.max(...deps.map((dep) => level(dep, nextStack) + 1)) : 0;
    levels[id] = value;
    return value;
  }
  stages.forEach((stage) => level(stage.id));
  const columns = [];
  stages.forEach((stage) => {
    const idx = levels[stage.id] || 0;
    if (!columns[idx]) columns[idx] = [];
    columns[idx].push(stage);
  });
  return columns;
}

function dagPreview(stages) {
  const columns = pipelineLevels(stages || []);
  return `<div class="dag">${columns.map((column, index) => `
    <div class="dag-col">${column.map((stage) => `
      <div class="dag-node">
        <strong>${esc(stage.id)}</strong>
        <span>${esc(stage.type)}</span>
        ${stage.dependsOn && stage.dependsOn.length ? `<small>after: ${esc(stage.dependsOn.join(', '))}</small>` : ''}
        ${stage.when ? `<small>when: ${esc(stage.when)}</small>` : ''}
      </div>`).join('')}
    </div>${index < columns.length - 1 ? '<div class="dag-arrow">→</div>' : ''}`).join('')}</div>`;
}

function viewPipelineEditor() {
  const editor = state.editingPipeline;
  let previewHtml = '<p class="muted">Use Validate to check syntax, dependencies, and stage configuration before saving.</p>';
  if (state.previewError) {
    previewHtml = `<div class="flash flash-error" data-testid="preview-error">${esc(state.previewError)}</div>`;
  } else if (state.preview) {
    previewHtml = `<div class="validation-ok" data-testid="preview-valid">Pipeline is valid.</div>${dagPreview(state.preview.definition.stages)}`;
  }
  return `
    <section class="card" data-testid="pipeline-editor">
      <div class="section-head">
        <div>
          <p class="eyebrow">${editor.id ? 'Edit pipeline' : 'New pipeline'}</p>
          <h2>${esc(editor.name || 'Untitled pipeline')}</h2>
        </div>
        <button class="btn small" type="button" data-action="cancel-pipeline">Back to pipelines</button>
      </div>
      <form class="form" data-form="save-pipeline" data-pipeline-id="${esc(editor.id || '')}">
        <div class="grid two-col">
          <label>Name <input id="pipeline-name" name="name" value="${esc(editor.name)}" required placeholder="deploy-web"></label>
          <label>Description <input id="pipeline-description" name="description" value="${esc(editor.description)}"></label>
        </div>
        <div class="checkbox-row">
          <label><input id="pipeline-enabled" type="checkbox" name="enabled" ${editor.enabled ? 'checked' : ''}> Enabled</label>
          <label><input id="pipeline-concurrent" type="checkbox" name="allowConcurrentExecutions" ${editor.allowConcurrentExecutions ? 'checked' : ''}> Allow concurrent executions</label>
        </div>
        <div class="grid three-col">
          <label>Triggers (JSON array) <textarea id="pipeline-triggers" name="triggers" rows="10" spellcheck="false">${esc(editor.triggersText)}</textarea></label>
          <label>Parameters (JSON array) <textarea id="pipeline-parameters" name="parameters" rows="10" spellcheck="false">${esc(editor.parametersText)}</textarea></label>
          <label>Stages (JSON array) <textarea id="pipeline-stages" name="stages" rows="10" spellcheck="false">${esc(editor.stagesText)}</textarea></label>
        </div>
        <div class="button-row">
          <button class="btn" type="button" data-action="validate-pipeline">Validate</button>
          <button class="btn primary" type="submit">Save pipeline</button>
          <button class="btn" type="button" data-action="cancel-pipeline">Cancel</button>
        </div>
      </form>
      <div class="preview-panel" data-testid="dag-preview">
        <h3>Pipeline check &amp; DAG preview</h3>
        ${previewHtml}
      </div>
    </section>`;
}

function viewExecutions() {
  const rows = state.executions.map((ex) => `
    <tr data-testid="execution-row-${esc(ex.id)}">
      <td><a href="#/executions/${enc(ex.id)}" class="mono">${esc(ex.id)}</a></td>
      <td>${esc(ex.pipelineName)}</td>
      <td>${statusBadge(ex.status)}</td>
      <td>${esc((ex.trigger && ex.trigger.type) || 'manual')}</td>
      <td>${esc(fmtTime(ex.startedAt))}</td>
      <td>${esc(fmtTime(ex.finishedAt))}</td>
      <td><a class="btn tiny" href="#/executions/${enc(ex.id)}">View</a></td>
    </tr>`).join('');
  const audit = [...state.audit].reverse().slice(0, 15);
  return `
    <section>
      <section class="card">
        <h2>Execution history</h2>
        ${rows ? `<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Execution</th><th>Pipeline</th><th>Status</th><th>Trigger</th><th>Started</th><th>Finished</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>` : '<p class="empty">No executions yet. Run a pipeline to see its stage progress here.</p>'}
      </section>
      <section class="card">
        <h2>Audit log</h2>
        ${audit.length ? `<ul class="audit-list">${audit.map((event) => `
          <li>
            <span class="audit-seq">#${event.seq}</span>
            <span class="audit-op">${esc(event.operation)}</span>
            <code>${esc(event.target)}</code>
            <span class="muted">${esc(fmtTime(event.createdAt))}</span>
          </li>`).join('')}</ul>` : '<p class="empty">No audit events yet.</p>'}
      </section>
    </section>`;
}

function stageCard(stage, execution) {
  let judgeHtml = '';
  if (stage.type === 'manualJudgment' && stage.status === 'WAITING') {
    const options = (stage.config && stage.config.inputOptions) || [];
    const instructions = stage.config && stage.config.instructions;
    judgeHtml = `
      <div class="judge-box" data-testid="judge-controls">
        ${instructions ? `<p>${esc(instructions)}</p>` : ''}
        ${options.length
          ? `<label>Decision <select data-judge-select="${esc(stage.id)}">${options.map((option) => `<option value="${esc(option)}">${esc(option)}</option>`).join('')}</select></label>`
          : `<label>Input (optional) <input data-judge-text="${esc(stage.id)}" placeholder="optional"></label>`}
        <div class="button-row">
          <button class="btn small primary" type="button" data-action="judge-continue" data-exec="${esc(execution.id)}" data-stage="${esc(stage.id)}">Continue</button>
          <button class="btn small danger" type="button" data-action="judge-stop" data-exec="${esc(execution.id)}" data-stage="${esc(stage.id)}">Stop</button>
        </div>
      </div>`;
  }
  const hasOutputs = stage.outputs && Object.keys(stage.outputs).length > 0;
  return `
    <article class="stage-card" data-testid="stage-${esc(stage.id)}" data-status="${esc(stage.status)}">
      <div class="stage-head">
        <div>
          <h3>${esc(stage.name)} <span class="muted-code">${esc(stage.id)} · ${esc(stage.type)}</span></h3>
          <p class="meta">
            <span>attempts: ${stage.attempts}</span>
            <span>started: ${esc(fmtTime(stage.startedAt))}</span>
            <span>finished: ${esc(fmtTime(stage.finishedAt))}</span>
            ${stage.dependsOn && stage.dependsOn.length ? `<span>after: ${esc(stage.dependsOn.join(', '))}</span>` : ''}
          </p>
        </div>
        ${statusBadge(stage.status)}
      </div>
      ${stage.error ? `<div class="stage-error">${esc(stage.error)}</div>` : ''}
      ${judgeHtml}
      ${hasOutputs ? `<details class="json-details"><summary>Outputs</summary><pre>${esc(pretty(stage.outputs))}</pre></details>` : ''}
    </article>`;
}

function viewExecution() {
  const ex = state.execution;
  const back = `#/apps/${enc(ex.application)}/executions`;
  return `
    <section data-testid="execution-detail">
      <div class="page-head">
        <div>
          <p class="eyebrow"><a href="${back}">Executions</a> / ${esc(ex.application)}</p>
          <h1>${esc(ex.pipelineName)} ${statusBadge(ex.status)}</h1>
          <p class="meta">
            <span class="mono">${esc(ex.id)}</span>
            <span>trigger: ${esc((ex.trigger && ex.trigger.type) || 'manual')}</span>
            <span>started: ${esc(fmtTime(ex.startedAt))}</span>
            <span>finished: ${esc(fmtTime(ex.finishedAt))}</span>
          </p>
        </div>
        <div class="button-row">
          ${ex.status === 'RUNNING' ? `<button class="btn small danger" type="button" data-action="cancel-execution" data-exec="${esc(ex.id)}">Cancel execution</button>` : ''}
          <a class="btn small" href="${back}">Back to app</a>
        </div>
      </div>
      ${ex.error ? `<div class="flash flash-error" data-testid="execution-error">${esc(ex.error)}</div>` : ''}
      <div class="kv-grid">
        <div class="kv"><h4>Parameters</h4><pre>${esc(pretty(ex.parameters || {}))}</pre></div>
        <div class="kv"><h4>Trigger</h4><pre>${esc(pretty(ex.trigger || {}))}</pre></div>
      </div>
      <h2>Stages</h2>
      <div class="stage-grid">${(ex.stages || []).map((stage) => stageCard(stage, ex)).join('')}</div>
    </section>`;
}

// ------------------------------------------------------------------- actions

function syncPipelineEditorFromDom() {
  const editor = state.editingPipeline;
  const form = document.querySelector('form[data-form="save-pipeline"]');
  if (!form || !editor) return;
  editor.name = form.querySelector('#pipeline-name').value.trim();
  editor.description = form.querySelector('#pipeline-description').value;
  editor.enabled = form.querySelector('#pipeline-enabled').checked;
  editor.allowConcurrentExecutions = form.querySelector('#pipeline-concurrent').checked;
  editor.triggersText = form.querySelector('#pipeline-triggers').value;
  editor.parametersText = form.querySelector('#pipeline-parameters').value;
  editor.stagesText = form.querySelector('#pipeline-stages').value;
}

function parsePipelineEditor() {
  syncPipelineEditorFromDom();
  const editor = state.editingPipeline;
  const parse = (label, text) => {
    try {
      return JSON.parse(text || 'null');
    } catch (err) {
      throw new Error(`${label} JSON is invalid: ${err.message}`);
    }
  };
  const triggers = parse('Triggers', editor.triggersText);
  const parameters = parse('Parameters', editor.parametersText);
  const stages = parse('Stages', editor.stagesText);
  return {
    name: editor.name,
    description: editor.description,
    enabled: editor.enabled,
    allowConcurrentExecutions: editor.allowConcurrentExecutions,
    triggers,
    parameters,
    stages,
  };
}

async function runAction(fn) {
  try {
    await fn();
  } catch (err) {
    flash('error', err.message);
    render();
  }
}

function findResizeInput(sgId) {
  return Array.from(document.querySelectorAll('[data-resize-input]')).find(
    (el) => el.dataset.resizeInput === sgId
  );
}

document.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  const appName = state.route.name === 'app' ? state.route.app : null;
  const appBase = appName ? `/applications/${enc(appName)}` : '';

  const handlers = {
    'delete-app': async () => {
      const name = target.dataset.app;
      if (!confirm(`Delete application '${name}' and its local resources?`)) return;
      await api('DELETE', `/applications/${enc(name)}`);
      state.pendingFlash = { type: 'success', message: `Application '${name}' deleted.` };
      location.hash = '#/apps';
    },
    'resize-sg': async () => {
      const id = target.dataset.id;
      const input = findResizeInput(id);
      const desired = Number(input && input.value);
      if (!Number.isInteger(desired) || desired < 1) throw new Error('Desired capacity must be a positive integer.');
      await api('POST', `${appBase}/server-groups/${enc(id)}/resize`, { desired });
      flash('success', 'Server group resize requested.');
      await reloadApp('clusters');
    },
    'enable-sg': async () => {
      await api('POST', `${appBase}/server-groups/${enc(target.dataset.id)}/enable`, {});
      flash('success', 'Server group enabled.');
      await reloadApp('clusters');
    },
    'disable-sg': async () => {
      await api('POST', `${appBase}/server-groups/${enc(target.dataset.id)}/disable`, {});
      flash('success', 'Server group disabled.');
      await reloadApp('clusters');
    },
    'destroy-sg': async () => {
      if (!confirm('Destroy this server group?')) return;
      await api('POST', `${appBase}/server-groups/${enc(target.dataset.id)}/destroy`, {});
      flash('success', 'Server group destroyed.');
      await reloadApp('clusters');
    },
    'health-set': async () => {
      const raw = target.dataset.healthy;
      const healthy = raw === 'none' ? null : raw === 'true';
      await api('PUT', `${appBase}/server-groups/${enc(target.dataset.id)}/health`, { healthy });
      flash(
        'success',
        healthy === null
          ? 'Health override cleared.'
          : healthy
            ? 'Simulated health restored.'
            : 'Simulated failure applied.'
      );
      await reloadApp('clusters');
    },
    'rollback-cluster': async () => {
      const cluster = target.dataset.cluster;
      await api('POST', `${appBase}/clusters/${enc(cluster)}/rollback`, {});
      flash('success', `Cluster '${cluster}' rolled back safely.`);
      await reloadApp('clusters');
    },
    'delete-lb': async () => {
      if (!confirm('Delete this load balancer?')) return;
      await api('DELETE', `${appBase}/load-balancers/${enc(target.dataset.name)}`);
      flash('success', 'Load balancer deleted.');
      await reloadApp('load-balancers');
    },
    'delete-fw': async () => {
      if (!confirm('Delete this firewall?')) return;
      await api('DELETE', `${appBase}/firewalls/${enc(target.dataset.name)}`);
      flash('success', 'Firewall deleted.');
      await reloadApp('firewalls');
    },
    'new-pipeline': async () => {
      state.editingPipeline = {
        id: null,
        name: '',
        description: '',
        enabled: true,
        allowConcurrentExecutions: true,
        triggersText: '[]',
        parametersText: '[]',
        stagesText: pretty([{ id: 'wait', type: 'wait', name: 'Wait', config: { seconds: 0.1 } }]),
      };
      state.preview = null;
      state.previewError = null;
      state.flash = null;
      render();
    },
    'edit-pipeline': async () => {
      const pipeline = state.pipelines.find((item) => item.id === target.dataset.id);
      if (!pipeline) throw new Error('Pipeline not found.');
      state.editingPipeline = {
        id: pipeline.id,
        name: pipeline.name,
        description: pipeline.description || '',
        enabled: pipeline.enabled,
        allowConcurrentExecutions: pipeline.allowConcurrentExecutions,
        triggersText: pretty(pipeline.triggers || []),
        parametersText: pretty(pipeline.parameters || []),
        stagesText: pretty(pipeline.stages || []),
      };
      state.preview = null;
      state.previewError = null;
      state.flash = null;
      render();
    },
    'cancel-pipeline': async () => {
      state.editingPipeline = null;
      state.preview = null;
      state.previewError = null;
      render();
    },
    'validate-pipeline': async () => {
      let body;
      try {
        body = parsePipelineEditor();
      } catch (err) {
        state.preview = null;
        state.previewError = err.message;
        flash('error', err.message);
        render();
        return;
      }
      const editor = state.editingPipeline;
      const suffix = editor.id ? `?pipelineId=${enc(editor.id)}` : '';
      try {
        state.preview = await api('POST', `${appBase}/pipelines/validate${suffix}`, body);
        state.previewError = null;
        flash('success', 'Pipeline is valid.');
      } catch (err) {
        state.preview = null;
        state.previewError = err.message;
        flash('error', err.message);
      }
      render();
    },
    'toggle-run': async () => {
      const id = target.dataset.id;
      state.openRunId = state.openRunId === id ? null : id;
      state.flash = null;
      render();
    },
    'enable-pipeline': async () => {
      await api('POST', `${appBase}/pipelines/${enc(target.dataset.id)}/enable`, {});
      flash('success', 'Pipeline enabled.');
      await reloadApp('pipelines');
    },
    'disable-pipeline': async () => {
      await api('POST', `${appBase}/pipelines/${enc(target.dataset.id)}/disable`, {});
      flash('success', 'Pipeline disabled.');
      await reloadApp('pipelines');
    },
    'delete-pipeline': async () => {
      if (!confirm('Delete this pipeline?')) return;
      await api('DELETE', `${appBase}/pipelines/${enc(target.dataset.id)}`);
      flash('success', 'Pipeline deleted.');
      await reloadApp('pipelines');
    },
    'cancel-execution': async () => {
      const result = await api('POST', `/executions/${enc(target.dataset.exec)}/cancel`, {});
      state.execution = result;
      flash('success', 'Execution canceled.');
      clearPoll();
      render();
    },
    'judge-continue': async () => {
      const stageId = target.dataset.stage;
      const execId = target.dataset.exec;
      const select = Array.from(document.querySelectorAll('[data-judge-select]')).find(
        (el) => el.dataset.judgeSelect === stageId
      );
      const text = Array.from(document.querySelectorAll('[data-judge-text]')).find(
        (el) => el.dataset.judgeText === stageId
      );
      const value = select ? select.value : (text ? text.value.trim() : '');
      const inputs = value ? { decision: value } : {};
      const result = await api('POST', `/executions/${enc(execId)}/stages/${enc(stageId)}/continue`, { inputs });
      state.execution = result;
      flash('success', 'Judgment recorded; execution continuing.');
      render();
      schedulePoll();
    },
    'judge-stop': async () => {
      const stageId = target.dataset.stage;
      const execId = target.dataset.exec;
      const select = Array.from(document.querySelectorAll('[data-judge-select]')).find(
        (el) => el.dataset.judgeSelect === stageId
      );
      const text = Array.from(document.querySelectorAll('[data-judge-text]')).find(
        (el) => el.dataset.judgeText === stageId
      );
      const value = select ? select.value : (text ? text.value.trim() : '');
      const inputs = value ? { decision: value } : {};
      const result = await api('POST', `/executions/${enc(execId)}/stages/${enc(stageId)}/stop`, { inputs });
      state.execution = result;
      flash('success', 'Manual judgment stopped the execution.');
      clearPoll();
      render();
    },
  };

  const handler = handlers[action];
  if (!handler) return;
  await runAction(handler);
});

document.addEventListener('submit', async (event) => {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.form;
  const appBase = state.route.name === 'app' ? `/applications/${enc(state.route.app)}` : '';

  await runAction(async () => {
    if (kind === 'create-app') {
      const data = new FormData(form);
      const name = String(data.get('name') || '').trim();
      const displayName = String(data.get('displayName') || '').trim() || name;
      const description = String(data.get('description') || '').trim();
      const app = await api('POST', '/applications', { name, displayName, description });
      state.pendingFlash = { type: 'success', message: `Application '${app.name}' created.` };
      location.hash = `#/apps/${enc(app.name)}/clusters`;
      return;
    }
    if (kind === 'create-lb') {
      const data = new FormData(form);
      const payload = {
        name: String(data.get('name') || '').trim(),
        protocol: String(data.get('protocol') || 'HTTP'),
        port: Number(data.get('port')),
        healthCheckPath: String(data.get('healthCheckPath') || '/').trim() || '/',
      };
      await api('POST', `${appBase}/load-balancers`, payload);
      flash('success', `Load balancer '${payload.name}' created.`);
      await reloadApp('load-balancers');
      return;
    }
    if (kind === 'create-fw') {
      const data = new FormData(form);
      const payload = {
        name: String(data.get('name') || '').trim(),
        rules: [{
          cidr: String(data.get('cidr') || '').trim(),
          protocol: String(data.get('protocol') || 'tcp'),
          portRange: String(data.get('portRange') || '*').trim() || '*',
        }],
      };
      await api('POST', `${appBase}/firewalls`, payload);
      flash('success', `Firewall '${payload.name}' created.`);
      await reloadApp('firewalls');
      return;
    }
    if (kind === 'run-pipeline') {
      const pipelineId = form.dataset.pipelineId;
      const parameters = {};
      for (const el of form.querySelectorAll('[data-param-type]')) {
        const name = el.name.replace(/^param_/, '');
        const type = el.dataset.paramType;
        if (type === 'boolean') {
          parameters[name] = el.checked;
        } else if (type === 'number') {
          if (el.value !== '') {
            const value = Number(el.value);
            if (Number.isNaN(value)) throw new Error(`Parameter '${name}' must be a number.`);
            parameters[name] = value;
          }
        } else if (type === 'json') {
          try {
            parameters[name] = JSON.parse(el.value === '' ? 'null' : el.value);
          } catch (err) {
            throw new Error(`Parameter '${name}' JSON is invalid: ${err.message}`);
          }
        } else {
          parameters[name] = el.value;
        }
      }
      const execution = await api('POST', `${appBase}/pipelines/${enc(pipelineId)}/runs`, { parameters });
      state.pendingFlash = { type: 'success', message: `Execution ${execution.id} started.` };
      location.hash = `#/executions/${enc(execution.id)}`;
      return;
    }
    if (kind === 'save-pipeline') {
      const editor = state.editingPipeline;
      const body = parsePipelineEditor();
      let saved;
      if (editor.id) {
        saved = await api('PUT', `${appBase}/pipelines/${enc(editor.id)}`, body);
      } else {
        saved = await api('POST', `${appBase}/pipelines`, body);
      }
      state.editingPipeline = null;
      state.preview = null;
      state.previewError = null;
      flash('success', `Pipeline '${saved.name}' saved.`);
      await reloadApp('pipelines');
    }
  });
});

window.addEventListener('hashchange', onRouteChange);
window.addEventListener('DOMContentLoaded', onRouteChange);
