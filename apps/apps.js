/**
 * Enhanced Chrome Apps — Dashboard UI Controller
 */

const HOST_NAME = 'com.enhanced.chromeapps';
const FILTER_STORAGE_KEY = 'ecaFilterMode';
const PROFILE_STORAGE_KEY = 'ecaProfileDir';
const VALID_MODES = new Set(['all', 'installed', 'uninstalled']);

const state = {
  apps: [],
  profiles: [],
  profile: '',
  filterMode: 'all',
  keyword: '',
  connected: false,
};

const el = {
  tabs: Array.from(document.querySelectorAll('.eca-tab')),
  countAll: document.getElementById('count-all'),
  countInstalled: document.getElementById('count-installed'),
  countUninstalled: document.getElementById('count-uninstalled'),
  searchInput: document.getElementById('search-input'),
  clearBtn: document.getElementById('clear-btn'),
  matchHint: document.getElementById('match-hint'),
  profileSelect: document.getElementById('profile-select'),
  refreshBtn: document.getElementById('refresh-btn'),
  nativeAppsBtn: document.getElementById('native-apps-btn'),
  setupCard: document.getElementById('setup-card'),
  permissionBanner: document.getElementById('permission-banner'),
  revealHostBtn: document.getElementById('reveal-host-btn'),
  openPrivacyBtn: document.getElementById('open-privacy-btn'),
  installCmd: document.getElementById('install-cmd'),
  copyCmdBtn: document.getElementById('copy-cmd-btn'),
  retryBtn: document.getElementById('retry-btn'),
  setupError: document.getElementById('setup-error'),
  emptyState: document.getElementById('empty-state'),
  emptyText: document.getElementById('empty-text'),
  resetBtn: document.getElementById('reset-btn'),
  grid: document.getElementById('apps-grid'),
};

function sendNative(payload) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendNativeMessage(HOST_NAME, payload, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(response);
    });
  });
}

async function loadSavedPreferences() {
  try {
    const saved = await chrome.storage.local.get([FILTER_STORAGE_KEY, PROFILE_STORAGE_KEY]);
    if (VALID_MODES.has(saved?.[FILTER_STORAGE_KEY])) {
      state.filterMode = saved[FILTER_STORAGE_KEY];
    }
    if (typeof saved?.[PROFILE_STORAGE_KEY] === 'string') {
      state.profile = saved[PROFILE_STORAGE_KEY];
    }
  } catch {
    // Ignore storage failures
  }
  syncTabSelection();
}

function syncTabSelection() {
  for (const tab of el.tabs) {
    tab.setAttribute('aria-selected', String(tab.dataset.mode === state.filterMode));
  }
}

async function setFilterMode(mode) {
  if (!VALID_MODES.has(mode)) return;
  state.filterMode = mode;
  syncTabSelection();
  renderApps();
  try {
    await chrome.storage.local.set({ [FILTER_STORAGE_KEY]: mode });
  } catch {
    // Ignore
  }
}

function updateClearButton() {
  el.clearBtn.classList.toggle('visible', state.keyword.length > 0);
}

function showSetupCard(errorMessage = '') {
  state.connected = false;
  el.grid.hidden = true;
  el.emptyState.hidden = true;
  el.setupCard.hidden = false;

  const isWindows = navigator.userAgent.includes('Windows');
  const cmd = isWindows
    ? `powershell -ExecutionPolicy Bypass -File .\\install-host.ps1 ${chrome.runtime.id}`
    : `bash /path/to/enhanced-chromeapps/install-host.sh ${chrome.runtime.id}`;
  el.installCmd.textContent = cmd;
  el.setupError.textContent = errorMessage ? `连接状态：${errorMessage}` : '';
}

function renderProfiles() {
  if (!state.profiles || state.profiles.length <= 1) {
    el.profileSelect.hidden = true;
    return;
  }

  el.profileSelect.hidden = false;
  el.profileSelect.textContent = '';
  for (const p of state.profiles) {
    const opt = document.createElement('option');
    opt.value = p.dir;
    opt.textContent = p.name === p.dir ? p.name : `${p.name} (${p.dir})`;
    if (p.dir === state.profile) {
      opt.selected = true;
    }
    el.profileSelect.appendChild(opt);
  }
}

