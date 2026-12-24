import * as THREE from 'three';
import { demos, loadDemo } from './demos.mjs';
import { geometryFor } from './geometry.mjs';
import { motionParts } from './four-bar.mjs';
import { buildRig } from './rig.mjs';
import { poseFor, stepState } from './pose.mjs';
import { frameFor } from './framing.mjs';
import { OrbitControls } from '/vendor/three/OrbitControls.js';

const $ = (selector) => document.querySelector(selector);
const ui = {
  title: $('#project-title'), version: $('#version-chip'), description: $('#project-description'),
  projectSwitch: $('#project-switch'), parts: $('#parts-panel'), steps: $('#steps-panel'),
  partCount: $('#part-count'), stepCount: $('#step-count'), inspector: $('#inspector-content'),
  inspectorCount: $('#inspector-count'), assumptions: $('#assumptions-card'),
  captionStep: $('#caption-step'), captionText: $('#caption-text'), nextStep: $('#next-step'),
  motionCard: $('#motion-card'), motionName: $('#motion-name'), motionControls: $('#motion-controls'),
  loading: $('#loading-overlay'), error: $('#error-banner'), toast: $('#toast'), sync: $('#sync-status'),
};
const clientId = crypto.randomUUID();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const partNodes = new Map();
let rig;
let autoFrame = null;
let renderer;
let scene;
let camera;
let controls;
let rootGroup;
let grid;
let model;
let project;
let projectId;
let selectedPartId = null;
let currentStepIndex = 0;
let hiddenPartIds = new Set();
let transparentPartIds = new Set();
let highlightedPartIds = new Set();
let motionValues = {};
let eventSource;
let saveTimer;
let pendingSave;
let toastTimer;
let animationFrame;
let suppressSavesUntil = 0;
let switchingProject = false;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) },
  });
  const payload = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error?.message || `本地服务返回 ${response.status}`);
    error.status = response.status;
    error.code = payload.error?.code;
    error.details = payload.error?.details;
    throw error;
  }
  return payload;
}

function showToast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 2400);
}

function setSyncStatus(text, online = true) {
  ui.sync.querySelector('span').textContent = text;
  ui.sync.classList.toggle('offline', !online);
}

function vector(value, fallback = { x: 0, y: 0, z: 0 }) {
  const point = value || fallback;
  return new THREE.Vector3(point.x || 0, point.y || 0, point.z || 0);
}

function typeName(type) {
  return ({ box: '长方体', cylinder: '圆柱体', cone: '圆锥体', sphere: '球体', profileExtrusion: '截面拉伸' })[type] || type;
}

function disposeObject(object) {
  const geometries = new Set();
  object.traverse((child) => {
    if (child.geometry) geometries.add(child.geometry);
    if (child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) material.dispose();
    }
  });
  for (const geometry of geometries) geometry.dispose();
}

function buildModel(nextModel) {
  if (rootGroup) {
    disposeObject(rootGroup);
    rootGroup.clear();
  } else {
    rootGroup = new THREE.Group();
    scene.add(rootGroup);
  }
  partNodes.clear();
  rig = buildRig(nextModel, rootGroup);
  const geometryCache = new Map();
  for (const part of nextModel.parts) {
    const partGroup = new THREE.Group();
    partGroup.name = `part:${part.id}`;
    const position = vector(part.position);
    partGroup.position.copy(position);
    const rotation = part.rotation || { x: 0, y: 0, z: 0 };
    partGroup.rotation.set(THREE.MathUtils.degToRad(rotation.x), THREE.MathUtils.degToRad(rotation.y), THREE.MathUtils.degToRad(rotation.z), 'XYZ');
    const material = new THREE.MeshStandardMaterial({ color: part.color || '#8b9ba7', roughness: 0.64, metalness: part.type === 'cylinder' ? 0.24 : 0.08, side: THREE.DoubleSide });
    // Repeated parts share immutable mesh buffers, not materials or transforms.
    const key = part.type + JSON.stringify(part.geometry);
    if (!geometryCache.has(key)) geometryCache.set(key, geometryFor(part));
    const mesh = new THREE.Mesh(geometryCache.get(key), material);
    mesh.userData.partId = part.id;
    if (part.type === 'cylinder' || part.type === 'cone') mesh.rotation.x = Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    partGroup.add(mesh);
    rig.parents.get(part.id).add(partGroup);
    partNodes.set(part.id, { part, group: partGroup, mesh, baseOpacity: part.opacity ?? 1 });
  }
  renderMotionControls();
  renderAssumptions();
}

