// TomaPlan · Electron 主进程
// 职责边界：窗口 / 托盘 / 通知 / 本地数据文件 / 系统集成。
// 所有业务逻辑都在渲染层（app/），这里不做业务判断，避免第二套状态源。
'use strict';

const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, dialog, shell, nativeImage, protocol, net, session, globalShortcut, screen, powerSaveBlocker, powerMonitor } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { fetchWeather } = require('./weather-service');

const APP_AUMID = 'com.tomaplan.app';
// Windows 通知身份 = AppUserModelID + ToastActivatorCLSID + 开始菜单快捷方式。
// 三个值必须固定且写进快捷方式，否则 Action Center 会把发送者标成 Electron。
const APP_TOAST_CLSID = '{6C6F7A52-2E31-4C88-9D5B-7A1E3F9B2D40}';
app.setName('TomaPlan');
app.setAppUserModelId(APP_AUMID);
try {
  app.setToastActivatorCLSID(APP_TOAST_CLSID);
} catch (e) { /* 旧版 Electron 不提供该 API，保持默认身份 */ }

// 内存优先：默认关闭 GPU 合成，保留 GPU 光栅。界面仍是同一套渲染结果，
// 但不再为每个图层常驻一块合成纹理；满花园 180 株的实测帧率仍在 60fps 以上。
// 设置页可开启“GPU 硬件加速”，下次启动恢复完整 GPU 合成。

// ---------- 运行时路径 ----------
const APP_DIR = __dirname;
const APP_ROOT = path.join(APP_DIR, 'app');
const APP_ENTRY = 'app://local/index.html';

// 发布加固：构建脚本把发布包标记为 release，QA 包标记为 qa。
// 源码开发态没有该字段，仍按 dev 处理。只有 dev / qa 才开放 FF_* 调试通道。
function readBuildChannel() {
  try {
    const meta = require('./package.json');
    return meta && (meta.buildChannel === 'qa' || meta.buildChannel === 'release')
      ? meta.buildChannel
      : 'dev';
  } catch (e) { return 'dev'; }
}
const BUILD_CHANNEL = readBuildChannel();
const QA_ENABLED = !(app.isPackaged && BUILD_CHANNEL !== 'qa');

// 白噪音的三个站点统一使用这个持久化会话：cookie / localStorage / 登录状态都会留在本地，
// 与主界面的默认会话分开，避免站点数据和应用自己的数据混在一起。
const NOISE_PARTITION = 'persist:noise';
const NOISE_COOKIE_FILE = () => path.join(app.getPath('userData'), 'noise-cookies.json');
const FRAME_HOSTS = [
  /^https?:\/\/([^/]*\.)?white-noises\.com/i,
  /^https?:\/\/([^/]*\.)?lofi\.88lin\.eu\.org/i,
  /^https?:\/\/([^/]*\.)?bilibili\.com/i,
];
const FRAME_URL_OK = (url) => !url || url === 'about:blank' || FRAME_HOSTS.some((re) => re.test(url));

// 数据目录固定为 %APPDATA%\YanTuTomato（保留旧目录名，避免改产品名后丢用户存档）
// FF_DEMO / FF_EVAL / FF_CAPTURE 只在开发态与 QA 包生效，发布包不会因环境变量改数据目录。
// 这里不做“失败就静默用默认目录”：路径没切成功就标记 unsafe，后续所有数据读写直接拒绝，
// 避免 QA 脚本回落到真实存档目录，也避免发布版把数据写到另一个默认目录。
const REAL_USER_DATA = path.join(app.getPath('appData'), 'YanTuTomato');
const QA_SANDBOX_ROOT = path.join(APP_DIR, 'qa');
let DATA_MODE = 'release';
let DATA_PATH_ERROR = '';
function setDataRoot(target, mode) {
  try {
    // app.setPath 要求目标目录存在；先建目录，再切换。
    fs.mkdirSync(target, { recursive: true });
    app.setPath('userData', target);
    DATA_MODE = mode;
    DATA_PATH_ERROR = '';
  } catch (e) {
    DATA_MODE = 'unsafe';
    DATA_PATH_ERROR = target + '：' + (e && e.message ? e.message : e);
  }
}
if (QA_ENABLED && process.env.FF_DEMO) {
  setDataRoot(path.join(APP_DIR, 'qa', 'demo-data'), 'demo');
} else if (QA_ENABLED && (process.env.FF_EVAL || process.env.FF_CAPTURE)) {
  // 自动化脚本 / 截图脚本都可能清库或替换存档，一律隔离到沙箱目录，绝不碰用户真实存档。
  // 两者分目录：截图脚本的合成数据不会污染 eval 固定测试数据。
  const qaDataDir = process.env.FF_EVAL ? 'test-data' : 'capture-data';
  setDataRoot(path.join(APP_DIR, 'qa', qaDataDir), process.env.FF_EVAL ? 'eval' : 'capture');
} else {
  setDataRoot(REAL_USER_DATA, 'release');
}

// 数据读写守卫：发布模式只允许规范的真实存档目录；QA 模式只允许当前沙箱目录。
// 所有 store / backup / 数据文件写入都必须过这里，不能只靠脚本自觉。
function canonicalPath(p) {
  let s = path.resolve(String(p || ''));
  if (process.platform === 'win32') s = s.toLowerCase();
  return s;
}
function isPathInside(child, parent) {
  const rel = path.relative(canonicalPath(parent), canonicalPath(child));
  return rel === '' || (!!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}
function assertDataPath(file, action) {
  const what = action || '访问';
  if (DATA_MODE === 'unsafe') {
    throw new Error('数据目录未安全初始化，已拒绝' + what + '：' + DATA_PATH_ERROR);
  }
  const userData = canonicalPath(app.getPath('userData'));
  const target = canonicalPath(file);
  if (DATA_MODE === 'release') {
    if (userData !== canonicalPath(REAL_USER_DATA) || !isPathInside(target, REAL_USER_DATA)) {
      throw new Error('发布模式只允许写入真实存档目录，已拒绝' + what + '：' + file);
    }
    return;
  }
  if (!isPathInside(userData, QA_SANDBOX_ROOT) || !isPathInside(target, userData)) {
    throw new Error('QA 模式只允许写入当前沙箱目录，已拒绝' + what + '：' + file);
  }
}

const USER_DATA_DIR = app.getPath('userData');
const DATA_DIR = path.join(USER_DATA_DIR, 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backup');
// 便签插入的本地图片：文件本身放用户数据目录，便签正文只存 app://note-image/ 短地址。
// 不转 base64，避免 2000 字便签上限被图片撑爆，也避免 store.json 变成巨型文件。
const NOTE_IMAGE_DIR = path.join(app.getPath('userData'), 'note-images');

// ---------- GPU 硬件加速策略 ----------
// 三档：auto（默认，按显卡能力自动选）/ on（强制硬件合成）/ off（强制软件渲染）。
// auto 正常走完整 GPU 合成 + 光栅 + 零拷贝；如果上次启动检测到合成没起来，
// 或 GPU 进程崩过，下一次自动落回软件合成，先保证能用，再谈帧率。
const GPU_MODES = ['auto', 'on', 'off'];
const GPU_STATE_FILE = path.join(DATA_DIR, 'gpu-state.json');

function readGpuMode() {
  try {
    assertDataPath(STORE_FILE, '读取 GPU 配置');
    const obj = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8').replace(/^\uFEFF/, ''));
    const a = (obj && obj.settings && obj.settings.app) || {};
    if (GPU_MODES.includes(a.gpuMode)) return a.gpuMode;
    // 旧存档迁移：老开关是布尔值，true 视为「性能优先」，false/缺失走自动
    if (a.gpuAcceleration === true) return 'on';
    return 'auto';
  } catch (e) {
    return 'auto';
  }
}

function readGpuState() {
  try {
    assertDataPath(GPU_STATE_FILE, '读取 GPU 状态');
    const obj = JSON.parse(fs.readFileSync(GPU_STATE_FILE, 'utf8').replace(/^\uFEFF/, ''));
    return obj && typeof obj === 'object' ? obj : {};
  } catch (e) {
    return {};
  }
}

function writeGpuState(patch) {
  try {
    const next = Object.assign({}, readGpuState(), patch, { updatedAt: Date.now() });
    assertDataPath(GPU_STATE_FILE, '写入 GPU 状态');
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(GPU_STATE_FILE, JSON.stringify(next, null, 2), 'utf8');
    return next;
  } catch (e) {
    log('gpu state write fail', e && e.message);
    return null;
  }
}

const GPU_MODE = readGpuMode();
const GPU_STATE_ON_BOOT = readGpuState();
const GPU_BOOT_CRASH_COUNT = Math.min(999, Number(GPU_STATE_ON_BOOT.crashCount) || 0);
const GPU_LAST_CRASH_AT = Number(GPU_STATE_ON_BOOT.lastCrash && GPU_STATE_ON_BOOT.lastCrash.at) || 0;
const GPU_RECENT_CRASH = GPU_LAST_CRASH_AT > 0 && (Date.now() - GPU_LAST_CRASH_AT < 10 * 60 * 1000);
// 性能优先档的安全阀：10 分钟内连崩 3 次，本次先软件渲染，别让用户一开机就白窗；
// 档位本身不改，下次启动仍按用户选择再试硬件。
const GPU_CRASH_LOOP = GPU_BOOT_CRASH_COUNT >= 3 && GPU_RECENT_CRASH;
// 自动档历史回退次数 / 性能优先档防连崩的保护次数：连续 3 次软件启动后再试一次硬件，
// 避免一次偶发崩溃永久降级，也避免「性能优先」被旧 crashCount 永久钉在软件路径。
const GPU_AUTO_BOOTS = Math.max(0, Number(GPU_STATE_ON_BOOT.softwareBoots) || 0);
const GPU_SOFTWARE_RETRY = GPU_AUTO_BOOTS >= 3 && (
  (GPU_MODE === 'auto' && GPU_STATE_ON_BOOT.softwareFallback === true) ||
  (GPU_MODE === 'on' && GPU_CRASH_LOOP)
);

let GPU_FORCED_SOFTWARE = false;
let GPU_SOFTWARE_REASON = '';
if (GPU_MODE === 'off') {
  GPU_FORCED_SOFTWARE = true;
} else if (GPU_MODE === 'auto' && GPU_STATE_ON_BOOT.softwareFallback === true && !GPU_SOFTWARE_RETRY) {
  GPU_FORCED_SOFTWARE = true;
  GPU_SOFTWARE_REASON = String(GPU_STATE_ON_BOOT.fallbackReason || 'compositing-unavailable');
} else if (GPU_MODE === 'on' && GPU_CRASH_LOOP && !GPU_SOFTWARE_RETRY) {
  GPU_FORCED_SOFTWARE = true;
  GPU_SOFTWARE_REASON = 'gpu-crash-loop';
}
// 记录本次启动实际追加的开关，设置页和 QA 都能看到「到底走了哪条路」
const GPU_FLAGS = [];

if (GPU_FORCED_SOFTWARE) {
  // 软件路径：关 GPU 合成（保留 GPU 光栅可省内存）；「省内存」档再连 GPU 光栅一起关。
  app.commandLine.appendSwitch('disable-gpu-compositing');
  GPU_FLAGS.push('disable-gpu-compositing');
  if (GPU_MODE === 'off') {
    app.commandLine.appendSwitch('disable-gpu');
    GPU_FLAGS.push('disable-gpu');
  }
} else {
  // 硬件路径：合成 / 光栅 / 零拷贝 / 原生纹理，Windows 明确走 D3D11。
  // ignore-gpu-blocklist 让老集显和虚拟显卡也先试硬件，真崩了由 child-process-gone 兜底回退。
  for (const flag of ['enable-gpu-rasterization', 'enable-zero-copy', 'enable-native-gpu-memory-buffers', 'enable-accelerated-video-decode', 'ignore-gpu-blocklist']) {
    app.commandLine.appendSwitch(flag);
    GPU_FLAGS.push(flag);
  }
  if (process.platform === 'win32') {
    app.commandLine.appendSwitch('use-angle', 'd3d11');
    GPU_FLAGS.push('use-angle=d3d11');
  }
}

// 启动后探测一次真实渲染路径，结果缓存给设置页；不重复大对象。
let GPU_SNAPSHOT = null;
async function probeGpu(force) {
  if (GPU_SNAPSHOT && !force) return GPU_SNAPSHOT;
  let feature = {};
  try { feature = app.getGPUFeatureStatus() || {}; } catch (e) { /* 极少数平台不支持 */ }
  let basic = {};
  try { basic = await app.getGPUInfo('basic'); } catch (e) { /* 同上 */ }
  const devices = (basic && Array.isArray(basic.gpuDevice)) ? basic.gpuDevice : [];
  // Electron 的 basic 信息多数机器不带 active 标记，微软「基本渲染驱动」又总排在前边，
  // 所以优先挑第一个非微软适配器，拿 deviceString 当显卡名（比 0x8086/0x7d55 好认）。
  const dev = devices.find((d) => d && d.active)
    || devices.find((d) => d && d.deviceString && Number(d.vendorId) !== 5140)
    || devices[0] || {};
  const aux = (basic && basic.auxAttributes) || {};
  const VENDOR_NAMES = {
    32902: 'Intel', 4318: 'NVIDIA', 4098: 'AMD', 5140: 'Microsoft',
    5045: 'ARM', 20803: 'Qualcomm', 4112: 'Imagination',
  };
  const rendererText = String(aux.glRenderer || dev.deviceString || '');
  // 没有装显卡驱动 / 虚拟机 / 远程桌面时，Chromium 会退回 SwiftShader 或微软基本渲染驱动。
  // 这种“合成显示 enabled 但其实没有硬件”的情况不能当成硬件加速，否则设置页会误报。
  const softwareAdapter = /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render|basic render driver/i.test(rendererText);
  const compositing = String(feature.gpu_compositing || 'unknown');
  const accelerated = !GPU_FORCED_SOFTWARE
    && !softwareAdapter
    && /enabled/.test(compositing)
    && !/software/.test(compositing);
  const hex = (v) => (v == null ? '' : '0x' + Number(v).toString(16).padStart(4, '0'));
  GPU_SNAPSHOT = {
    mode: GPU_MODE,
    applied: GPU_FORCED_SOFTWARE ? 'software' : (accelerated ? 'accelerated' : 'fallback'),
    compositing,
    rasterization: String(feature.rasterization || 'unknown'),
    webgl: String(feature.webgl || 'unknown'),
    canvas2d: String(feature['2d_canvas'] || 'unknown'),
    videoDecode: String(feature.video_decode || 'unknown'),
    vendor: String(aux.glVendor || VENDOR_NAMES[Number(dev.vendorId)] || dev.vendorString || ''),
    renderer: rendererText,
    driver: [dev.driverVendor, dev.driverVersion].filter(Boolean).join(' '),
    vendorId: hex(dev.vendorId),
    deviceId: hex(dev.deviceId),
    softwareAdapter,
    softwareFallback: GPU_MODE !== 'off' && GPU_FORCED_SOFTWARE,
    fallbackReason: accelerated ? ''
      : (GPU_MODE === 'off' ? ''
        : (softwareAdapter ? 'software-adapter:' + (rendererText || 'unknown')
          : (GPU_SOFTWARE_REASON || ('compositing-unavailable:' + compositing)))),
    crashCount: Math.min(999, Number(readGpuState().crashCount) || 0),
    flags: GPU_FLAGS.slice(),
    checkedAt: Date.now(),
  };
  writeGpuState({ last: GPU_SNAPSHOT });
  return GPU_SNAPSHOT;
}

// 自动模式下的回落：记到 gpu-state.json，下次启动直接按软件路径起，
// 避免每次开机都先崩一次 GPU 进程再重画。
function markGpuFallback(reason) {
  if (GPU_MODE !== 'auto') return;
  const st = readGpuState();
  writeGpuState({
    softwareFallback: true,
    fallbackReason: reason,
    fallbackAt: Date.now(),
    crashCount: Number(st.crashCount) || 0,
    softwareBoots: 0,
  });
}

// GPU 进程是异步起来的：启动瞬间 getGPUFeatureStatus 常给出 disabled_software，
// 拿它当「硬件不可用」会把好机器永久降级（Intel Iris Xe 实测就是这样被误判的）。
// 先等 gpu-info-update（最多 4s），再隔 1.2s 复核一次，两次都不可用才认为真回落。
function waitGpuInfo(timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      try { app.removeListener('gpu-info-update', finish); } catch (e) { /* ignore */ }
      resolve();
    };
    app.once('gpu-info-update', finish);
    const t = setTimeout(finish, timeoutMs);
    if (t.unref) t.unref();
  });
}