function createAppCard(app) {
  const card = document.createElement('a');
  card.className = 'eca-app-card';
  card.href = app.startUrl || '#';
  card.dataset.installed = String(Boolean(app.installed));
  card.title = app.installed
    ? `已安装 · 点击启动\n${app.startUrl || ''}`
    : `未安装（仅同步）· 点击打开网页安装\n${app.startUrl || ''}`;

  const iconBox = document.createElement('div');
  iconBox.className = 'eca-icon-box';

  if (app.iconDataUrl) {
    const img = document.createElement('img');
    img.className = 'eca-icon-img';
    img.src = app.iconDataUrl;
    img.alt = '';
    img.loading = 'lazy';
    iconBox.appendChild(img);
  } else {
    const fallback = document.createElement('div');
    fallback.className = 'eca-icon-fallback';
    fallback.textContent = (app.name || '?').trim().charAt(0).toUpperCase();
    iconBox.appendChild(fallback);
  }

  if (!app.installed) {
    const badge = document.createElement('span');
    badge.className = 'eca-uninstalled-badge';
    badge.textContent = '未安装';
    iconBox.appendChild(badge);
  }

  const nameEl = document.createElement('span');
  nameEl.className = 'eca-app-name';
  nameEl.textContent = app.name || app.startUrl || app.id;

  card.appendChild(iconBox);
  card.appendChild(nameEl);

  card.addEventListener('click', async (event) => {
    // Allow Cmd/Ctrl+Click or middle click to open in a new tab naturally
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1) {
      return;
    }
    event.preventDefault();

    if (app.installed && (app.bundlePath || app.canLaunch)) {
      try {
        const res = await sendNative({
          action: 'launchApp',
          appId: app.id,
          profile: state.profile || '',
          bundlePath: app.bundlePath || '',
        });
        if (res?.ok) return;
      } catch {
        // Fallback to opening URL below
      }
    }

    if (app.startUrl) {
      await chrome.tabs.create({ url: app.startUrl });
    }
  });

  return card;
}

function renderApps() {
  if (!state.connected) return;

  const total = state.apps.length;
  let installedCount = 0;
  let uninstalledCount = 0;
  const keyword = state.keyword.trim().toLowerCase();

  const filtered = [];
  for (const app of state.apps) {
    if (app.installed) {
      installedCount += 1;
    } else {
      uninstalledCount += 1;
    }

    const matchesStatus =
      state.filterMode === 'all' ||
      (state.filterMode === 'installed' && app.installed) ||
      (state.filterMode === 'uninstalled' && !app.installed);

    const searchHaystack = `${app.name || ''} ${app.startUrl || ''}`.toLowerCase();
    const matchesKeyword = !keyword || searchHaystack.includes(keyword);

    if (matchesStatus && matchesKeyword) {
      filtered.push(app);
    }
  }

  el.countAll.textContent = String(total);
  el.countInstalled.textContent = String(installedCount);
  el.countUninstalled.textContent = String(uninstalledCount);

  el.matchHint.classList.toggle('visible', keyword.length > 0);
  if (keyword.length > 0) {
    el.matchHint.textContent = `匹配 ${filtered.length}`;
  }

  el.setupCard.hidden = true;

  if (filtered.length === 0) {
    el.grid.hidden = true;
    el.emptyState.hidden = false;
    el.emptyText.textContent = keyword
      ? `未找到包含「${state.keyword.trim()}」的应用`
      : state.filterMode === 'uninstalled'
        ? '当前没有未安装的应用'
        : state.filterMode === 'installed'
          ? '当前没有已安装的应用'
          : '当前配置文件中还没有任何 Web 应用';
    return;
  }

  el.emptyState.hidden = true;
  el.grid.hidden = false;

  requestAnimationFrame(() => {
    const frag = document.createDocumentFragment();
    for (const app of filtered) {
      frag.appendChild(createAppCard(app));
    }
    el.grid.textContent = '';
    el.grid.appendChild(frag);
  });
}