function displayUnit(motion) {
  if (motion.type === 'rotate' && (!motion.unit || motion.unit === 'deg')) return '°';
  return motion.unit || 'mm';
}

function applyMotion(id, value, queue = true) {
  const motion = (model?.motions || []).find((item) => item.id === id);
  if (!motion || !Number.isFinite(value)) return;
  const bounded = Math.min(motion.range[1], Math.max(motion.range[0], value));
  motionValues[id] = bounded;
  rig.set(id, bounded);
  invalidate();
  const input = ui.motionControls.querySelector(`[data-motion-range="${CSS.escape(id)}"]`);
  const output = ui.motionControls.querySelector(`[data-motion-value="${CSS.escape(id)}"]`);
  if (input) input.value = String(bounded);
  if (output) output.value = String(Number(bounded.toFixed(4)));
  if (queue) queueSave();
}

function refreshVisuals() {
  invalidate();
  for (const motion of model.motions || []) {
    const hidden = motionParts(motion).every(id => hiddenPartIds.has(id));
    const row = ui.motionControls.querySelector(`[data-control="${CSS.escape(motion.id)}"]`);
    if (!row) continue;
    if (hidden) stopPlayback(motion.id);
    row.classList.toggle('targets-hidden', hidden);
    row.title = hidden ? '该运动的零件已全部隐藏，请先显示零件。' : '';
    for (const control of row.querySelectorAll('button, input')) control.disabled = hidden || motion.range[0] === motion.range[1];
  }
  for (const [id, record] of partNodes) {
    record.group.visible = !hiddenPartIds.has(id);
    const faded = transparentPartIds.has(id);
    record.mesh.material.transparent = faded || record.baseOpacity < 1;
    record.mesh.material.opacity = faded ? Math.min(record.baseOpacity, 0.24) : record.baseOpacity;
    record.mesh.material.depthWrite = !record.mesh.material.transparent;
    if (id === selectedPartId) {
      record.mesh.material.emissive.set('#e59a47');
      record.mesh.material.emissiveIntensity = 0.5;
    } else if (highlightedPartIds.has(id)) {
      record.mesh.material.emissive.set('#369b8d');
      record.mesh.material.emissiveIntensity = 0.28;
    } else {
      record.mesh.material.emissive.set('#000000');
      record.mesh.material.emissiveIntensity = 0;
    }
  }
}

// Orbit damping schedules its own next frame via the change event. A static
// model should not keep consuming the GPU while Codex and the user talk.
function invalidate() {
  if (animationFrame) return;
  animationFrame = requestAnimationFrame(() => {
    animationFrame = null;
    controls?.update();
    renderer.render(scene, camera);
  });
}

function initRenderer() {
  const canvas = $('#model-canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#f3f6f7');
  camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100000);
  camera.up.set(0, 0, 1);
  camera.position.set(180, -240, 170);
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.minDistance = 8;
  controls.maxDistance = 50000;
  controls.target.set(0, 0, 45);
  controls.addEventListener('start', () => { suppressSavesUntil = 0; });
  controls.addEventListener('change', () => {
    invalidate();
    if (Date.now() >= suppressSavesUntil) { autoFrame = null; markPreset(null); queueSave(); }
  });
  scene.add(new THREE.HemisphereLight('#ffffff', '#8c9ba7', 2.1));
  const key = new THREE.DirectionalLight('#fff8ed', 3.1);
  key.position.set(170, -210, 280);
  scene.add(key);
  const fill = new THREE.DirectionalLight('#dceaff', 1.1);
  fill.position.set(-180, 120, 130);
  scene.add(fill);
  grid = new THREE.GridHelper(400, 40, '#b9c5cb', '#d9e0e3');
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -0.2;
  scene.add(grid);
  scene.add(new THREE.AxesHelper(35));
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
    if (autoFrame && rig) fitView(false, autoFrame);
    invalidate();
  };
  new ResizeObserver(resize).observe($('#viewer-shell'));
  window.addEventListener('resize', resize);
  resize();
  canvas.addEventListener('pointerup', onCanvasPointerUp);
  invalidate();
}