let gpuSettledPromise = null;
async function probeGpuSettled() {
  await waitGpuInfo(4000);
  let gpu = await probeGpu(true);
  if (gpu.applied === 'fallback') {
    await new Promise((r) => setTimeout(r, 1200));
    gpu = await probeGpu(true);
  }
  // 探测落定后把真实路径推给页面，首帧的临时标记在这里被纠正
  try {
    if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
      win.webContents.send('ff:gpu-state', {
        fallback: gpu.applied !== 'accelerated',
        applied: gpu.applied,
        reason: gpu.fallbackReason || '',
      });
    }
  } catch (e) { /* 窗口还没建好就算了，信息在设置页里还能查 */ }
  return gpu;
}

// 便签小窗自己的窗口几何 + 字号，不混进 store.json
const NOTES_UI_FILE = path.join(DATA_DIR, 'notes-window.json');
const WINDOW_UI_FILE = path.join(DATA_DIR, 'main-window.json');

// 窗口底色跟着主题走：深色模式下如果还用浅色底，最小化恢复的一瞬间会白闪一下。
const WINDOW_BG = { light: '#f3f8f1', dark: '#101612' };
function windowBgOf(theme) {
  return WINDOW_BG[theme === 'dark' ? 'dark' : 'light'];
}
// 备份保留窗口：今天在内共 14 个自然日，跨天按本地日期算，避免凌晨/时区差一天
const BACKUP_RETENTION_DAYS = 14;
const DAILY_BACKUP_MAX = 14;

const isDev = !app.isPackaged && process.argv.includes('--dev');
// 开机自启时带 --hidden：只驻留托盘，不弹窗抢焦点
const START_HIDDEN = process.argv.includes('--hidden');
const QA = QA_ENABLED && process.env.FF_QA === '1';
const LOG_FILE = QA_ENABLED ? (process.env.FF_LOG || '') : '';
const CAPTURE_FILE = QA_ENABLED ? (process.env.FF_CAPTURE || '') : '';

// ---------- 调试日志（仅调试时写入，正常使用不产生文件） ----------
function log(...args) {
  if (!LOG_FILE) return;
  try {
    fs.appendFileSync(LOG_FILE, '[' + new Date().toISOString() + '] ' + args.map(a => {
      if (typeof a === 'string') return a;
      try { return JSON.stringify(a); } catch (e) { return String(a); }
    }).join(' ') + os.EOL);
  } catch (e) { /* 忽略 */ }
}

// ---------- 自定义协议 app:// ----------
// 用协议而不是 file:// 加载页面：ES 模块、fetch 在 file:// 下会被同源策略拦掉
protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
}]);

function registerAppProtocol() {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url);
      let rel = decodeURIComponent(url.pathname || '/');
      if (url.host === 'note-image') {
        const name = path.basename(rel);
        if (!/^note-[a-z0-9-]+\.(?:png|jpe?g|gif|webp|bmp)$/i.test(name)) {
          return new Response('forbidden', { status: 403 });
        }
        return await net.fetch(pathToFileURL(path.join(NOTE_IMAGE_DIR, name)).toString());
      }
      if (rel === '/' || rel === '') rel = '/index.html';
      const full = path.normalize(path.join(APP_ROOT, rel));
      const rootWithSep = APP_ROOT.endsWith(path.sep) ? APP_ROOT : APP_ROOT + path.sep;
      if (full !== APP_ROOT && !full.startsWith(rootWithSep)) {
        return new Response('forbidden', { status: 403 });
      }
      return await net.fetch(pathToFileURL(full).toString());
    } catch (e) {
      log('protocol error', e && e.message);
      return new Response('not found', { status: 404 });
    }
  });
}

// ---------- 数据文件读写（原子写入 + 每日备份） ----------
function ensureDirs() {
  assertDataPath(DATA_DIR, '创建数据目录');
  for (const d of [DATA_DIR, BACKUP_DIR, NOTE_IMAGE_DIR]) {
    try { fs.mkdirSync(d, { recursive: true }); } catch (e) { log('mkdir fail', d, e.message); }
  }
}

/** store.json 只接受可解析、带 sessions 数组的对象；拒绝半截 JSON / 空壳覆盖唯一存档 */
function validateStorePayload(text) {
  if (typeof text !== 'string' || !text.trim()) return '存档内容为空';
  if (text.length > 25 * 1024 * 1024) return '存档超过 25 MB，已拒绝写入';
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return '存档不是有效 JSON：' + e.message;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '存档结构不对';
  if (!Array.isArray(parsed.sessions)) return '存档缺少 sessions 数组';
  return '';
}

function atomicWrite(file, text) {
  assertDataPath(file, '写入数据文件');
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    // Windows 上目标被占用时 rename 会失败：先留一份 lastgood，再直接覆盖；
    // 覆盖中途失败时尽量把 lastgood 还原回来，避免留下半截 JSON。
    log('atomic rename fail, fallback direct write', file, e.message);
    const lastgood = file + '.lastgood';
    let saved = false;
    try {
      if (fs.existsSync(file)) { fs.copyFileSync(file, lastgood); saved = true; }
    } catch (err) { log('atomic lastgood copy fail', err.message); }
    try {
      fs.writeFileSync(file, text, 'utf8');
    } catch (err) {
      if (saved) {
        try { fs.copyFileSync(lastgood, file); } catch (err2) { log('atomic restore fail', err2.message); }
      }
      throw err;
    } finally {
      try { fs.unlinkSync(tmp); } catch (e2) { /* 忽略 */ }
    }
  }
}

/** 本地日期键（YYYY-MM-DD）：备份文件名与界面 dateKey 保持同一时区 */
function localDayKey(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/** 保留窗口的起点：今天在内共 14 个自然日，即今天往前 13 天的 00:00 */
function backupCutoffMs(now = new Date()) {
  const d = new Date(now.getTime());
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (BACKUP_RETENTION_DAYS - 1));
  return d.getTime();
}

/** 每日备份文件名里的日期（本地中午），用于按日期而不是 mtime 判新旧 */
function dailyBackupDayMs(name) {
  const m = /^store-(\d{4})-(\d{2})-(\d{2})\.json$/.exec(name || '');
  if (!m) return null;
  const ts = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0).getTime();
  return Number.isFinite(ts) ? ts : null;
}

/**
 * 备份清理：所有 store-*.json 都只保留最近 14 个自然日。
 * 每日备份按文件名日期判断，手动 / 升级前快照按文件修改时间判断；
 * 每日备份再额外限制最多 14 份，防止系统时间被调乱后堆出未来日期。
 */
function pruneBackups(now = new Date()) {
  assertDataPath(BACKUP_DIR, '清理备份');
  const cutoff = backupCutoffMs(now);
  try {
    const names = fs.readdirSync(BACKUP_DIR).filter(n => /^store-.*\.json$/.test(n));
    for (const name of names) {
      const file = path.join(BACKUP_DIR, name);
      let at = null;
      if (/^store-\d{4}-\d{2}-\d{2}\.json$/.test(name)) {
        at = dailyBackupDayMs(name);
      }
      if (at === null) {
        try { at = fs.statSync(file).mtimeMs; } catch (e) { continue; }
      }
      if (at < cutoff) {
        try { fs.unlinkSync(file); } catch (e) { /* 正被占用，下次再删 */ }
      }
    }
    const daily = fs.readdirSync(BACKUP_DIR)
      .filter(n => /^store-\d{4}-\d{2}-\d{2}\.json$/.test(n))
      .sort();
    while (daily.length > DAILY_BACKUP_MAX) {
      const old = daily.shift();
      try { fs.unlinkSync(path.join(BACKUP_DIR, old)); } catch (e) { /* 忽略 */ }
    }
  } catch (e) { log('backup prune fail', e.message); }
}

function backupStore(text) {
  try {
    const day = localDayKey();
    const file = path.join(BACKUP_DIR, 'store-' + day + '.json');
    if (!fs.existsSync(file)) atomicWrite(file, text);
    pruneBackups();
  } catch (e) { log('backup fail', e.message); }
}

/** 立刻留一份带时间戳的快照；带毫秒是为了同一秒内连点两次也不会互相覆盖 */
function backupSnapshot(text, prefix = 'store-manual', withSeconds = false) {
  const d = new Date();
  // 文件名沿用时间戳，但用本地时间拼，避免 UTC 命名与界面日期对不上
  const pad = (n) => String(n).padStart(2, '0');
  const pad3 = (n) => String(n).padStart(3, '0');
  const stamp = String(d.getFullYear()) + pad(d.getMonth() + 1) + pad(d.getDate()) +
    pad(d.getHours()) + pad(d.getMinutes()) +
    (withSeconds ? pad(d.getSeconds()) + pad3(d.getMilliseconds()) : '');
  const file = path.join(BACKUP_DIR, prefix + '-' + stamp + '.json');
  atomicWrite(file, text);
  pruneBackups(d);
  return file;
}