async function fetchApps(showSpinner = false, explicitProfile = false) {
  if (showSpinner) {
    el.refreshBtn.classList.add('spinning');
  }
  try {
    const res = await sendNative({
      action: 'listApps',
      profile: state.profile || '',
      explicit: explicitProfile,
    });
    if (!res?.ok) {
      showSetupCard(res?.error || '本地桥接脚本返回异常');
      return;
    }

    state.connected = true;
    state.apps = Array.isArray(res.apps) ? res.apps : [];
    state.profiles = Array.isArray(res.profiles) ? res.profiles : [];
    state.profile = res.profile || state.profile;
    el.permissionBanner.hidden = !res.permissionDenied;
    if (res.debug) {
      console.info('[Enhanced Chrome Apps] host debug:', res.debug);
    }
    renderProfiles();
    renderApps();
    loadRemainingIcons();
  } catch (err) {
    showSetupCard(err.message);
  } finally {
    el.refreshBtn.classList.remove('spinning');
  }
}

async function loadRemainingIcons() {
  const missing = state.apps.filter((a) => !a.iconDataUrl).map((a) => a.id);
  if (missing.length === 0) return;

  const BATCH_SIZE = 15;
  let updated = false;
  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    const batch = missing.slice(i, i + BATCH_SIZE);
    try {
      const res = await sendNative({
        action: 'getIcons',
        profile: state.profile || '',
        appIds: batch,
      });
      if (res?.ok && res.icons) {
        for (const app of state.apps) {
          if (!app.iconDataUrl && res.icons[app.id]) {
            app.iconDataUrl = res.icons[app.id];
            updated = true;
          }
        }
      }
    } catch {
      break;
    }
  }
  if (updated) {
    renderApps();
  }
}

function bindEvents() {
  for (const tab of el.tabs) {
    tab.addEventListener('click', () => {
      setFilterMode(tab.dataset.mode);
    });
  }

  el.searchInput.addEventListener('input', () => {
    state.keyword = el.searchInput.value;
    updateClearButton();
    renderApps();
  });

  el.searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (el.searchInput.value) {
        el.searchInput.value = '';
        state.keyword = '';
        updateClearButton();
        renderApps();
      } else {
        el.searchInput.blur();
      }
    }
  });

  el.clearBtn.addEventListener('click', () => {
    el.searchInput.value = '';
    state.keyword = '';
    updateClearButton();
    el.searchInput.focus();
    renderApps();
  });

  el.profileSelect.addEventListener('change', async () => {
    state.profile = el.profileSelect.value;
    try {
      await chrome.storage.local.set({ [PROFILE_STORAGE_KEY]: state.profile });
    } catch {
      // Ignore
    }
    await fetchApps(true, true);
  });

  el.refreshBtn.addEventListener('click', () => {
    fetchApps(true);
  });

  el.nativeAppsBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'OPEN_NATIVE_APPS' });
  });

  el.openPrivacyBtn.addEventListener('click', async () => {
    try {
      await sendNative({ action: 'openPrivacySettings' });
    } catch {
      // Ignore
    }
  });

  el.revealHostBtn.addEventListener('click', async () => {
    try {
      await sendNative({ action: 'revealHostApp' });
    } catch {
      // Ignore
    }
  });

  el.copyCmdBtn.addEventListener('click', async () => {
    const cmd = el.installCmd.textContent || '';
    try {
      await navigator.clipboard.writeText(cmd);
      el.copyCmdBtn.textContent = '已复制 ✓';
      setTimeout(() => {
        el.copyCmdBtn.textContent = '复制命令';
      }, 1600);
    } catch {
      el.copyCmdBtn.textContent = '请手动复制';
    }
  });

  el.retryBtn.addEventListener('click', () => {
    fetchApps(true);
  });

  el.resetBtn.addEventListener('click', () => {
    state.keyword = '';
    el.searchInput.value = '';
    updateClearButton();
    setFilterMode('all');
  });

  window.addEventListener('keydown', (event) => {
    const activeTag = document.activeElement?.tagName;
    const isTyping =
      document.activeElement === el.searchInput ||
      activeTag === 'INPUT' ||
      activeTag === 'TEXTAREA' ||
      activeTag === 'SELECT';

    const isSlash = event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey;
    const isCmdK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';

    if ((isSlash && !isTyping) || isCmdK) {
      event.preventDefault();
      el.searchInput.focus();
      el.searchInput.select();
    }
  });

  // Auto-refresh when returning to the tab (e.g. right after installing/uninstalling a PWA)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.connected) {
      fetchApps(false);
    }
  });
}

async function init() {
  bindEvents();
  await loadSavedPreferences();
  await fetchApps(false);
}

init();