function fitView(save = true, fit = {}) {
  if (!rig || !camera || !controls) return;
  const frame = frameFor(camera, partNodes, rig, motionValues, fit);
  if (!frame) return;
  autoFrame = fit;
  markPreset(fit.direction ? null : 'iso');
  suppressSavesUntil = Date.now() + 150;
  const distance = frame.position.distanceTo(frame.target);
  controls.minDistance = Math.min(8, distance / 10);
  controls.maxDistance = Math.max(50000, distance * 5);
  camera.far = Math.max(100000, distance * 10);
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  controls.target.copy(frame.target);
  camera.position.copy(frame.position);
  controls.update();
  invalidate();
  if (save) queueSave();
}

function markPreset(name) {
  document.querySelectorAll('.view-button').forEach((button) => button.classList.toggle('active', button.dataset.view === name));
}

function setViewPreset(name) {
  const directions = { front: [0,-1,0], top: [0,0,1], right: [1,0,0], iso: [1.15,-1.55,1.08] };
  const [x,y,z] = directions[name];
  fitView(false, { direction: { x,y,z } });
  autoFrame = null;
  markPreset(name);
  queueSave();
}

function partSummary(part) {
  const g = part.geometry;
  if (part.type === 'box') return `${g.dimensions.x} × ${g.dimensions.y} × ${g.dimensions.z} mm`;
  if (part.type === 'cylinder' || part.type === 'sphere') return `R ${g.radius} mm · ${part.type === 'cylinder' ? `H ${g.height} mm` : '球体'}`;
  if (part.type === 'cone') return `H ${g.height} mm · R ${g.radiusBottom || 0}/${g.radiusTop || 0} mm`;
  if (part.type === 'profileExtrusion') return `截面拉伸 · 厚 ${g.depth} mm${g.holes?.length ? ` · ${g.holes.length} 个孔` : ''}`;
  return '—';
}

function renderParts() {
  if (!model) return;
  ui.partCount.textContent = String(model.parts.length);
  ui.parts.innerHTML = model.parts.map((part) => {
    const isHidden = hiddenPartIds.has(part.id);
    const isTransparent = transparentPartIds.has(part.id);
    return `<div class="part-row ${selectedPartId === part.id ? 'selected' : ''} ${isHidden ? 'is-hidden' : ''}" data-part-row="${escapeHtml(part.id)}">
      <button class="part-select" type="button" data-select-part="${escapeHtml(part.id)}" aria-label="选择${escapeHtml(part.name)}">
        <span class="part-swatch" style="--part-color:${escapeHtml(part.color || '#8b9ba7')}"></span>
        <span class="part-label"><strong>${escapeHtml(part.name)}</strong><small>${escapeHtml(typeName(part.type))}</small></span>
      </button>
      <button class="part-visibility ${isHidden ? 'active' : ''}" type="button" data-toggle-hidden="${escapeHtml(part.id)}" title="${isHidden ? '显示' : '隐藏'}零件" aria-label="${isHidden ? '显示' : '隐藏'}${escapeHtml(part.name)}">${isHidden ? '◌' : '◉'}</button>
      <button class="part-visibility ${isTransparent ? 'active' : ''}" type="button" data-toggle-transparent="${escapeHtml(part.id)}" title="${isTransparent ? '取消透明' : '设为透明'}" aria-label="${isTransparent ? '取消透明' : '设为透明'}">◫</button>
    </div>`;
  }).join('');
}