/** 只统计会直接影响用户资产的数量，用来识别“覆盖式写入”而不是普通增量保存 */
function storeDataShape(text) {
  try {
    const obj = JSON.parse(text);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const n = (v) => Array.isArray(v) ? v.length : 0;
    // 按日期分桶的数据（时间轴 / 日记）要先压成总条数，否则顶层只看得到对象键。
    const mapItems = (v) => {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return 0;
      return Object.values(v).reduce((sum, list) => sum + n(list), 0);
    };
    const boards = obj.tools && obj.tools.whiteboard && Array.isArray(obj.tools.whiteboard.boards)
      ? obj.tools.whiteboard.boards : [];
    return {
      sessions: n(obj.sessions),
      tasks: n(obj.tasks),
      deadlines: n(obj.deadlines),
      notes: n(obj.notes),
      plants: n(obj.garden && obj.garden.collection),
      timelineTodos: mapItems(obj.timelineTodos),
      timelineNotes: mapItems(obj.timelineNotes),
      diary: obj.diary && typeof obj.diary === 'object' && !Array.isArray(obj.diary)
        ? Object.keys(obj.diary).length : 0,
      whiteboardCards: boards.reduce((sum, board) => sum + n(board && board.nodes), 0),
    };
  } catch (e) {
    return null;
  }
}

function looksDestructiveStoreChange(prevText, nextText) {
  const a = storeDataShape(prevText);
  const b = storeDataShape(nextText);
  if (!a || !b) return false;
  return Object.keys(a).some((k) => a[k] >= 3 && b[k] <= Math.floor(a[k] * 0.5));
}

/**
 * 写入前快照：
 * - 恢复 / 清空 / 导入由渲染层显式带 reason，必须留一份当前存档；
 * - 普通保存只在任务、记录、倒数日、便签、植物数量腰斩时留一份。
 * 快照失败且属于“必须留”的场景时，返回 required 让调用方中止写入。
 */
function snapshotBeforeStoreWrite(nextText, forced) {
  let prev = '';
  try {
    if (!fs.existsSync(STORE_FILE)) return { ok: true, required: !!forced };
    prev = fs.readFileSync(STORE_FILE, 'utf8');
  } catch (e) {
    return { ok: false, required: !!forced, error: e.message };
  }
  if (prev === nextText) return { ok: true, required: !!forced };
  const destructive = !!forced || looksDestructiveStoreChange(prev, nextText);
  if (!destructive) return { ok: true, required: false };
  try {
    const file = backupSnapshot(prev, 'store-preoverwrite', true);
    log('pre-overwrite snapshot', file, forced ? 'forced' : 'destructive');
    return { ok: true, file, required: true };
  } catch (e) {
    return { ok: false, required: true, error: e.message };
  }
}

// ---------- 窗口 ----------
let win = null;
let notesWin = null;
let tray = null;
let lastWindowDisplayId = null;
let windowDisplayTimer = null;
let quitting = false;
let systemSessionEnding = false;
let quitFlushStarted = false;
let focusQuitPromptOpen = false;
let focusQuitConfirmed = false;
let rendererReady = false;
let sessionEndResetTimer = null;
// 硬件路径稳定计时器：连续跑满 5 分钟才清「上次崩过」的降级标记
let accelerateOkTimer = null;
let powerBlockerId = null;
let powerBlockerType = '';
// 渲染层同步过来的计时状态：主进程只用来做退出确认，不参与计时
let timerStatus = { status: 'idle', kind: 'focus' };
let waitAlarmActive = false;
let miniNoteSeq = 0;
const miniNotePending = new Map();

// 空闲时允许 Chromium 冻结后台渲染；只有计时运行中才关闭节流，保证倒计时不被冻结。
// 这不会改变前台画面，只避免“最小化到托盘且没在计时”时继续空转动画。
let backgroundThrottleState = null;
let rendererRecoveryTimer = null;
let rendererRecoveryWindow = 0;
let rendererRecoveryCount = 0;
function syncBackgroundThrottling() {
  if (!win || win.isDestroyed()) return;
  // QA 自动化不受窗口遮挡影响：Windows 判定窗口被遮住时 Chromium 会节流 setTimeout，
  // 同一份冒烟脚本会从 30 秒拖到 90 秒以上，表现成“日志里没有 EVAL_RESULT”。
  const keepRendering = QA_MODE || timerStatus.status === 'running' || waitAlarmActive;
  const next = !keepRendering;
  if (backgroundThrottleState === next) return;
  backgroundThrottleState = next;
  try { win.webContents.setBackgroundThrottling(next); } catch (e) { /* 忽略 */ }
}

// 系统睡眠恢复 / 托盘隐藏后重新显示时，Chromium 可能丢掉最后一帧或渲染进程被系统回收。
// 先 invalidate 逼一次重绘；如果渲染进程已经没了（isCrashed / render-process-gone），
// 就重新加载本地页面，避免窗口一直停在白屏。限制 60 秒内最多重载 3 次，防止崩溃循环。
function scheduleMainWindowReload(reason, delay) {
  if (quitting || !win || win.isDestroyed() || rendererRecoveryTimer) return;
  const now = Date.now();
  if (now - rendererRecoveryWindow > 60000) {
    rendererRecoveryWindow = now;
    rendererRecoveryCount = 0;
  }
  if (rendererRecoveryCount >= 3) {
    log('recover suppressed', reason);
    return;
  }
  rendererRecoveryTimer = setTimeout(() => {
    rendererRecoveryTimer = null;
    if (quitting || !win || win.isDestroyed()) return;
    const wc = win.webContents;
    if (!wc || wc.isDestroyed()) return;
    try {
      rendererRecoveryCount++;
      log('recover main window', reason, 'attempt=' + rendererRecoveryCount);
      wc.reloadIgnoringCache();
    } catch (e) { log('recover main window fail', reason, e && e.message); }
  }, Math.max(0, Number(delay) || 0));
}

function nudgeMainWindowPaint(reason) {
  if (!win || win.isDestroyed()) return;
  const wc = win.webContents;
  if (!wc || wc.isDestroyed()) return;
  try {
    if (wc.isCrashed()) {
      scheduleMainWindowReload('crashed:' + reason, 0);
      return;
    }
    wc.invalidate();
    log('paint nudge', reason);
  } catch (e) { log('paint nudge fail', reason, e && e.message); }
}

// ---------- 主窗口几何 ----------
// 尺寸/位置只属于这台机器，单独放 main-window.json，不污染业务数据。
function readWindowUi() {
  try {
    if (!fs.existsSync(WINDOW_UI_FILE)) return {};
    const obj = JSON.parse(fs.readFileSync(WINDOW_UI_FILE, 'utf8'));
    return obj && typeof obj === 'object' ? obj : {};
  } catch (e) {
    log('window ui read fail', e.message);
    return {};
  }
}

function writeWindowUi(patch) {
  try {
    const cur = readWindowUi();
    const next = { ...cur, ...(patch && typeof patch === 'object' ? patch : {}) };
    ensureDirs();
    atomicWrite(WINDOW_UI_FILE, JSON.stringify(next, null, 2));
    return next;
  } catch (e) {
    log('window ui save fail', e.message);
    return readWindowUi();
  }
}

function fitWindowBounds(ui) {
  const primary = screen.getPrimaryDisplay().workArea;
  // 先按上次坐标找最近的屏幕，再按那块屏幕夹尺寸：副屏比主屏大时不会被压回主屏宽度
  const hasX = Number.isFinite(Number(ui.x));
  const hasY = Number.isFinite(Number(ui.y));
  // 用保存窗口的中心点判断属于哪块屏，而不是左上角：窗口横跨两屏时左上角常常还在主屏，
  // 会被误判成主屏并把副屏上的大窗口夹回主屏。与 ensureWindowOnScreen() 的中心点策略保持一致。
  const savedW = Math.max(1, Math.round(Number(ui.width) || 1180));
  const savedH = Math.max(1, Math.round(Number(ui.height) || 790));
  const area = (hasX && hasY)
    ? screen.getDisplayNearestPoint({
      x: Math.round(Number(ui.x) + savedW / 2),
      y: Math.round(Number(ui.y) + savedH / 2),
    }).workArea
    : primary;
  // 最小尺寸不能写死大于工作区：1024×600 / 小副屏上 980×660 会直接超出屏幕
  const minWidth = Math.min(980, area.width);
  const minHeight = Math.min(660, area.height);
  const rawW = Math.max(minWidth, Math.round(Number(ui.width) || 1180));
  const rawH = Math.max(minHeight, Math.round(Number(ui.height) || 790));
  const width = Math.min(rawW, area.width);
  const height = Math.min(rawH, area.height);
  const defX = area.x + Math.round((area.width - width) / 2);
  const defY = area.y + Math.round((area.height - height) / 2);
  let x = hasX ? Math.round(Number(ui.x)) : defX;
  let y = hasY ? Math.round(Number(ui.y)) : defY;
  // 上次在副屏、副屏被拔掉时，夹回最近一块屏幕，避免窗口落在可见区域外
  x = Math.min(area.x + area.width - width, Math.max(area.x, x));
  y = Math.min(area.y + area.height - height, Math.max(area.y, y));
  return {
    width,
    height,
    x,
    y,
    minWidth,
    minHeight,
    maximized: !!ui.maximized,
  };
}

function readStartMinimized() {
  try {
    if (!fs.existsSync(STORE_FILE)) return false;
    const obj = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
    return !!(obj && obj.settings && obj.settings.app && obj.settings.app.startMinimized);
  } catch (e) {
    log('read start-minimized fail', e.message);
    return false;
  }
}

let winGeoTimer = null;

/** 最大化时存 getNormalBounds，下次启动恢复原尺寸后再最大化 */
function saveWindowState() {
  if (!win || win.isDestroyed()) return;
  try {
    const maximized = win.isMaximized();
    const b = maximized ? win.getNormalBounds() : win.getBounds();
    writeWindowUi({ ...b, maximized });
  } catch (e) {
    log('window state save fail', e.message);
  }
}

function scheduleWindowSave() {
  if (winGeoTimer) clearTimeout(winGeoTimer);
  winGeoTimer = setTimeout(() => { winGeoTimer = null; saveWindowState(); }, 400);
}

/**
 * 主窗口跨屏：重新声明一次任务栏归属。
 * Windows 的系统托盘图标固定在主屏通知区，没有 API 能把它搬到副屏；
 * 但窗口自己的任务栏按钮应该跟着窗口走，跨屏后 setSkipTaskbar(false)
 * 让 Shell 重新按当前显示器挂载，避免从托盘恢复后按钮还留在旧屏。
 */
function currentWindowDisplay() {
  if (!win || win.isDestroyed()) return null;
  try {
    const b = win.getBounds();
    return screen.getDisplayNearestPoint({
      x: Math.round(b.x + b.width / 2),
      y: Math.round(b.y + b.height / 2),
    });
  } catch (e) {
    return null;
  }
}

function syncWindowDisplay(reason) {
  if (!win || win.isDestroyed()) return;
  const display = currentWindowDisplay();
  if (!display) return;
  if (lastWindowDisplayId === display.id) return;
  const previous = lastWindowDisplayId;
  lastWindowDisplayId = display.id;
  try {
    // 跨屏后重挂一次任务栏入口；false 是目标状态，不隐藏窗口。
    win.setSkipTaskbar(false);
  } catch (e) { /* 忽略 */ }
  log('window display', reason || 'sync', previous == null ? 'init' : previous, '->', display.id,
    'primary=' + (display.id === screen.getPrimaryDisplay().id));
}

function scheduleWindowDisplaySync(reason) {
  if (windowDisplayTimer) clearTimeout(windowDisplayTimer);
  windowDisplayTimer = setTimeout(() => {
    windowDisplayTimer = null;
    syncWindowDisplay(reason);
  }, 240);
}

/** 显示器被拔掉 / 改分辨率后，窗口若已完全跑到屏幕外就夹回最近工作区。 */
function ensureWindowOnScreen(reason) {
  if (!win || win.isDestroyed() || win.isMaximized()) return;
  let b;
  try { b = win.getBounds(); } catch (e) { return; }
  const displays = screen.getAllDisplays();
  const visible = displays.some((d) => {
    const a = d.workArea;
    return b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y;
  });
  if (visible) return;
  const area = screen.getDisplayNearestPoint({
    x: Math.round(b.x + b.width / 2),
    y: Math.round(b.y + b.height / 2),
  }).workArea;
  const width = Math.min(b.width, area.width);
  const height = Math.min(b.height, area.height);
  const x = Math.min(area.x + area.width - width, Math.max(area.x, b.x));
  const y = Math.min(area.y + area.height - height, Math.max(area.y, b.y));
  try {
    win.setBounds({ x, y, width, height });
    log('window clamped on display change', reason || '', JSON.stringify({ x, y, width, height }));
  } catch (e) { log('window clamp fail', e.message); }
}

function wireWindowGuards(target) {
  // 应用窗口只允许留在本地 app:// 页面；外链交给系统浏览器，不新开 Electron 窗口
  target.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url || '')) {
      try { shell.openExternal(url); } catch (e) { /* 忽略 */ }
    }
    return { action: 'deny' };
  });
  target.webContents.on('will-navigate', (event, url) => {
    if (/^app:\/\/local\//i.test(url || '')) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url || '')) {
      try { shell.openExternal(url); } catch (e) { /* 忽略 */ }
    }
    log('window nav blocked', url);
  });
}