function renderSteps() {
  if (!model) return;
  const steps = model.steps || [];
  ui.stepCount.textContent = String(steps.length);
  ui.steps.innerHTML = steps.length ? steps.map((step, index) => `<button class="step-row ${index === currentStepIndex ? 'active' : ''}" type="button" data-step-index="${index}">
    <span class="step-number">${String(index + 1).padStart(2, '0')}</span><span class="step-label"><strong>${escapeHtml(step.title)}</strong><small>${escapeHtml(step.text)}</small></span>
  </button>`).join('') : '<div class="empty-selection"><strong>这个模型还没有讲解步骤</strong><p>可以在模型 JSON 的 steps 字段中加入展示顺序和说明。</p></div>';
  const active = steps[currentStepIndex];
  ui.captionStep.textContent = active?.title || '模型总览';
  ui.captionText.textContent = active?.text || model.description || '通过零件列表选择构件，并拖动模型观察空间关系。';
  ui.nextStep.disabled = steps.length < 2;
  ui.nextStep.innerHTML = steps.length ? `下一步 <span>→</span>` : '无讲解步骤';
}

function renderMotionControls() {
  const motions = model?.motions || [];
  ui.motionCard.classList.toggle('hidden', motions.length === 0);
  ui.motionName.textContent = `${motions.length} 个独立控制`;
  ui.motionControls.innerHTML = motions.map((motion) => {
    const current = motionValues[motion.id];
    const name = escapeHtml(motion.name || motion.id);
    const id = escapeHtml(motion.id);
    const [min, max] = motion.range;
    const targetIds = motionParts(motion);
    const targetNames = targetIds.map((id) => partNodes.get(id)?.part.name).filter(Boolean).join('、');
    const increment = (max - min || 1) / 1000;
    return `<div class="motion-row" data-control="${id}">
      <label for="range-${id}" class="motion-row-name" title="${escapeHtml(targetNames)}">${name}</label>
      <div class="motion-readout"><input type="number" class="motion-value" min="${min}" max="${max}" step="any" value="${current}" data-motion-value="${id}" aria-label="${name}数值"><span>${escapeHtml(displayUnit(motion))}</span></div>
      <button class="motion-play" type="button" data-motion-play="${id}" aria-label="播放${name}" aria-pressed="false">播放</button>
      <input id="range-${id}" type="range" min="${min}" max="${max}" step="${increment}" value="${current}" data-motion-range="${id}" aria-label="${name}">
    </div>`;
  }).join('');
}

function renderInspector() {
  if (!model) return;
  const part = model.parts.find((item) => item.id === selectedPartId);
  ui.inspectorCount.textContent = `${model.parts.length} 个零件`;
  if (!part) {
    ui.inspector.innerHTML = '<div class="empty-selection"><span class="empty-icon">◇</span><strong>选择一个零件查看信息</strong><p>单击三维模型或左侧零件列表，可查看尺寸、位置与显示控制。</p></div>';
    return;
  }
  const position = part.position || { x: 0, y: 0, z: 0 };
  const rotation = part.rotation || { x: 0, y: 0, z: 0 };
  ui.inspector.innerHTML = `<div class="selected-part-head">
    <span class="selected-large-swatch" style="background:${escapeHtml(part.color || '#8b9ba7')}"></span>
    <div class="selected-part-title"><strong>${escapeHtml(part.name)}</strong><span>${escapeHtml(typeName(part.type))} · ${escapeHtml(part.id)}</span></div>
  </div>
  <div class="info-section-title">几何信息</div><div class="dimension-card"><div class="dimension-row"><span>形状</span><strong>${escapeHtml(typeName(part.type))}</strong></div><div class="dimension-row"><span>尺寸</span><strong>${escapeHtml(partSummary(part))}</strong></div></div>
  <div class="info-section-title">基准姿态（运动前）</div><div class="dimension-card"><div class="dimension-row"><span>位置 X / Y / Z</span><strong>${position.x}, ${position.y}, ${position.z} mm</strong></div><div class="dimension-row"><span>旋转 X / Y / Z</span><strong>${rotation.x}°, ${rotation.y}°, ${rotation.z}°</strong></div></div>
  <div class="inspector-actions"><button class="inspect-action ${hiddenPartIds.has(part.id) ? 'active' : ''}" data-inspector-action="hide" type="button">${hiddenPartIds.has(part.id) ? '显示零件' : '隐藏零件'}</button><button class="inspect-action ${transparentPartIds.has(part.id) ? 'active' : ''}" data-inspector-action="transparent" type="button">${transparentPartIds.has(part.id) ? '取消透明' : '设为透明'}</button></div>`;
}