// 只允许白噪音三个站点在 webview 里打开；guest 不给 Node、不注入 preload，
// 外链一律交给系统浏览器，避免内嵌页面把主进程能力带出去。
function wireEmbeddedWebviews(owner) {
  owner.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    if (!FRAME_URL_OK(params && params.src)) {
      event.preventDefault();
      log('webview blocked', params && params.src);
      return;
    }
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.partition = NOISE_PARTITION;
    // 切走或最小化时 guest 自己的计时器/媒体也不能被冻结，否则后台播放会断
    webPreferences.backgroundThrottling = false;
  });
  owner.webContents.on('did-attach-webview', (event, guest) => {
    guest.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url || '')) {
        try { shell.openExternal(url); } catch (e) { /* 忽略 */ }
      }
      return { action: 'deny' };
    });
    guest.on('will-navigate', (e, url) => {
      if (!FRAME_URL_OK(url)) {
        e.preventDefault();
        log('webview nav blocked', url);
      }
    });
  });
}

function flushNoiseCookies() {
  try { session.fromPartition(NOISE_PARTITION).cookies.flushStore().catch(() => {}); } catch (e) { /* 忽略 */ }
}

// 白噪音站点有些偏好用的是“会话 cookie”（没有过期时间），Chromium 退出就会清掉。
// 这里单独做一份 cookie 快照：登录态、音量、站点偏好这类 cookie 关掉应用再打开也还在。
// 只处理 persist:noise 分区，不碰主界面的默认会话。
const noiseCookieCache = new Map();
let noiseCookieTimer = null;

function cookieKey(c) {
  return String(c.domain || '') + '|' + String(c.path || '/') + '|' + String(c.name || '');
}

function cookieToStored(c) {
  return {
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path || '/',
    secure: !!c.secure,
    httpOnly: !!c.httpOnly,
    sameSite: c.sameSite || 'unspecified',
    expirationDate: c.expirationDate || null,
  };
}

function writeNoiseCookieFile() {
  if (noiseCookieTimer) { clearTimeout(noiseCookieTimer); noiseCookieTimer = null; }
  try {
    assertDataPath(NOISE_COOKIE_FILE(), '写入白噪音会话');
    fs.writeFileSync(NOISE_COOKIE_FILE(), JSON.stringify(Array.from(noiseCookieCache.values())), 'utf8');
  } catch (e) { log('noise cookies save fail', e && e.message); }
}

function scheduleNoiseCookieSave() {
  if (noiseCookieTimer) return;
  noiseCookieTimer = setTimeout(() => { noiseCookieTimer = null; writeNoiseCookieFile(); }, 250);
}

async function restoreNoiseCookies() {
  const ses = session.fromPartition(NOISE_PARTITION);
  let stored = [];
  try {
    const raw = fs.readFileSync(NOISE_COOKIE_FILE(), 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) stored = parsed;
  } catch (e) { /* 第一次运行没有快照 */ }

  for (const c of stored) {
    if (!c || !c.name || !c.domain) continue;
    try {
      const host = String(c.domain).replace(/^\./, '');
      const url = (c.secure ? 'https://' : 'https://') + host + (c.path || '/');
      const details = {
        url,
        name: c.name,
        value: c.value == null ? '' : String(c.value),
        domain: c.domain,
        path: c.path || '/',
        secure: !!c.secure,
        httpOnly: !!c.httpOnly,
        sameSite: c.sameSite || 'unspecified',
        // 会话 cookie 落盘时给一年有效期；站点本来能用的登录态/偏好才不会丢
        expirationDate: c.expirationDate || (Date.now() / 1000 + 365 * 24 * 3600),
      };
      await ses.cookies.set(details);
    } catch (e) { /* 单个 cookie 坏了不影响其它 */ }
  }

  // 以磁盘快照初始化内存缓存，之后由 changed 事件增量维护
  for (const c of stored) noiseCookieCache.set(cookieKey(c), c);
  try {
    const live = await ses.cookies.get({});
    for (const c of live) {
      const item = cookieToStored(c);
      noiseCookieCache.set(cookieKey(item), item);
    }
  } catch (e) { /* 忽略 */ }
  ses.cookies.on('changed', (event, cookie, cause, removed) => {
    if (!cookie) return;
    const key = cookieKey(cookie);
    if (removed) noiseCookieCache.delete(key);
    else noiseCookieCache.set(key, cookieToStored(cookie));
    scheduleNoiseCookieSave();
  });
  log('noise cookies restored', stored.length, 'live', noiseCookieCache.size);
}