function renderAssumptions() {
  const assumptions = model?.assumptions || [];
  ui.assumptions.innerHTML = assumptions.length ? `<div class="assumptions-box"><p class="assumptions-title"><span>◆</span>方案假设</p><ul class="assumptions-list">${assumptions.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>` : '';
}

function selectPart(id, save = true) {
  selectedPartId = partNodes.has(id) ? id : null;
  refreshVisuals();
  renderParts();
  renderInspector();
  if (save) queueSave();
}

function applyStep(index) {
  if (!model.steps?.length) return;
  const next = Math.max(0, Math.min(model.steps.length - 1, index));
  applySavedState(stepState(model, next, snapshotState()), true);
}

function snapshotState() {
  return {
    currentStepIndex,
    selectedPartId,
    camera: autoFrame && autoFrame === model.steps?.[currentStepIndex]?.fit ? null : {
      position: { ...camera.position }, target: { ...controls.target }, zoom: camera.zoom || 1,
    },
    hiddenPartIds: [...hiddenPartIds],
    transparentPartIds: [...transparentPartIds],
    motionValues: { ...motionValues },
  };
}

function applySavedState(saved, schedule = false) {
  if (!saved || !model) return;
  stopPlayback();
  autoFrame = null;
  suppressSavesUntil = Date.now() + 250;
  currentStepIndex = saved.currentStepIndex || 0;
  selectedPartId = saved.selectedPartId;
  hiddenPartIds = new Set(saved.hiddenPartIds || []);
  transparentPartIds = new Set(saved.transparentPartIds || []);
  motionValues = poseFor(model, saved.motionValues);
  for (const [id, value] of Object.entries(motionValues)) applyMotion(id, value, false);
  const active = model.steps?.[currentStepIndex];
  highlightedPartIds = new Set(active?.highlight || []);
  refreshVisuals();
  if (saved.camera?.position && saved.camera?.target) {
    markPreset(null);
    camera.position.copy(vector(saved.camera.position));
    controls.target.copy(vector(saved.camera.target));
    camera.zoom = saved.camera.zoom || 1;
    camera.updateProjectionMatrix();
    controls.update();
  } else fitView(false, active?.fit);
  renderParts();
  renderSteps();
  renderInspector();
  if (schedule) queueSave();
}

let loadToken = 0;
let pointerDownPosition = null;
const activeMotionLoops = new Map();