function createWindow() {
  // 截图模式走离屏渲染：不弹窗、不抢焦点，画面也不会因为被遮挡而卡在旧帧
  const offscreen = !!CAPTURE_FILE;
  const ui = readWindowUi();
  const geo = fitWindowBounds(ui);
  const hideOnStart = START_HIDDEN || readStartMinimized();
  win = new BrowserWindow({
    width: geo.width,
    height: geo.height,
    x: geo.x,
    y: geo.y,
    minWidth: geo.minWidth,
    minHeight: geo.minHeight,
    show: false,
    backgroundColor: windowBgOf(ui.theme),
    title: 'TomaPlan',
    icon: path.join(APP_DIR, 'assets', 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(APP_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      offscreen,
      backgroundThrottling: true, // 空闲/托盘时冻结后台渲染；计时运行时由 syncBackgroundThrottling 临时关闭节流
      webviewTag: true, // 白噪音页需要用 webview 跑独立持久会话，才能保住 cookie 与站点偏好
    },
  });

  wireEmbeddedWebviews(win);
  wireWindowGuards(win);

  // 最小化再恢复时窗口会重绘一次，重新兜一遍底色，避免深色主题先露一帧白
  win.on('restore', () => {
    try { win.setBackgroundColor(windowBgOf(readWindowUi().theme)); } catch (e) { /* 忽略 */ }
  });

  if (geo.maximized && !offscreen) win.maximize();
  log('window bounds', JSON.stringify(geo), 'hideOnStart=', hideOnStart);

  win.once('ready-to-show', () => {
    if (!offscreen && !hideOnStart) win.show();
    syncWindowDisplay('ready');
    syncBackgroundThrottling();
    log('ready show hidden=', hideOnStart, 'visible=', win.isVisible(), 'maximized=', win.isMaximized());
    if (isDev) win.webContents.openDevTools({ mode: 'detach' });
  });

  win.loadURL(APP_ENTRY).catch(e => log('load fail', e && e.message));

  // ready-to-show 在极少数机器上不触发（窗口就永远藏在后台，只在托盘里），
  // 页面加载完再兜一次：正常模式必须让用户看见窗口
  win.webContents.once('did-finish-load', () => {
    if (offscreen || hideOnStart) return;
    if (!win.isVisible()) {
      log('show fallback after load');
      try {
        win.show();
        win.focus();
        log('after show visible=', win.isVisible(), 'minimized=', win.isMinimized());
      } catch (e) { log('show fail', e && e.message); }
    }
  });

  // 页面每次重载后都留一条记录，用来确认白屏兜底确实把页面重新装回来了
  win.webContents.on('did-finish-load', () => log('did-finish-load', win && win.isVisible()));

  // 渲染层日志与崩溃写入调试文件，便于排查
  win.webContents.on('console-message', (...args) => {
    const d = args[1];
    if (d && typeof d === 'object' && 'message' in d) log('console', d.level, d.message, d.lineNumber);
    else log('console', args[1], args[2]);
  });
  win.webContents.on('preload-error', (e, p, err) => log('preload-error', p, err && err.message));
  win.webContents.on('render-process-gone', (e, d) => {
    log('render-gone', d && d.reason);
    if (!quitting && (!d || d.reason !== 'clean-exit')) scheduleMainWindowReload('render-gone:' + (d && d.reason), 250);
  });
  win.webContents.on('unresponsive', () => {
    log('renderer-unresponsive');
    if (win && win.isVisible()) scheduleMainWindowReload('unresponsive', 3000);
  });
  win.webContents.on('responsive', () => {
    log('renderer-responsive');
    if (rendererRecoveryTimer) {
      clearTimeout(rendererRecoveryTimer);
      rendererRecoveryTimer = null;
    }
  });
  win.webContents.on('did-fail-load', (e, code, desc, url) => log('did-fail-load', code, desc, url));

  // 外链走系统浏览器，不在应用内开窗
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  win.on('show', () => {
    syncBackgroundThrottling();
    scheduleWindowDisplaySync('show');
    // 从托盘 / 系统待机回来时，窗口可能是“已显示但最后一帧丢了”。
    // 等一帧再逼重绘，避免和 show 自身的首帧绘制抢时序。
    setTimeout(() => nudgeMainWindowPaint('show'), 80);
  });
  win.on('hide', syncBackgroundThrottling);
  win.on('minimize', syncBackgroundThrottling);
  win.on('restore', () => {
    syncBackgroundThrottling();
    scheduleWindowDisplaySync('restore');
    setTimeout(() => nudgeMainWindowPaint('restore'), 80);
  });

  // 关闭 = 收进托盘；真正退出走托盘菜单或 app.quit()
  // Windows 注销 / 关机时不能把窗口藏起来拦下系统流程，交由系统结束。
  // 系统可能发出 query-session-end 后又取消关机；8 秒内没等到 session-end 就复位，
  // 否则之后点关闭会被误判为系统结束而直接退出，不再收进托盘。
  win.on('query-session-end', () => {
    systemSessionEnding = true;
    if (sessionEndResetTimer) clearTimeout(sessionEndResetTimer);
    sessionEndResetTimer = setTimeout(() => {
      sessionEndResetTimer = null;
      if (!quitting) systemSessionEnding = false;
    }, 8000);
    if (sessionEndResetTimer.unref) sessionEndResetTimer.unref();
  });
  win.on('session-end', () => {
    if (sessionEndResetTimer) { clearTimeout(sessionEndResetTimer); sessionEndResetTimer = null; }
    systemSessionEnding = true;
    quitting = true;
  });
  win.on('close', (e) => {
    if (winGeoTimer) { clearTimeout(winGeoTimer); winGeoTimer = null; }
    saveWindowState();
    if (quitting || systemSessionEnding) return;
    e.preventDefault();
    win.hide();
  });

  win.on('move', () => { scheduleWindowSave(); scheduleWindowDisplaySync('move'); });
  win.on('resize', scheduleWindowSave);
  win.on('maximize', () => { scheduleWindowSave(); scheduleWindowDisplaySync('maximize'); });
  win.on('unmaximize', scheduleWindowSave);

  win.on('closed', () => {
    if (winGeoTimer) { clearTimeout(winGeoTimer); winGeoTimer = null; }
    win = null;
  });

  return win;
}

// ---------- 便签小窗 ----------
// 一张常驻在桌面右下角的窄窗：输入一句就存，置顶的排在最前。
// 它不直接写 store.json，所有增删改都转发给主窗口，保证只有一个写入方。

function readNotesUi() {
  try {
    if (!fs.existsSync(NOTES_UI_FILE)) return {};
    const obj = JSON.parse(fs.readFileSync(NOTES_UI_FILE, 'utf8'));
    return obj && typeof obj === 'object' ? obj : {};
  } catch (e) { return {}; }
}

function writeNotesUi(patch) {
  try {
    const cur = readNotesUi();
    const next = { ...cur, ...(patch && typeof patch === 'object' ? patch : {}) };
    next.fontScale = Math.min(1.35, Math.max(0.85, Number(next.fontScale) || 1));
    ensureDirs();
    atomicWrite(NOTES_UI_FILE, JSON.stringify(next, null, 2));
    return next;
  } catch (e) {
    log('notes ui save fail', e.message);
    return readNotesUi();
  }
}

function fitNotesBounds(ui) {
  const fallback = screen.getPrimaryDisplay().workArea;
  const width = Math.min(720, Math.max(300, Math.round(Number(ui.width) || 340)));
  const height = Math.min(900, Math.max(360, Math.round(Number(ui.height) || 480)));
  let x = Number.isFinite(Number(ui.x)) ? Math.round(Number(ui.x)) : fallback.x + fallback.width - width - 24;
  let y = Number.isFinite(Number(ui.y)) ? Math.round(Number(ui.y)) : fallback.y + fallback.height - height - 24;
  // 上次可能在副屏，找最近的显示器再夹回工作区，避免窗口跑到屏幕外
  const area = screen.getDisplayNearestPoint({ x, y }).workArea;
  x = Math.min(area.x + area.width - width, Math.max(area.x, x));
  y = Math.min(area.y + area.height - height, Math.max(area.y, y));
  return {
    width,
    height,
    x,
    y,
    fontScale: Math.min(1.35, Math.max(0.85, Number(ui.fontScale) || 1)),
  };
}

function notifyNotesMini(open) {
  try {
    if (win && !win.isDestroyed()) win.webContents.send('ff:notes-mini', !!open);
  } catch (e) { /* 忽略 */ }
}

function createNotesWindow() {
  if (notesWin && !notesWin.isDestroyed()) {
    notesWin.show();
    notesWin.focus();
    notifyNotesMini(true);
    return notesWin;
  }
  const ui = readNotesUi();
  const geo = fitNotesBounds(ui);
  notesWin = new BrowserWindow({
    width: geo.width,
    height: geo.height,
    x: geo.x,
    y: geo.y,
    minWidth: 300,
    minHeight: 360,
    frame: false,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#f7faf3',
    icon: path.join(APP_DIR, 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(APP_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  try { notesWin.setAlwaysOnTop(true, 'floating'); } catch (e) { /* 忽略 */ }
  wireWindowGuards(notesWin);
  notesWin.loadURL('app://local/notes-window.html').catch(e => log('notes window load fail', e && e.message));
  notesWin.once('ready-to-show', () => {
    if (notesWin && !notesWin.isDestroyed()) notesWin.show();
  });
  notifyNotesMini(true);

  // 位置 / 大小变化后合并保存，拖动结束约 350ms 才写一次文件
  let geoTimer = null;
  const saveGeo = () => {
    if (!notesWin || notesWin.isDestroyed()) return;
    const b = notesWin.getBounds();
    writeNotesUi(b);
  };
  const scheduleGeo = () => {
    if (geoTimer) clearTimeout(geoTimer);
    geoTimer = setTimeout(saveGeo, 350);
  };
  notesWin.on('move', scheduleGeo);
  notesWin.on('resize', scheduleGeo);

  // 自动化验收：把小窗画面存成 PNG（仅调试时设置 FF_MINI_SHOT）
  const shot = QA_ENABLED ? (process.env.FF_MINI_SHOT || '') : '';
  if (shot) {
    setTimeout(async () => {
      try {
        const img = await notesWin.webContents.capturePage();
        fs.writeFileSync(shot, img.toPNG());
        log('mini shot', shot, img.getSize());
      } catch (e) { log('mini shot fail', e.message); }
    }, 2600);
  }
  notesWin.on('closed', () => {
    if (geoTimer) { clearTimeout(geoTimer); geoTimer = null; }
    notesWin = null;
    notifyNotesMini(false);
  });
  return notesWin;
}

function closeNotesWindow() {
  if (notesWin && !notesWin.isDestroyed()) {
    try { writeNotesUi(notesWin.getBounds()); } catch (e) { /* 忽略 */ }
    notesWin.close();
  }
  notesWin = null;
}

function toggleNotesWindow() {
  if (notesWin && !notesWin.isDestroyed()) closeNotesWindow();
  else createNotesWindow();
}

function readNotesFromDisk() {
  try {
    if (!fs.existsSync(STORE_FILE)) return [];
    const data = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
    const list = Array.isArray(data.notes) ? data.notes : [];
    return list
      .filter(n => n && typeof n.text === 'string' && n.text.trim())
      .map(n => ({
        id: String(n.id || ''),
        text: String(n.text).slice(0, 2000),
        pinned: !!n.pinned,
        updatedAt: Number(n.updatedAt) || 0,
      }))
      .sort((a, b) => (b.pinned - a.pinned) || (b.updatedAt - a.updatedAt))
      .slice(0, 20);
  } catch (e) {
    log('notes mini read fail', e.message);
    return [];
  }
}

// Windows toast 的身份来自 AppUserModelID + ToastActivatorCLSID + 开始菜单快捷方式。
// 只在打包态创建，开发态写 electron.exe 会让通知错误地归到 Electron。
function cleanupLegacyShortcuts() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const startDir = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  const ourElectron = path.join(APP_DIR, 'node_modules', 'electron').toLowerCase();
  const candidates = [
    path.join(app.getPath('desktop'), '研途番茄.lnk'),
    path.join(startDir, '研途番茄.lnk'),
    path.join(startDir, 'Electron.lnk'),
  ];
  for (const lnk of candidates) {
    if (!fs.existsSync(lnk)) continue;
    try {
      const d = shell.readShortcutLink(lnk);
      const target = String(d.target || '').toLowerCase();
      const aumid = String(d.appUserModelId || '');
      const isOldBrand = path.basename(lnk) === '研途番茄.lnk' && (target.includes('研途番茄') || aumid === 'com.yantu.tomato');
      const isOurDevElectron = path.basename(lnk) === 'Electron.lnk' && (
        aumid === 'com.yantu.tomato'
        || target.includes('forest-focus-v2\\node_modules\\electron')
        || target.includes(ourElectron)
      );
      if (isOldBrand || isOurDevElectron) {
        fs.unlinkSync(lnk);
        log('legacy shortcut removed', lnk);
      }
    } catch (e) {
      log('legacy shortcut inspect fail', lnk, e.message);
    }
  }
}

function ensureAppShortcuts() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  cleanupLegacyShortcuts();
  // 通知点击走自定义协议：即使主进程已经退出，Windows 也会直接拉起 TomaPlan.exe，
  // 不会再去解析旧的 electron.exe 快捷方式。
  try {
    app.setAsDefaultProtocolClient('tomaplan');
  } catch (e) {
    log('protocol register fail', e.message);
  }
  const target = process.execPath;
  const cwd = path.dirname(target);
  const icon = path.join(APP_DIR, 'assets', 'icon.ico');
  const details = {
    target,
    cwd,
    description: 'TomaPlan · 专注计时',
    icon,
    iconIndex: 0,
    appUserModelId: APP_AUMID,
    toastActivatorClsid: APP_TOAST_CLSID,
  };
  const paths = [
    path.join(app.getPath('desktop'), 'TomaPlan.lnk'),
    path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'TomaPlan.lnk'),
  ];
  for (const lnk of paths) {
    try {
      fs.mkdirSync(path.dirname(lnk), { recursive: true });
      const ok = shell.writeShortcutLink(lnk, fs.existsSync(lnk) ? 'update' : 'create', details);
      log('shortcut', lnk, ok);
    } catch (e) {
      log('shortcut fail', lnk, e.message);
    }
  }
}

function createTray() {
  // 托盘按 DPI 给同一枚 TomaPlan 主标的两档位图：100% 用 16px，200% 用 32px。
  // 不用单张 32px 让系统硬缩，缩放后环线和嫩芽会糊掉。
  let img = nativeImage.createEmpty();
  try {
    const p16 = path.join(APP_DIR, 'assets', 'tray16.png');
    const p32 = path.join(APP_DIR, 'assets', 'tray.png');
    if (fs.existsSync(p16) && fs.existsSync(p32)) {
      img.addRepresentation({ scaleFactor: 1, buffer: fs.readFileSync(p16) });
      img.addRepresentation({ scaleFactor: 2, buffer: fs.readFileSync(p32) });
    }
  } catch (e) { log('tray reps fail', e.message); }
  if (img.isEmpty()) img = nativeImage.createFromPath(path.join(APP_DIR, 'assets', 'tray.png'));
  if (img.isEmpty()) img = nativeImage.createFromPath(path.join(APP_DIR, 'assets', 'tray16.png'));
  if (img.isEmpty()) img = nativeImage.createFromPath(path.join(APP_DIR, 'assets', 'icon.ico'));
  if (img.isEmpty()) return;
  try {
    tray = new Tray(img);
    tray.setToolTip('TomaPlan');
    const menu = Menu.buildFromTemplate([
      { label: '显示主界面', click: () => showWindow() },
      { label: '开始 / 暂停', click: () => sendTrayCommand('toggle') },
      { label: '跳过休息', click: () => sendTrayCommand('skip') },
      { type: 'separator' },
      // 这里不能提前把 quitting 设成 true，否则 before-quit 里的专注中确认会被绕过
      { label: '退出', click: () => app.quit() },
    ]);
    tray.setContextMenu(menu);
    tray.on('click', () => showWindow());
    tray.on('double-click', () => showWindow());
  } catch (e) { log('tray fail', e.message); }
}

function showWindow() {
  if (!win) { createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  // 已显示但白屏时不会触发 show 事件；托盘点击是无条件的一次重绘兜底。
  setTimeout(() => nudgeMainWindowPaint('tray-show'), 120);
}

/** 托盘菜单的计时控制：发给渲染层执行，主进程不自己算状态 */
function sendTrayCommand(command) {
  if (!win || win.isDestroyed()) return { ok: false, error: 'window gone' };
  try {
    win.webContents.send('ff:tray-command', command);
    log('tray command', command);
    return { ok: true };
  } catch (e) {
    log('tray command fail', e.message);
    return { ok: false, error: e.message };
  }
}

// ---------- 全局快捷键 ----------
// Ctrl+Alt+Space 开始/暂停，Ctrl+Alt+S 跳过休息，Ctrl+Alt+N 开关便签小窗。
// 注册失败只记日志，不影响启动。
const HOTKEYS = [
  { kind: 'toggle', accel: 'Control+Alt+Space', label: '开始 / 暂停' },
  { kind: 'skip', accel: 'Control+Alt+S', label: '跳过休息' },
  { kind: 'notes', accel: 'Control+Alt+N', label: '便签小窗' },
];

function registerHotkeys(enabled) {
  try { globalShortcut.unregisterAll(); } catch (e) { /* 忽略 */ }
  if (!enabled) { log('hotkeys disabled'); return { ok: true, enabled: false }; }
  const results = [];
  for (const h of HOTKEYS) {
    try {
      const ok = globalShortcut.register(h.accel, () => {
        log('hotkey fired', h.kind);
        if (h.kind === 'notes') {
          try { toggleNotesWindow(); } catch (e) { log('hotkey notes fail', e.message); }
          return;
        }
        if (!win || win.isDestroyed()) return;
        try { win.webContents.send('ff:hotkey', h.kind); } catch (e) { log('hotkey send fail', h.kind, e.message); }
      });
      results.push({ kind: h.kind, accel: h.accel, ok });
      log('hotkey register', h.kind, h.accel, ok ? 'ok' : 'failed');
    } catch (e) {
      results.push({ kind: h.kind, accel: h.accel, ok: false });
      log('hotkey register fail', h.kind, e.message);
    }
  }
  return { ok: results.every(r => r.ok), enabled: true, results };
}

/**
 * 专注期间阻止系统休眠 / 息屏。只在渲染层明确要求时开启，暂停/休息/退出立即释放。
 * prevent-app-suspension 只阻止系统挂起，不阻止用户手动合盖，符合预期。
 */
function setKeepAwake(on, mode = 'app') {
  try {
    const type = mode === 'display' ? 'prevent-display-sleep' : 'prevent-app-suspension';
    if (on) {
      if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
        if (powerBlockerType === type) return { ok: true, active: true, type };
        try { powerSaveBlocker.stop(powerBlockerId); } catch (e) { /* 忽略 */ }
      }
      powerBlockerId = powerSaveBlocker.start(type);
      powerBlockerType = type;
      log('power blocker on', powerBlockerId, type);
      return { ok: true, active: powerSaveBlocker.isStarted(powerBlockerId), type };
    }
    if (powerBlockerId !== null) {
      if (powerSaveBlocker.isStarted(powerBlockerId)) powerSaveBlocker.stop(powerBlockerId);
      log('power blocker off', powerBlockerId, powerBlockerType || '');
      powerBlockerId = null;
      powerBlockerType = '';
    }
    return { ok: true, active: false, type: '' };
  } catch (e) {
    log('power blocker fail', e.message);
    return { ok: false, active: false, error: e.message };
  }
}

// ---------- IPC ----------
function setupIpc() {
  ipcMain.handle('store:load', (e, opts) => {
    try {
      assertDataPath(STORE_FILE, '读取存档');
      ensureDirs();
      if (!fs.existsSync(STORE_FILE)) return { ok: true, data: null, path: DATA_DIR };
      const text = fs.readFileSync(STORE_FILE, 'utf8');
      let preUpgradeBackup = '';
      let corruptBackup = '';
      let corruptBackupFailed = false;
      // 旧版本数据在渲染层归一化之前先留一份原始快照，升 schema 出问题能退回
      try {
        const parsed = JSON.parse(text);
        const expect = Number(opts && opts.expectedVersion) || 0;
        if (parsed && expect > 0 && Number(parsed.version || 0) < expect) {
          preUpgradeBackup = backupSnapshot(text, 'store-preupgrade', true);
          log('pre-upgrade backup', preUpgradeBackup, 'from version', parsed.version, 'to', expect);
        }
      } catch (err) {
        // 损坏文件也要先留原始快照：否则渲染层切空白数据后，下一次自动保存会把唯一的证据覆盖掉
        try {
          if (text.trim()) {
            corruptBackup = backupSnapshot(text, 'store-corrupt', true);
            log('corrupt store backup', corruptBackup, err.message);
          }
        } catch (err2) {
          corruptBackupFailed = true;
          log('corrupt store backup fail', err2.message);
        }
      }
      return { ok: true, data: text, path: DATA_DIR, backup: preUpgradeBackup, corruptBackup, corruptBackupFailed };
    } catch (e) {
      log('store:load fail', e.message);
      return { ok: false, error: e.message, data: null, path: DATA_DIR };
    }
  });

  ipcMain.handle('store:save', (e, text, reason) => {
    const invalid = validateStorePayload(text);
    if (invalid) return { ok: false, error: invalid };
    const forced = reason === 'import' || reason === 'restore' || reason === 'reset';
    try {
      assertDataPath(STORE_FILE, '写入存档');
      ensureDirs();
      const pre = snapshotBeforeStoreWrite(text, forced);
      if (!pre.ok && pre.required) {
        log('pre-write snapshot fail', pre.error);
        return { ok: false, error: '写入前快照失败，已取消保存：' + pre.error };
      }
      if (!pre.ok) log('pre-write snapshot skipped', pre.error);
      atomicWrite(STORE_FILE, text);
      backupStore(text);
      return { ok: true, at: Date.now() };
    } catch (e) {
      log('store:save fail', e.message);
      return { ok: false, error: e.message };
    }
  });

  ipcMain.handle('notify', (e, payload) => {
    try {
      if (!Notification.isSupported()) {
        log('notify unsupported', payload && payload.title);
        return { ok: false };
      }
      const title = (payload && payload.title) || 'TomaPlan';
      const body = (payload && payload.body) || '';
      const silent = !!(payload && payload.silent);
      const iconPath = path.join(APP_DIR, 'assets', 'icon-256.png');
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
      // 自定义 toast XML 的唯一目的：显式写入 tomaplan:// 协议和启动参数。
      // 这样即使用户在应用退出后点通知，系统也会拉起 TomaPlan.exe，而不是 Electron。
      const toastXml = `<toast activationType="protocol" launch="tomaplan://show">`
        + '<visual><binding template="ToastGeneric">'
        + `<text>${esc(title)}</text>`
        + (body ? `<text>${esc(body)}</text>` : '')
        + `<image placement="appLogoOverride" hint-crop="circle" src="${esc(pathToFileURL(iconPath).href)}"/>`
        + '</binding></visual>'
        + (silent ? '<audio silent="true"/>' : '')
        + '</toast>';
      const n = new Notification(process.platform === 'win32'
        ? { toastXml, silent }
        : { title, body, silent, icon: iconPath });
      n.on('click', () => { showWindow(); if (win && !win.isDestroyed()) win.focus(); });
      n.on('action', () => { showWindow(); if (win && !win.isDestroyed()) win.focus(); });
      n.on('failed', (err) => log('notify render fail', err && err.message));
      n.show();
      log('notify shown', title, body);
      return { ok: true };
    } catch (err) {
      log('notify fail', err.message);
      return { ok: false };
    }
  });

  ipcMain.handle('tray:text', (e, text) => {
    try { if (tray) tray.setToolTip(String(text || 'TomaPlan')); } catch (err) { /* 忽略 */ }
    return { ok: true };
  });

  ipcMain.handle('win:float', (e, on) => {
    try { if (win) win.setAlwaysOnTop(!!on); } catch (err) { /* 忽略 */ }
    return { ok: true };
  });

  // 渲染层主题切换时把窗口底色一起换掉，并记盘，下次启动第一帧就是对的颜色
  ipcMain.handle('win:theme', (e, theme) => {
    const bg = windowBgOf(theme);
    try { if (win && !win.isDestroyed()) win.setBackgroundColor(bg); } catch (err) { /* 忽略 */ }
    writeWindowUi({ theme: theme === 'dark' ? 'dark' : 'light' });
    return { ok: true, bg };
  });

  ipcMain.handle('app:login', (e, on) => {
    try {
      // 打包后指向 exe 本体；开发态指向 electron.exe + 工程目录，避免注册成空壳
      const args = app.isPackaged ? ['--hidden'] : [APP_DIR, '--hidden'];
      app.setLoginItemSettings({ openAtLogin: !!on, path: process.execPath, args });
      return { ok: true, value: app.getLoginItemSettings().openAtLogin, packaged: app.isPackaged };
    } catch (err) { log('app:login fail', err.message); return { ok: false }; }
  });

  // 渲染层把要导出的文本放进 payload，这里只负责选路径与落盘
  ipcMain.handle('data:export-write', async (e, payload) => {
    if (!win) return { ok: false };
    const r = await dialog.showSaveDialog(win, {
      title: '导出备份',
      defaultPath: path.join(app.getPath('documents'), 'TomaPlan备份-' + localDayKey() + '.json'),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    try {
      fs.writeFileSync(r.filePath, String(payload || ''), 'utf8');
      return { ok: true, filePath: r.filePath };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('data:import-read', async (e, arg) => {
    if (!win) return { ok: false };
    // 自动化验收：仅开发态 / QA 包的 FF_EVAL 下允许直接指定备份文件
    const qaPath = QA_ENABLED && process.env.FF_EVAL && arg && typeof arg.path === 'string' ? arg.path : '';
    // 自动化验收：仅开发态 / QA 包的 FF_IMPORT_PATH 可跳过系统选择框
    const fixedPath = QA_ENABLED ? (process.env.FF_IMPORT_PATH || '') : '';
    if (qaPath || fixedPath) {
      try {
        const file = qaPath || fixedPath;
        const text = fs.readFileSync(file, 'utf8');
        return { ok: true, text, filePath: file };
      } catch (err) { return { ok: false, error: err.message }; }
    }
    const r = await dialog.showOpenDialog(win, {
      title: '从备份恢复',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    try {
      const text = fs.readFileSync(r.filePaths[0], 'utf8');
      return { ok: true, text, filePath: r.filePaths[0] };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('data:reveal', () => {
    try {
      assertDataPath(DATA_DIR, '打开数据目录');
      shell.openPath(DATA_DIR);
      return { ok: true, path: DATA_DIR };
    } catch (err) { return { ok: false, path: DATA_DIR, error: err.message }; }
  });

  // 手动备份：优先用渲染层传进来的最新快照，避免 500ms 防抖窗口里读到上一版
  ipcMain.handle('data:backup-now', (e, snapshot) => {
    try {
      assertDataPath(BACKUP_DIR, '创建手动备份');
      ensureDirs();
      let text;
      if (typeof snapshot === 'string' && snapshot.trim()) {
        const invalid = validateStorePayload(snapshot);
        if (invalid) return { ok: false, error: invalid };
        text = snapshot;
      } else {
        if (!fs.existsSync(STORE_FILE)) return { ok: false, error: '还没有数据文件，先用一会儿再备份' };
        text = fs.readFileSync(STORE_FILE, 'utf8');
      }
      const file = backupSnapshot(text, 'store-manual', true);
      log('manual backup', file, text.length);
      return { ok: true, filePath: file, bytes: text.length };
    } catch (e) {
      log('manual backup fail', e.message);
      return { ok: false, error: e.message };
    }
  });

  // 备份状态：最近一次备份时间 + 份数，设置页用来显示"上次备份"
  ipcMain.handle('data:status', () => {
    try {
      ensureDirs();
      pruneBackups();
      const files = fs.readdirSync(BACKUP_DIR).filter(n => /^store-.*\.json$/.test(n));
      let lastAt = 0;
      let lastFile = '';
      for (const n of files) {
        const st = fs.statSync(path.join(BACKUP_DIR, n));
        if (st.mtimeMs > lastAt) { lastAt = st.mtimeMs; lastFile = n; }
      }
      return { ok: true, count: files.length, lastAt, lastFile, dir: BACKUP_DIR, retentionDays: BACKUP_RETENTION_DAYS };
    } catch (e) {
      return { ok: false, count: 0, lastAt: 0, dir: BACKUP_DIR };
    }
  });

  // 备份列表：给设置页挑一份恢复，按时间倒序，最多 30 条
  ipcMain.handle('data:backup-list', () => {
    try {
      assertDataPath(BACKUP_DIR, '读取备份列表');
      ensureDirs();
      pruneBackups();
      const files = fs.readdirSync(BACKUP_DIR)
        .filter(n => /^store-[A-Za-z0-9._-]+\.json$/.test(n))
        .map(n => {
          const file = path.join(BACKUP_DIR, n);
          const st = fs.statSync(file);
          const kind = n.startsWith('store-manual') ? 'manual'
            : n.startsWith('store-preupgrade') ? 'preupgrade'
              : n.startsWith('store-preoverwrite') ? 'preoverwrite'
                : /^store-\d{4}-\d{2}-\d{2}\.json$/.test(n) ? 'daily' : 'other';
          return { name: n, bytes: st.size, at: st.mtimeMs, kind };
        })
        .filter(x => x.bytes > 0)
        .sort((a, b) => b.at - a.at);
      return { ok: true, files: files.slice(0, 30), dir: BACKUP_DIR, retentionDays: BACKUP_RETENTION_DAYS };
    } catch (e) {
      log('backup list fail', e.message);
      return { ok: false, error: e.message, files: [] };
    }
  });

  // 读取某一份备份：只允许备份目录里的 json 文件，避免路径穿越
  ipcMain.handle('data:backup-read', (e, name) => {
    try {
      assertDataPath(BACKUP_DIR, '读取备份');
      ensureDirs();
    } catch (e) {
      return { ok: false, error: e.message };
    }
    if (typeof name !== 'string' || !/^store-[A-Za-z0-9._-]+\.json$/.test(name)) {
      return { ok: false, error: '备份文件名不合法' };
    }
    const dir = path.resolve(BACKUP_DIR);
    const file = path.resolve(dir, name);
    if (path.dirname(file) !== dir) return { ok: false, error: '备份文件名不合法' };
    try {
      if (!fs.existsSync(file)) return { ok: false, error: '这份备份已经不在了' };
      const st = fs.statSync(file);
      if (st.size > 20 * 1024 * 1024) return { ok: false, error: '备份文件过大，已拒绝读取' };
      return { ok: true, name, text: fs.readFileSync(file, 'utf8'), bytes: st.size, at: st.mtimeMs };
    } catch (e) {
      log('backup read fail', e.message);
      return { ok: false, error: e.message };
    }
  });

  // 自测专用：确认主进程闸门在当前模式下确实拒绝真实存档、放行沙箱。
  // 发布版不开放，避免渲染层拿它探测任意路径。
  ipcMain.handle('data:guard-check', () => {
    if (!QA_MODE) return { ok: false, error: 'only qa' };
    const realProbe = path.join(REAL_USER_DATA, 'data', 'store.json');
    let realBlocked = false;
    let sandboxAllowed = false;
    try { assertDataPath(realProbe, '自测'); } catch (e) { realBlocked = true; }
    try { assertDataPath(STORE_FILE, '自测'); sandboxAllowed = true; } catch (e) { /* 沙箱不可写 */ }
    return { ok: realBlocked && sandboxAllowed, realBlocked, sandboxAllowed, dataMode: DATA_MODE };
  });

  // 花园截图：渲染层先把花园滚进可视区，这里只抓当前可见页面，裁剪交给渲染层
  ipcMain.handle('report:capture-page', async () => {
    if (!win || win.isDestroyed()) return { ok: false, error: '窗口不可用' };
    if (win.isMinimized() || !win.isVisible()) return { ok: false, error: '请先把窗口恢复显示再截图' };
    try {
      const image = await win.webContents.capturePage();
      if (!image || image.isEmpty()) return { ok: false, error: '截图失败，请稍后再试' };
      const size = image.getSize();
      return { ok: true, dataUrl: image.toDataURL(), width: size.width, height: size.height };
    } catch (err) {
      log('capture page fail', err.message);
      return { ok: false, error: err.message };
    }
  });

  // 分享图：渲染层给 dataURL，这里只负责选路径与落盘
  ipcMain.handle('report:save-png', async (e, payload) => {
    if (!win) return { ok: false, error: 'no window' };
    const dataUrl = payload && payload.dataUrl;
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) {
      return { ok: false, error: '图片数据无效' };
    }
    const safeName = String((payload && payload.name) || 'TomaPlan周报.png').replace(/[\\/:*?"<>|]/g, '_');
    const defaultPath = path.join(DATA_DIR, 'reports', safeName);
    try {
      assertDataPath(path.join(DATA_DIR, 'reports'), '保存分享图');
      fs.mkdirSync(path.join(DATA_DIR, 'reports'), { recursive: true });
    } catch (err) {
      return { ok: false, error: err.message };
    }
    // 自测钩子：仅开发态 / QA 包的 FF_PNG_OUT 可跳过系统保存对话框
    if (QA_ENABLED && process.env.FF_PNG_OUT) {
      try {
        const buf = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
        fs.writeFileSync(process.env.FF_PNG_OUT, buf);
        log('share png saved (qa)', process.env.FF_PNG_OUT, buf.length);
        return { ok: true, filePath: process.env.FF_PNG_OUT, bytes: buf.length };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }
    const r = await dialog.showSaveDialog(win, {
      title: '保存分享图',
      defaultPath,
      filters: [{ name: 'PNG 图片', extensions: ['png'] }],
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    try {
      const buf = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
      fs.writeFileSync(r.filePath, buf);
      log('share png saved', r.filePath, buf.length);
      return { ok: true, filePath: r.filePath, bytes: buf.length };
    } catch (err) {
      log('share png fail', err.message);
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('file:reveal', (e, filePath) => {
    try {
      if (typeof filePath === 'string' && filePath) shell.showItemInFolder(filePath);
      return { ok: true };
    } catch (err) { return { ok: false }; }
  });

  ipcMain.handle('notes:ui-get', () => {
    const ui = readNotesUi();
    return { ok: true, fontScale: fitNotesBounds(ui).fontScale };
  });

  ipcMain.handle('notes:ui-set', (e, patch) => {
    const saved = writeNotesUi(patch);
    return { ok: true, fontScale: saved.fontScale, ...saved };
  });

  ipcMain.handle('notes:set-mini', (e, on) => {
    try {
      if (on) createNotesWindow();
      else closeNotesWindow();
      return { ok: true, open: !!(notesWin && !notesWin.isDestroyed()) };
    } catch (err) { log('notes mini toggle fail', err.message); return { ok: false, error: err.message }; }
  });

  ipcMain.handle('notes:pick-image', async (e) => {
    try {
      // 从便签小窗调用时以调用者为父窗口，避免系统文件框跑到主窗口后面。
      const parent = BrowserWindow.fromWebContents(e.sender) || (win && !win.isDestroyed() ? win : null);
      const options = {
        title: '选择要插入便签的图片',
        properties: ['openFile'],
        filters: [
          { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] },
        ],
      };
      // 自动化验收：仅开发态 / QA 包的 FF_EVAL 下允许指定源图，跳过人工文件框
      const qaPick = QA_ENABLED && process.env.FF_EVAL ? String(process.env.FF_PICK_IMAGE || '') : '';
      let src = qaPick;
      if (!src) {
        const picked = parent
          ? await dialog.showOpenDialog(parent, options)
          : await dialog.showOpenDialog(options);
        if (picked.canceled || !picked.filePaths || !picked.filePaths.length) {
          return { ok: false, canceled: true };
        }
        src = picked.filePaths[0];
      }
      const ext = path.extname(src).toLowerCase();
      if (!['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'].includes(ext)) {
        return { ok: false, error: '这个文件不是支持的图片格式' };
      }
      const stat = fs.statSync(src);
      if (!stat.isFile()) return { ok: false, error: '请选择一个图片文件' };
      if (stat.size > 30 * 1024 * 1024) return { ok: false, error: '图片超过 30MB，请先压缩' };

      ensureDirs();
      const id = 'note-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      // GIF 保留原文件以保住动画；其它格式统一缩到长边 1800，避免大图把便签列表拖慢。
      if (ext === '.gif' && stat.size <= 12 * 1024 * 1024) {
        const name = id + '.gif';
        fs.copyFileSync(src, path.join(NOTE_IMAGE_DIR, name));
        return { ok: true, url: 'app://note-image/' + name, bytes: stat.size };
      }

      const image = nativeImage.createFromPath(src);
      if (image.isEmpty()) return { ok: false, error: '图片读取失败，请换一张试试' };
      let size = image.getSize();
      const maxEdge = 1800;
      let output = image;
      if (size.width > maxEdge || size.height > maxEdge) {
        output = size.width >= size.height
          ? image.resize({ width: maxEdge, quality: 'good' })
          : image.resize({ height: maxEdge, quality: 'good' });
        size = output.getSize();
      }
      const outputExt = ext === '.png' || ext === '.webp' ? '.png' : '.jpg';
      const bytes = outputExt === '.png' ? output.toPNG() : output.toJPEG(84);
      if (!bytes || !bytes.length) return { ok: false, error: '图片转换失败，请换一张试试' };
      if (bytes.length > 8 * 1024 * 1024) return { ok: false, error: '图片压缩后仍然过大，请换一张' };
      const name = id + outputExt;
      fs.writeFileSync(path.join(NOTE_IMAGE_DIR, name), bytes);
      return { ok: true, url: 'app://note-image/' + name, width: size.width, height: size.height, bytes: bytes.length };
    } catch (err) {
      log('notes pick image fail', err && err.message);
      return { ok: false, error: err && err.message ? err.message : '选择图片失败' };
    }
  });

  ipcMain.handle('notes:mini-status', () => ({
    ok: true,
    open: !!(notesWin && !notesWin.isDestroyed()),
  }));

  ipcMain.handle('notes:mini-list', () => ({ ok: true, notes: readNotesFromDisk() }));

  ipcMain.on('notes:mini-ack', (e, payload) => {
    const requestId = payload && payload.requestId;
    const pending = miniNotePending.get(requestId);
    if (!pending) return;
    miniNotePending.delete(requestId);
    const result = payload && payload.result && typeof payload.result === 'object' ? payload.result : { ok: false, error: '主窗口未返回结果' };
    pending.resolve(result);
  });

  ipcMain.handle('notes:mini-command', async (e, cmd) => {
    try {
      const op = cmd && cmd.op;
      if (!['add', 'pin', 'del'].includes(op)) return { ok: false, error: 'bad op' };
      if (!win || win.isDestroyed()) return { ok: false, error: '主窗口未打开' };
      // 小窗不直接写盘：把命令发给唯一写入方（主窗口），并等它回执后才告诉小窗成功
      const requestId = 'mini-' + Date.now() + '-' + (++miniNoteSeq);
      return await new Promise((resolve) => {
        const timeout = setTimeout(() => {
          miniNotePending.delete(requestId);
          resolve({ ok: false, error: '主窗口未响应，便签仍保留在输入框' });
        }, 1500);
        miniNotePending.set(requestId, {
          resolve: (r) => { clearTimeout(timeout); resolve(r); },
        });
        try {
          win.webContents.send('ff:mini-notes', {
            requestId,
            op,
            id: String((cmd && cmd.id) || ''),
            text: String((cmd && cmd.text) || '').slice(0, 2000),
          });
        } catch (err) {
          clearTimeout(timeout);
          miniNotePending.delete(requestId);
          resolve({ ok: false, error: err && err.message ? err.message : String(err) });
        }
      });
    } catch (err) { log('notes mini command fail', err.message); return { ok: false, error: err.message }; }
  });

  ipcMain.handle('hotkey:set', (e, on) => registerHotkeys(!!on));
  ipcMain.handle('power:keep-awake', (e, on, mode) => setKeepAwake(!!on, mode));
  // 渲染层把计时状态同步过来，退出时用来判断要不要二次确认
  ipcMain.handle('timer:status', (e, s) => {
    rendererReady = true;
    if (s && typeof s === 'object') {
      timerStatus = {
        status: String(s.status || 'idle'),
        kind: String(s.kind || 'focus'),
      };
      syncBackgroundThrottling();
    }
    return { ok: true };
  });
  // 等待闹钟响铃期间同样关闭后台节流，避免最小化后响铃间隔被拉长。
  ipcMain.handle('wait:alarm', (e, on) => {
    waitAlarmActive = !!on;
    syncBackgroundThrottling();
    return { ok: true };
  });

  // 只允许 http(s)，避免被渲染层拿来打开任意协议
  ipcMain.handle('app:open-external', (e, url) => {
    try {
      const u = String(url || '');
      if (!/^https?:\/\//i.test(u)) return { ok: false, error: 'only http(s)' };
      shell.openExternal(u);
      return { ok: true };
    } catch (err) { return { ok: false, error: err.message }; }
  });

  ipcMain.handle('weather:fetch', (e, force) => fetchWeather(!!force));

  ipcMain.handle('app:info', async () => ({
    version: app.getVersion(),
    name: app.getName(),
    aumid: APP_AUMID,
    toastActivatorClsid: APP_TOAST_CLSID,
    platform: process.platform,
    electron: process.versions.electron,
    dataDir: DATA_DIR,
    dataMode: DATA_MODE,
    dataError: DATA_PATH_ERROR,
    realDataDir: REAL_USER_DATA,
    storePath: STORE_FILE,
    qa: QA,
    qaEnabled: QA_ENABLED,
    qaMode: QA_MODE,
    buildChannel: BUILD_CHANNEL,
    packaged: app.isPackaged,
    // 首帧不要等 GPU 探测（真机上 GPU 进程可能要几秒才就绪），先给一版临时快照，
    // 探测落定后由 ff:gpu-state 推送纠正渲染标记。
    gpu: GPU_SNAPSHOT || await probeGpu(false),
  }));

  // 设置页「显卡与渲染」面板：强制探一次，拿到当前进程的真实状态
  ipcMain.handle('app:gpu-info', () => probeGpu(true));
  ipcMain.handle('app:gpu-restart', () => {
    // 用户改了 GPU 档位后需要重启才生效：把待写数据冲一次，再原地重启
    try {
      if (win && !win.isDestroyed() && win.webContents) {
        win.webContents.executeJavaScript(
          '(typeof window.__tomaFlush === "function") ? (window.__tomaFlush() || true) : true',
          true,
        ).catch(() => false);
      }
    } catch (e) { log('gpu restart flush fail', e && e.message); }
    setTimeout(() => {
      quitting = true;
      app.relaunch();
      app.exit(0);
    }, 500);
    return { ok: true };
  });

  ipcMain.on('app:packaged', (e) => { e.returnValue = app.isPackaged; });

  ipcMain.on('qa:goto', (e, id) => {
    if (!QA_ENABLED) return;
    if (win && !win.isDestroyed()) win.webContents.send('qa:goto', id);
  });
}

// ---------- 启动 ----------
// 发布包不读取 FF_EVAL，避免环境变量触发任意脚本执行
const EVAL_FILE = QA_ENABLED ? (process.env.FF_EVAL || '') : '';

// 单实例：双击两次不会开出两个番茄钟（第二个直接退出并唤起已有窗口）
// 自测/截图运行（FF_EVAL / FF_CAPTURE）不抢锁，否则会和开发中的实例互相顶掉
const QA_MODE = QA_ENABLED && !!(process.env.FF_EVAL || process.env.FF_CAPTURE);
const gotLock = QA_MODE ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
app.whenReady().then(async () => {
  // 身份已在文件顶部设置：必须在创建任何通知/快捷方式前生效。
  if (DATA_MODE === 'unsafe') {
    log('data path unsafe', DATA_PATH_ERROR);
    if (QA_MODE) { app.exit(1); return; }
    dialog.showErrorBox(
      '数据目录未安全初始化',
      DATA_PATH_ERROR + '\n\n为避免写错存档，本次启动不会保存任何数据。请检查目录权限后重启。'
    );
  }

  // 白噪音 / Lofi / B 站直播三个站点带 X-Frame-Options 或 CSP frame-ancestors，浏览器里直接嵌会白屏。
  // 只对这三个域名移除这两个响应头，其他站点保持原策略。
  const applyFrameHeaders = (ses) => {
    ses.webRequest.onHeadersReceived((details, callback) => {
      const headers = Object.assign({}, details.responseHeaders);
      if (FRAME_HOSTS.some(re => re.test(details.url || '')) && headers) {
        let stripped = 0;
        for (const key of Object.keys(headers)) {
          const lower = key.toLowerCase();
          if (lower === 'content-security-policy' || lower === 'x-frame-options') { delete headers[key]; stripped++; }
        }
        log('frame-allow', details.url, 'stripped=' + stripped);
      }
      callback({ responseHeaders: headers });
    });
  };
  // 主界面保留一份，兼容可能在默认会话里打开的页面；webview 的独立会话也要放行
  applyFrameHeaders(session.defaultSession);
  applyFrameHeaders(session.fromPartition(NOISE_PARTITION));
  await restoreNoiseCookies();
  flushNoiseCookies();

  registerAppProtocol();
  ensureDirs();
  pruneBackups();
  // 软件启动计数：自动档回退、性能优先档连崩保护共用；
  // 连续 3 次软件启动后清标记与 crashCount，本次重新试硬件。
  const gpuSoftBootPending = (GPU_MODE === 'auto' && GPU_STATE_ON_BOOT.softwareFallback === true)
    || (GPU_MODE === 'on' && GPU_CRASH_LOOP);
  if (gpuSoftBootPending) {
    if (GPU_SOFTWARE_RETRY) {
      writeGpuState({ softwareFallback: false, fallbackReason: null, softwareBoots: 0, crashCount: 0, lastCrash: null });
      log('gpu software retry: 3 software boots done, try hardware again');
    } else {
      writeGpuState({ softwareBoots: GPU_AUTO_BOOTS + 1 });
    }
  }
  setupIpc();
  // QA 运行（FF_EVAL / FF_CAPTURE）不写系统快捷方式与协议：否则测试包会把自己的 exe 路径写进用户桌面 / 开始菜单
  if (!QA_MODE) ensureAppShortcuts();
  gpuSettledPromise = probeGpuSettled();
  createWindow();
  createTray();
  registerHotkeys(true);

  // 多屏拔插 / 改分辨率 / 改缩放：窗口若被留在屏幕外就夹回最近工作区，
  // 同时重新确认任务栏归属。系统托盘图标本身仍由 Windows 固定在主屏。
  screen.on('display-metrics-changed', (e, display, changedMetrics) => {
    log('display metrics changed', display && display.id, (changedMetrics || []).join(','));
    ensureWindowOnScreen('metrics');
    scheduleWindowDisplaySync('metrics');
  });
  screen.on('display-removed', (e, display) => {
    log('display removed', display && display.id);
    ensureWindowOnScreen('removed');
    scheduleWindowDisplaySync('removed');
  });
  screen.on('display-added', (e, display) => {
    log('display added', display && display.id);
    ensureWindowOnScreen('added');
    scheduleWindowDisplaySync('added');
  });

  // Windows 睡眠 / 合盖唤醒后，Chromium 的 GPU 上下文可能失效，表现为窗口回来了但内容白屏。
  // 不在这里直接 reload：先 invalidate 重绘；只有渲染进程确实崩溃时才由上面的兜底重载。
  powerMonitor.on('resume', () => {
    log('power resume');
    if (!win || win.isDestroyed()) return;
    setTimeout(() => nudgeMainWindowPaint('power-resume'), 200);
  });
  powerMonitor.on('unlock-screen', () => {
    log('screen unlock');
    if (!win || win.isDestroyed()) return;
    setTimeout(() => nudgeMainWindowPaint('screen-unlock'), 200);
  });

  // did-finish-load 可能在监听器挂上之前就已触发（页面本地加载很快），
  // 所以统一走 onLoaded：已在加载就等事件，已经加载完就直接执行。
  const onLoaded = (fn) => {
    const wc = win.webContents;
    if (wc.isLoading()) wc.once('did-finish-load', fn);
    else setTimeout(fn, 0);
  };

  // 自动化逻辑测试：在渲染层执行一个脚本文件，把返回值写进日志后退出
  if (EVAL_FILE) {
    onLoaded(async () => {
      await new Promise(r => setTimeout(r, 2200));
      try {
        const code = fs.readFileSync(EVAL_FILE, 'utf8');
        const result = await win.webContents.executeJavaScript(code, true);
        log('EVAL_RESULT ' + JSON.stringify(result));
      } catch (e) {
        log('EVAL_ERROR ' + (e && e.message ? e.message : String(e)));
      }
      setTimeout(() => { quitting = true; app.quit(); }, 600);
    });
  }

  // 自动化验收：截图指定页面后退出（仅调试用）
  if (CAPTURE_FILE) {
    const targets = (process.env.FF_SHOTS || 'pomodoro').split(',');
    onLoaded(async () => {
      const wc = win.webContents;
      const js = (code) => wc.executeJavaScript(code, true);
      // 等渲染层真正装配完成，否则 qa:goto 没人接、截图只能拿到默认页
      let ready = false;
      for (let i = 0; i < 40 && !ready; i++) {
        await new Promise(r => setTimeout(r, 150));
        try { ready = await js('!!(window.__ff && window.__ff.registry)'); } catch (e) { ready = false; }
      }
      log('qa ready=' + ready);
      await new Promise(r => setTimeout(r, 600));
      for (const t of targets) {
        try {
          if (win && !win.isDestroyed()) {
            let active = null;
            for (let round = 0; round < 2 && active !== t; round++) {
              wc.send('qa:goto', t);
              for (let i = 0; i < 15 && active !== t; i++) {
                await new Promise(r => setTimeout(r, 120));
                try { active = await js('window.__ff && window.__ff.registry ? window.__ff.registry.activeId : null'); } catch (e) { active = null; }
              }
            }
            // 让离屏渲染把这一帧画完再取图
            try { await js('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 200))))'); } catch (e) { /* 忽略 */ }
            // 页面切换后再多等一会儿（内嵌网页型页面需要时间把内容拉下来）
            const shotDelay = Number(process.env.FF_SHOT_DELAY || 0);
            if (shotDelay > 0) await new Promise(r => setTimeout(r, shotDelay));
            // 截图前可先滚动页面（长页面分段验收用）
            const scroll = Number(process.env.FF_SHOT_SCROLL || 0);
            if (scroll > 0) {
              try {
                await js('document.getElementById("page-host").scrollTop = ' + scroll);
                await js('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 160))))');
              } catch (e) { /* 忽略 */ }
            }
            // 截图前可先执行一段交互脚本（点开某天、切档位等，验收用）
            const shotJs = process.env.FF_SHOT_JS || '';
            if (shotJs) {
              try {
                await js(shotJs);
                await js('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 220))))');
                const delay2 = Number(process.env.FF_SHOT_DELAY2 || 0);
                if (delay2 > 0) await new Promise(r => setTimeout(r, delay2));
              } catch (e) { log('shot js error', e && e.message); }
            }
            const img = await wc.capturePage();
            const out = targets.length > 1 ? CAPTURE_FILE.replace(/\.png$/i, '-' + t + '.png') : CAPTURE_FILE;
            fs.writeFileSync(out, img.toPNG());
            log('captured', t, 'active=' + active, 'bytes=' + img.toPNG().length, out);
          }
        } catch (e) { log('capture error', t, e && e.message); }
      }
      // 验收便签小窗时单独截它（capturePage 只抓主窗口）
      if (process.env.FF_CAPTURE_MINI) {
        try {
          await js('window.ff.setNotesMini(true)');
          await new Promise(r => setTimeout(r, 1300));
          if (notesWin && !notesWin.isDestroyed()) {
            const miniImg = await notesWin.webContents.capturePage();
            const miniOut = CAPTURE_FILE.replace(/\.png$/i, '-notes.png');
            fs.writeFileSync(miniOut, miniImg.toPNG());
            log('captured notes-mini', 'bytes=' + miniImg.toPNG().length, miniOut);
          } else {
            log('captured notes-mini skipped: no window');
          }
        } catch (e) { log('capture notes-mini error', e && e.message); }
      }
      setTimeout(() => { quitting = true; app.quit(); }, 400);
    });
  }

  // 真实渲染路径探测：自动模式下如果合成没起来，记一次回落，下次启动直接软件路径。
  try {
    const gpu = await (gpuSettledPromise || probeGpuSettled());
    log('gpu', gpu.applied, gpu.compositing, gpu.renderer || gpu.vendor || 'unknown');
    if (GPU_MODE === 'auto' && gpu.applied === 'fallback') {
      markGpuFallback(gpu.fallbackReason || ('compositing-unavailable:' + gpu.compositing));
    }
    if (gpu.applied === 'accelerated') {
      // 硬件路径连续 5 分钟没出事，就把上一次的崩溃 / 回落标记清掉，避免永久降级
      accelerateOkTimer = setTimeout(() => {
        accelerateOkTimer = null;
        const st = readGpuState();
        if (Number(st.crashCount) > 0 || st.softwareFallback) {
          writeGpuState({ softwareFallback: false, fallbackReason: null, softwareBoots: 0, crashCount: 0 });
          log('gpu stable 5min, cleared fallback flag');
        }
      }, 5 * 60 * 1000);
      if (accelerateOkTimer.unref) accelerateOkTimer.unref();
    }
  } catch (e) { log('gpu probe fail', e && e.message); }
});

// GPU 进程崩溃：自动模式下记一次降级，下次启动改走软件合成，不再每次开机先崩一遍。
// 不在这里自动重启应用（可能正在专注），只把状态推给设置页，由用户决定何时重启。
app.on('child-process-gone', (e, details) => {
  if (!details || details.type !== 'GPU') return;
  // 正常退出也会报 clean-exit：既不算崩溃，也不能写 crashCount，
  // 否则「性能优先」连开三次就被误判成崩溃循环。
  if (details.reason === 'clean-exit') return;
  const st = readGpuState();
  const crashCount = Math.min(999, (Number(st.crashCount) || 0) + 1);
  log('gpu-process-gone', details.reason, details.exitCode, 'count=' + crashCount);
  writeGpuState({
    crashCount,
    lastCrash: { reason: details.reason, exitCode: details.exitCode, at: Date.now() },
  });
  // 探针快照里带着旧的 crashCount，崩溃后先作废；设置页下次读取会拿到新计数
  GPU_SNAPSHOT = null;
  GPU_SOFTWARE_REASON = 'gpu-crash:' + details.reason;
  // 自动档持久化回退；性能优先档只在本次用软件渲染，档位不动，
  // 但同样把状态推给页面，避免用户只看到白窗却不知道发生了什么。
  if (GPU_MODE === 'auto') markGpuFallback(GPU_SOFTWARE_REASON);
  try {
    if (win && !win.isDestroyed()) {
      win.webContents.send('ff:gpu-state', {
        fallback: true,
        applied: 'software',
        reason: GPU_SOFTWARE_REASON,
        temp: GPU_MODE !== 'auto',
      });
    }
  } catch (err) { log('gpu state push fail', err && err.message); }
});

app.on('second-instance', () => showWindow());
// Windows 通过 ToastActivatorCLSID 唤醒进程时，Electron 触发该事件；
// 不注册它的话，点击通知只会启动一个没有窗口的进程。
app.on('toast-activated', () => {
  showWindow();
  if (win && !win.isDestroyed()) win.focus();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// 专注中退出：让渲染层画应用内确认框。resolve true=仍要退出，false=继续专注，
// null=渲染层还没就绪，退回到系统原生框，避免启动早期退出卡住。
function askFocusQuitInApp() {
  const wc = win && !win.isDestroyed() ? win.webContents : null;
  if (!wc || wc.isDestroyed() || !rendererReady) return Promise.resolve(null);
  return new Promise((resolve) => {
    let finished = false;
    let timer = null;
    const finish = (choice) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      ipcMain.removeListener('app:focus-quit-choice', onChoice);
      resolve(choice);
    };
    const onChoice = (event, exit) => {
      if (event.sender !== wc) return;
      finish(!!exit);
    };
    ipcMain.on('app:focus-quit-choice', onChoice);
    timer = setTimeout(() => {
      // 用户长时间没选：收起应用内确认框，保持专注，不把窗口挂死
      try { if (!wc.isDestroyed()) wc.send('ff:quit-focus-close'); } catch (err) { /* 忽略 */ }
      finish(false);
    }, 120000);
    try {
      wc.send('ff:quit-focus-confirm');
    } catch (err) {
      log('quit prompt send fail', err.message);
      finish(null);
    }
  });
}

app.on('before-quit', (e) => {
  if (quitting) return;
  writeNoiseCookieFile();
  flushNoiseCookies();
  // 系统关机 / 注销时不要弹“专注还没结束”拦住系统流程
  if (systemSessionEnding) { quitting = true; return; }
  if (timerStatus.status === 'running' && timerStatus.kind === 'focus' && !focusQuitConfirmed) {
    if (focusQuitPromptOpen) { e.preventDefault(); return; }
    e.preventDefault();
    focusQuitPromptOpen = true;
    try {
      if (win && !win.isDestroyed()) { win.show(); win.focus(); }
    } catch (err) { log('quit focus fail', err.message); }
    askFocusQuitInApp().then((choice) => {
      focusQuitPromptOpen = false;
      if (choice === null) {
        // 渲染层未就绪（极早期退出）：只能用系统框，保证还有确认
        const box = {
          type: 'question',
          title: '专注还没结束',
          message: '现在退出会中断这次专注吗？',
          detail: '退出后这次专注不会记入统计。想留下记录，可以先回到主界面结束这一轮。',
          buttons: ['继续专注', '仍要退出'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        };
        try {
          const nativeChoice = win && !win.isDestroyed()
            ? dialog.showMessageBoxSync(win, box)
            : dialog.showMessageBoxSync(box);
          if (nativeChoice !== 1) { log('quit cancelled, focus running'); return; }
        } catch (err) { log('quit confirm fail', err.message); return; }
      } else if (!choice) {
        log('quit cancelled, focus running');
        return;
      }
      focusQuitConfirmed = true;
      // 兜底：若退出被别的监听器拦住，5 秒后恢复确认，下次退出仍会询问
      setTimeout(() => { focusQuitConfirmed = false; }, 5000);
      app.quit();
    }, (err) => {
      focusQuitPromptOpen = false;
      log('quit prompt fail', err.message);
    });
    return;
  }
  // 设置/任务刚改完 500ms 内点退出，renderer 的防抖保存还没落盘；
  // 直接让 app.quit 走完会销毁窗口，最后一次修改就丢了。先等 store.flushNow()
  // 最多 1 秒，再真正退出；系统关机不在这里拖时间。
  if (!quitFlushStarted && win && !win.isDestroyed() && win.webContents) {
    quitFlushStarted = true;
    e.preventDefault();
    const finish = () => {
      quitting = true;
      app.quit();
    };
    Promise.race([
      win.webContents.executeJavaScript(
        '(typeof window.__tomaFlush === "function")'
        + ' ? (window.__tomaFlush() || true) : true',
        true,
      ).catch(() => false),
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ]).then(finish, finish);
    return;
  }
  if (quitFlushStarted) { e.preventDefault(); return; }
  quitting = true;
});
app.on('will-quit', () => {
  try { globalShortcut.unregisterAll(); } catch (e) { /* 忽略 */ }
  try { setKeepAwake(false); } catch (e) { /* 忽略 */ }
});
app.on('activate', () => { if (!win) createWindow(); else showWindow(); });
}