async function refreshProjectList() {
  const { projects } = await api('/api/projects');
  const current = projectId;
  const options = items => items.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.title)}${item.version ? ` · V${item.version}` : ''}</option>`).join('');
  ui.projectSwitch.innerHTML = `<optgroup label="我的项目">${options(projects)}</optgroup><optgroup label="内置示例 · 不保存操作">${options(demos)}</optgroup>`;
  if (current) ui.projectSwitch.value = current;
  return projects;
}

function connectEvents(id) {
  eventSource?.close();
  eventSource = new EventSource(`/api/projects/${encodeURIComponent(id)}/events`);
  eventSource.onopen = () => setSyncStatus('本地已连接', true);
  eventSource.onerror = () => setSyncStatus('重连中', false);
  eventSource.addEventListener('model', async (event) => {
    let update;
    try { update = JSON.parse(event.data); } catch { return; }
    if (update.id !== projectId || update.version <= project.version) return;
    showToast(`收到模型更新 V${update.version}，正在重新读取`);
    try { await loadProject(projectId, false); } catch (error) { showError(error); }
  });
  eventSource.addEventListener('state', (event) => {
    let update;
    try { update = JSON.parse(event.data); } catch { return; }
    if (update.id !== projectId || update.clientId === clientId || update.version !== project.version) return;
    clearTimeout(saveTimer);
    pendingSave = null;
    applySavedState(update.state, false);
    setSyncStatus('已同步其他窗口', true);
  });
}

async function loadProject(id, updateRoute = true) {
  const token = ++loadToken;
  if (pendingSave && id !== project?.id) flushSave();
  else { clearTimeout(saveTimer); pendingSave = null; }
  switchingProject = true;
  stopPlayback();
  eventSource?.close();
  const demo = id.startsWith('demo/');
  let data;
  try {
    data = demo ? await loadDemo(id, api) : await api(`/api/projects/${encodeURIComponent(id)}`);
  } catch (error) {
    if (token !== loadToken) return;
    // A failed switch must leave the previous model usable and save to its own ID.
    switchingProject = false;
    ui.projectSwitch.value = projectId ?? '';
    if (project && !project.demo) connectEvents(projectId);
    throw error;
  }
  if (token !== loadToken) return;
  autoFrame = null;
  projectId = id;
  if (updateRoute && id) history.replaceState({}, '', demo ? `/?demo=${id.slice(5)}` : `/p/${encodeURIComponent(id)}`);
  project = data;
  model = data.model;
  ui.title.textContent = data.title;
  document.title = `${data.title} · 结构可视化工作台`;
  ui.version.textContent = demo ? '示例' : `V${data.version}`;
  $('#save-screenshot span').textContent = demo ? '下载截图' : '保存截图';
  $('.panel-footnote span:last-child').textContent = demo ? '内置示例 · 操作不写入项目' : '本地运行 · 模型按项目分别保存';
  ui.description.textContent = model.description || 'Codex 结构方案临时建模工作台';
  motionValues = poseFor(model, data.state?.motionValues);
  buildModel(model);
  applySavedState(data.state, false);
  ui.projectSwitch.value = id;
  const staleTitle = !demo && !updateRoute && ui.projectSwitch.selectedOptions[0]?.textContent !== `${data.title} · V${data.version}`;
  if (!ui.projectSwitch.value || staleTitle) {
    // Direct links can draw immediately, even if the project library is large.
    if (!ui.projectSwitch.value) ui.projectSwitch.add(new Option(data.title, id, true, true));
    refreshProjectList().catch(() => {
      if (token === loadToken) showToast('模型已载入，项目列表暂时无法刷新');
    });
  }
  if (!demo) connectEvents(id);
  ui.loading.classList.add('done');
  ui.error.classList.add('hidden');
  setSyncStatus(demo ? '示例 · 不保存' : '本地已连接', true);
  switchingProject = false;
}

function showError(error) {
  ui.error.textContent = error?.message || '无法读取本地模型。请确认本地服务仍在运行。';
  ui.error.classList.remove('hidden');
  setSyncStatus('需要检查', false);
}

function queueSave() {
  if (!project || project.demo || switchingProject) return;
  clearTimeout(saveTimer);
  setSyncStatus('保存中…', true);
  pendingSave = { saving:project, state:snapshotState() };
  saveTimer = setTimeout(flushSave, 320);
}

async function flushSave() {
  if (!pendingSave) return;
  clearTimeout(saveTimer);
  const { saving, state } = pendingSave;
  pendingSave = null;
  try {
    const result = await api(`/api/projects/${encodeURIComponent(saving.id)}/state`, {
      method: 'PUT', keepalive:true,
      body: JSON.stringify({ expectedVersion: saving.version, clientId, state }),
    });
    if (project !== saving) return;
    project.state = result.state;
    setSyncStatus('本地已连接', true);
  } catch (error) {
    if (project !== saving) return;
    if (error.status === 409 && !switchingProject) {
      showToast('模型版本已更新，正在重新载入');
      try { await loadProject(projectId, false); } catch (loadError) { showError(loadError); }
    } else {
      setSyncStatus('保存失败', false);
      showError(error);
    }
  }
}

async function saveScreenshot() {
  if (!renderer) return;
  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  if (project.demo) {
    const link = document.createElement('a');
    link.download = `${projectId.split('/')[1]}.png`;
    link.href = dataUrl;
    link.click();
    return;
  }
  try {
    const saved = await api(`/api/projects/${encodeURIComponent(projectId)}/screenshot`, { method: 'POST', body: JSON.stringify({ dataUrl }) });
    showToast(`截图已保存到 ${saved.path}`);
  } catch (error) { showError(error); }
}

async function copyContext() {
  const data = project.demo ? project : await api(`/api/projects/${encodeURIComponent(projectId)}`);
  const text = JSON.stringify({
    purpose: '请根据当前结构方案模型和观察状态继续讨论。模型是概念示意，不代表工程校核结果。',
    projectId,
    version: data.version,
    model: data.model,
    viewerState: snapshotState(),
  }, null, 2);
  await navigator.clipboard.writeText(text);
  showToast('模型与当前观察状态已复制，可粘贴到 Codex 对话中');
}

async function duplicateProject() {
  const suggested = `${projectId.split('/').at(-1)}-copy`;
  const id = prompt('给新项目起一个简短英文 ID，只能包含小写字母、数字和连字符。', suggested);
  if (!id) return;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
    showToast('项目 ID 格式不正确');
    return;
  }
  const copied = structuredClone(model);
  copied.title = `${model.title}（副本）`;
  try {
    const result = await api('/api/projects', { method: 'POST', body: JSON.stringify({ id, model: copied }) });
    await loadProject(result.id);
    showToast('已复制为独立项目');
  } catch (error) { showError(error); }
}

function toggleSet(set, id) {
  if (set.has(id)) set.delete(id); else set.add(id);
  refreshVisuals();
  renderParts();
  renderInspector();
  queueSave();
}

function stopPlayback(id) {
  for (const [key, entry] of activeMotionLoops) {
    if (id && id !== key) continue;
    cancelAnimationFrame(entry.frame);
    entry.button.textContent = '播放';
    entry.button.setAttribute('aria-pressed', 'false');
    activeMotionLoops.delete(key);
  }
}

function togglePlayback(id, button) {
  const motion = (model.motions || []).find((item) => item.id === id);
  if (!motion) return;
  if (activeMotionLoops.has(id)) {
    stopPlayback(id);
    queueSave();
    return;
  }
  const low = motion.range[0];
  const high = motion.range[1];
  const span = high - low;
  let value = motionValues[id] ?? motion.initial ?? low;
  let direction = value >= high ? -1 : 1;
  let previous = performance.now();
  const loop = (now) => {
    const elapsed = Math.min((now - previous) / 1000, 0.08);
    previous = now;
    value += direction * span * elapsed / 3.2;
    if (value >= high) { value = high; direction = -1; }
    if (value <= low) { value = low; direction = 1; }
    applyMotion(id, value, false);
    const entry = activeMotionLoops.get(id);
    if (entry) entry.frame = requestAnimationFrame(loop);
  };
  button.textContent = '暂停';
  button.setAttribute('aria-pressed', 'true');
  activeMotionLoops.set(id, { button, frame: requestAnimationFrame(loop) });
}

function onCanvasPointerUp(event) {
  if (!pointerDownPosition) return;
  const distance = Math.hypot(event.clientX - pointerDownPosition.x, event.clientY - pointerDownPosition.y);
  pointerDownPosition = null;
  if (distance > 5) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects([...partNodes.values()].map((record) => record.mesh), false).find((item) => partNodes.get(item.object.userData.partId)?.group.visible);
  selectPart(hit?.object.userData.partId || null);
}

function applyInspectorAction(action) {
  if (!selectedPartId) return;
  if (action === 'hide') toggleSet(hiddenPartIds, selectedPartId);
  if (action === 'transparent') toggleSet(transparentPartIds, selectedPartId);
}

function bindUi() {
  window.addEventListener('pagehide', flushSave);
  ui.projectSwitch.addEventListener('change', () => {
    if (ui.projectSwitch.value) loadProject(ui.projectSwitch.value).catch(showError);
  });
  $('#new-project').addEventListener('click', () => duplicateProject().catch(showError));
  $('#copy-context').addEventListener('click', () => copyContext().catch(showError));
  $('#save-screenshot').addEventListener('click', () => saveScreenshot().catch(showError));
  $('#fit-view').addEventListener('click', () => fitView());
  $('#reset-view').addEventListener('click', () => {
    if (model) applySavedState(stepState(model, 0, {selectedPartId:null}), true);
  });
  $('#reset-motion').addEventListener('click', () => {
    stopPlayback();
    for (const [id, value] of Object.entries(stepState(model, currentStepIndex).motionValues)) applyMotion(id, value, false);
    queueSave();
  });
  $('#browse-panels').addEventListener('click', (event) => {
    const browsing = $('.workbench').classList.toggle('browsing');
    event.currentTarget.setAttribute('aria-pressed', String(browsing));
    event.currentTarget.textContent = browsing ? '返回控制' : '零件 / 步骤';
  });
  document.querySelectorAll('.view-button').forEach((button) => button.addEventListener('click', () => setViewPreset(button.dataset.view)));
  document.querySelectorAll('.panel-tab').forEach((button) => button.addEventListener('click', () => {
    document.querySelectorAll('.panel-tab').forEach((tab) => { tab.classList.toggle('active', tab === button); tab.setAttribute('aria-selected', tab === button ? 'true' : 'false'); });
    $('#parts-panel').classList.toggle('hidden', button.dataset.panel !== 'parts');
    $('#steps-panel').classList.toggle('hidden', button.dataset.panel !== 'steps');
  }));
  ui.parts.addEventListener('click', (event) => {
    const select = event.target.closest('[data-select-part]');
    const hide = event.target.closest('[data-toggle-hidden]');
    const transparent = event.target.closest('[data-toggle-transparent]');
    if (select) selectPart(select.dataset.selectPart);
    else if (hide) toggleSet(hiddenPartIds, hide.dataset.toggleHidden);
    else if (transparent) toggleSet(transparentPartIds, transparent.dataset.toggleTransparent);
  });
  ui.steps.addEventListener('click', (event) => {
    const button = event.target.closest('[data-step-index]');
    if (button) applyStep(Number(button.dataset.stepIndex));
  });
  ui.inspector.addEventListener('click', (event) => {
    const action = event.target.closest('[data-inspector-action]');
    if (action) applyInspectorAction(action.dataset.inspectorAction);
  });
  ui.motionControls.addEventListener('input', (event) => {
    const input = event.target.closest('[data-motion-range]');
    if (input) {
      stopPlayback(input.dataset.motionRange);
      applyMotion(input.dataset.motionRange, Number(input.value));
    }
  });
  ui.motionControls.addEventListener('focusin', (event) => {
    if (event.target.matches('[data-motion-value]')) stopPlayback(event.target.dataset.motionValue);
  });
  ui.motionControls.addEventListener('change', (event) => {
    const input = event.target.closest('[data-motion-value]');
    if (input) {
      const id = input.dataset.motionValue;
      applyMotion(id, Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : motionValues[id]);
    }
  });
  ui.motionControls.addEventListener('click', (event) => {
    const button = event.target.closest('[data-motion-play]');
    if (button) togglePlayback(button.dataset.motionPlay, button);
  });
  ui.nextStep.addEventListener('click', () => applyStep((currentStepIndex + 1) % (model.steps || []).length));
  renderer.domElement.addEventListener('pointerdown', (event) => { pointerDownPosition = { x: event.clientX, y: event.clientY }; });
}

async function start() {
  try {
    initRenderer();
    bindUi();
    const pathMatch = window.location.pathname.match(/^\/(?:p\/([a-z0-9-]+)|(demo\/[a-z0-9-]+))\/?$/i);
    const query = new URLSearchParams(window.location.search);
    const requested = pathMatch?.[1] || pathMatch?.[2] || (query.has('demo') ? `demo/${query.get('demo')}` : query.get('project'));
    const initialId = requested || (await refreshProjectList())[0]?.id || demos[0].id;
    await loadProject(initialId, false);
  } catch (error) {
    ui.loading.classList.add('done');
    showError(error);
    if (!ui.projectSwitch.options.length) refreshProjectList().catch(() => {});
  }
}

start();
