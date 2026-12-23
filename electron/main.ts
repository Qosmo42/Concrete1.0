import { app, BrowserWindow, ipcMain, Menu, shell, session, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { Db } from './db';
import { YtDlp } from './ytdlp';
import { createApiServer } from './server';
import { SPLASH_URL } from './splash';
import { Client as DiscordClient } from '@xhayper/discord-rpc';

app.setName('Platinum');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('force-color-profile', 'srgb');
// Caelestia/Hyprland runs natively on Wayland. Let Chromium pick the native
// backend automatically instead of silently falling back to XWayland.
if (
  process.env.PLATINUM_DISABLE_WAYLAND !== '1' &&
  (process.env.XDG_SESSION_TYPE === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY))
) {
  app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
}
// Trim Chromium services that are irrelevant to a local player. This removes
// background timers, network chatter and compositor work on low-end laptops.
app.commandLine.appendSwitch(
  'disable-features',
  [
    'MediaRouter',
    'GlobalMediaControls',
    'Translate',
    'OptimizationHints',
    'AutofillServerCommunication',
    'InterestFeedContentSuggestions',
    'CalculateNativeWinOcclusion',
    'HeavyAdPrivacyMitigations',
  ].join(','),
);
app.commandLine.appendSwitch('disable-background-networking');
if (process.env.PLATINUM_DISABLE_GPU === '1') app.disableHardwareAcceleration();

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

const isDev = !app.isPackaged;
let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let splashStartedAt = 0;
let splashTimer: NodeJS.Timeout | null = null;
const SPLASH_MIN_MS = 1500;
const SPLASH_MAX_MS = 12_000;
let db: Db | null = null;
let api: Awaited<ReturnType<typeof createApiServer>> | null = null;

type DiscordConfig = { clientId: string; enabled: boolean };
let discordConfig: DiscordConfig = { clientId: '', enabled: false };
let discordClient: DiscordClient | null = null;
let discordConnecting = false;
let discordRetry: NodeJS.Timeout | null = null;

function scheduleDiscordRetry() {
  if (discordRetry || !discordConfig.enabled) return;
  // Discord may start after Platinum: keep trying while the feature is on.
  discordRetry = setInterval(() => {
    if (!discordConfig.enabled || !/^\d{15,20}$/.test(discordConfig.clientId)) return;
    if (discordClient?.user || discordConnecting) return;
    void connectDiscord();
  }, 15_000);
}

async function connectDiscord(): Promise<boolean> {
  if (!discordConfig.enabled || !/^\d{15,20}$/.test(discordConfig.clientId)) return false;
  if (discordConnecting) return Boolean(discordClient?.user);
  if (discordClient?.user) return true;
  discordConnecting = true;
  try {
    if (!discordClient) {
      discordClient = new DiscordClient({ clientId: discordConfig.clientId });
      discordClient.on('disconnected', () => {
        discordClient = null;
      });
    }
    await discordClient.login();
    return Boolean(discordClient.user);
  } catch (err) {
    console.error('[discord]', String(err));
    try {
      await discordClient?.destroy();
    } catch {
      /* noop */
    }
    discordClient = null;
    return false;
  } finally {
    discordConnecting = false;
  }
}

function discordConfigPath(): string {
  return path.join(app.getPath('userData'), 'discord.json');
}

function loadDiscordConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(discordConfigPath(), 'utf8'));
    discordConfig = {
      clientId: typeof raw.clientId === 'string' ? raw.clientId.slice(0, 30) : '',
      enabled: raw.enabled === true,
    };
  } catch {
    /* first run */
  }
}

function saveDiscordConfig() {
  try {
    fs.writeFileSync(discordConfigPath(), JSON.stringify(discordConfig));
  } catch {
    /* noop */
  }
}

async function applyDiscordConfig(next: DiscordConfig): Promise<boolean> {
  if (discordClient) {
    try {
      await discordClient.destroy();
    } catch {
      /* noop */
    }
    discordClient = null;
  }
  discordConfig = {
    clientId: String(next.clientId || '').trim().slice(0, 30),
    enabled: next.enabled === true,
  };
  saveDiscordConfig();
  if (!discordConfig.enabled || !/^\d{15,20}$/.test(discordConfig.clientId)) {
    if (discordRetry) {
      clearInterval(discordRetry);
      discordRetry = null;
    }
    return false;
  }
  scheduleDiscordRetry();
  return connectDiscord();
}

function discordActivity(payload: any): boolean {
  const user = discordClient?.user;
  if (!user || !payload || typeof payload.title !== 'string') return false;
  const playing = payload.playing !== false;
  const image =
    typeof payload.thumbnail === 'string' && /^https?:\/\//.test(payload.thumbnail)
      ? payload.thumbnail
      : undefined;
  const artist = String(payload.artist || 'Неизвестный исполнитель');
  void user
    .setActivity({
      // 2 = ActivityType.Listening — Discord shows "Listening to Platinum"
      // with the music-style layout instead of "Playing a game".
      type: 2 as any,
      name: 'Platinum',
      details: String(payload.title).slice(0, 120),
      state: `${playing ? '' : 'Пауза · '}${artist}`.slice(0, 120),
      largeImageKey: image || 'platinum',
      largeImageUrl: image,
      largeImageText: 'Platinum',
      smallImageKey: playing ? 'play' : 'pause',
      smallImageText: playing ? 'Слушает' : 'Пауза',
    })
    .catch(() => undefined);
  return true;
}

function createSplash() {
  splashStartedAt = Date.now();
  const win = new BrowserWindow({
    width: 400,
    height: 264,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    title: 'Platinum',
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  win.setMenuBarVisibility(false);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.once('ready-to-show', () => {
    if (!win.isDestroyed() && splashWindow === win) win.showInactive();
  });
  win.on('closed', () => {
    if (splashWindow === win) splashWindow = null;
  });
  void win.loadURL(SPLASH_URL);
  splashWindow = win;

  // Never let a slow renderer keep the desktop splash on screen forever.
  splashTimer = setTimeout(() => {
    if (mainWindow) revealMain(mainWindow);
    else closeSplash();
  }, SPLASH_MAX_MS);
  return win;
}

function closeSplash() {
  if (splashTimer) {
    clearTimeout(splashTimer);
    splashTimer = null;
  }
  const win = splashWindow;
  splashWindow = null;
  if (!win || win.isDestroyed()) return;

  let opacity = 1;
  const timer = setInterval(() => {
    if (win.isDestroyed()) {
      clearInterval(timer);
      return;
    }
    opacity -= 0.13;
    if (opacity <= 0) {
      clearInterval(timer);
      win.destroy();
      return;
    }
    win.setOpacity(opacity);
  }, 26);
}

function revealMain(win: BrowserWindow) {
  const delay = Math.max(0, SPLASH_MIN_MS - (Date.now() - splashStartedAt));
  setTimeout(() => {
    if (win.isDestroyed()) {
      closeSplash();
      return;
    }
    if (!win.isVisible()) win.show();
    win.focus();
    closeSplash();
  }, delay);
}

function createWindow(apiBase: string) {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(app.getAppPath(), 'build', 'icon.png');
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    frame: false,
    backgroundColor: '#070708',
    title: 'Platinum',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
      v8CacheOptions: 'bypassHeatCheck',
      additionalArguments: [`--api-base=${apiBase}`, `--app-version=${app.getVersion()}`],
    },
  });

  win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) revealMain(win);
    else win.show();
  });

  win.on('maximize', () => win.webContents.send('window:maximized', true));
  win.on('unmaximize', () => win.webContents.send('window:maximized', false));
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const allowed = isDev ? url.startsWith('http://127.0.0.1:5273') : url.startsWith('file://');
    if (!allowed) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  const shot = process.env.PLATINUM_SHOT;
  if (shot) {
    const delay = Number(process.env.PLATINUM_SHOT_DELAY || 6000);
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const image = await win.webContents.capturePage();
          fs.mkdirSync(path.dirname(shot), { recursive: true });
          fs.writeFileSync(shot, image.toPNG());
          console.log('[screenshot]', shot);
        } catch (err) {
          console.error('[screenshot]', err);
        } finally {
          app.quit();
        }
      }, delay);
    });
  }

  mainWindow = win;
  return win;
}

function registerIpc() {
  ipcMain.handle('window:minimize', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize();
  });
  ipcMain.handle('window:toggle-maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return false;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return win.isMaximized();
  });
  ipcMain.handle('window:close', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close();
  });
  ipcMain.handle('window:is-maximized', (event) => {
    return BrowserWindow.fromWebContents(event.sender)?.isMaximized() ?? false;
  });
  ipcMain.handle('window:get-position', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return [0, 0];
    return win.getPosition();
  });
  ipcMain.handle('window:set-position', (event, x: number, y: number) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isMaximized() || win.isFullScreen()) return;
    win.setPosition(Math.round(x), Math.round(y));
  });

  ipcMain.handle('discord:configure', (_event, config: DiscordConfig) => applyDiscordConfig(config));
  ipcMain.handle('discord:status', () => ({
    ...discordConfig,
    connected: Boolean(discordClient?.user),
  }));
  ipcMain.handle('discord:activity', (_event, payload: unknown) => discordActivity(payload));
  ipcMain.handle('discord:clear', async () => {
    try {
      await discordClient?.user?.clearActivity();
    } catch {
      /* noop */
    }
  });

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    userData: app.getPath('userData'),
    downloadsDir: path.join(app.getPath('userData'), 'downloads'),
    isDev,
  }));

  ipcMain.handle('app:open-external', (_event, url: unknown) => {
    if (typeof url === 'string' && /^https?:\/\//.test(url)) return shell.openExternal(url);
    return false;
  });

  ipcMain.handle('app:open-path', (_event, target: unknown) => {
    if (typeof target === 'string') return shell.openPath(target);
    return 'invalid path';
  });

  ipcMain.handle('app:show-item', (_event, target: unknown) => {
    if (typeof target === 'string') shell.showItemInFolder(target);
  });

  ipcMain.handle('app:export-accounts', async () => {
    if (!db) return { ok: false, error: 'База данных недоступна' };
    const users = db.listUsers();
    const lines: string[] = [];
    lines.push('=== Зарегистрированные аккаунты Platinum ===');
    lines.push(`Всего аккаунтов: ${users.length}`);
    lines.push(`Дата экспорта: ${new Date().toLocaleString('ru-RU')}`);
    lines.push('');
    users.forEach((u, i) => {
      lines.push(`--- Аккаунт #${i + 1} ---`);
      lines.push(`ID: ${u.id}`);
      lines.push(`Имя: ${u.displayName}`);
      lines.push(`Логин: ${u.isGuest ? 'гость' : u.username}`);
      lines.push(`Роль: ${u.role || 'пользователь'}`);
      lines.push(`Акцент: ${u.accent}`);
      lines.push(`Создан: ${new Date(u.createdAt).toLocaleString('ru-RU')}`);
      lines.push(`Аватар: ${u.avatar ? 'установлен' : 'не установлен'}`);
      lines.push(`Баннер: ${u.banner ? 'установлен' : 'не установлен'}`);
      lines.push('');
    });
    const content = lines.join('\n');
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    const result = await dialog.showSaveDialog(win, {
      title: 'Сохранить список аккаунтов',
      defaultPath: path.join(app.getPath('userData'), 'accounts.txt'),
      filters: [{ name: 'Текстовый файл', extensions: ['txt'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    try {
      await fsp.writeFile(result.filePath, content, 'utf8');
      return { ok: true, path: result.filePath };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  });

  ipcMain.handle('app:pick-image', async () => {
    const win = BrowserWindow.getFocusedWindow();
    const result = await dialog.showOpenDialog(win || BrowserWindow.getAllWindows()[0], {
      title: 'Выбрать изображение',
      properties: ['openFile'],
      filters: [
        { name: 'Изображения', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
        { name: 'Все файлы', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const file = result.filePaths[0];
    const stat = await fsp.stat(file);
    if (stat.size > 3 * 1024 * 1024) throw new Error('Файл больше 3 МБ');
    const mime =
      /\.jpe?g$/i.test(file)
        ? 'image/jpeg'
        : /\.webp$/i.test(file)
          ? 'image/webp'
          : /\.gif$/i.test(file)
            ? 'image/gif'
            : 'image/png';
    const data = (await fsp.readFile(file)).toString('base64');
    return `data:${mime};base64,${data}`;
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  loadDiscordConfig();
  if (discordConfig.enabled && /^\d{15,20}$/.test(discordConfig.clientId)) {
    scheduleDiscordRetry();
    void connectDiscord().catch(() => undefined);
  }
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  session.defaultSession.setSpellCheckerEnabled(false);

  // The native splash appears above the desktop immediately, before SQLite,
  // the local server and the renderer are ready.
  if (!process.env.PLATINUM_SHOT) createSplash();

  const userData = app.getPath('userData');
  const downloadsDir = path.join(userData, 'downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });

  db = new Db(path.join(userData, 'platinum.db'));
  const resourcesDir = app.isPackaged ? process.resourcesPath : app.getAppPath();
  const ytdlp = new YtDlp(userData, resourcesDir);

  try {
    api = await createApiServer({
      db,
      ytdlp,
      downloadsDir,
      version: app.getVersion(),
    });
  } catch (err) {
    console.error('[api] failed to start', err);
    dialog.showErrorBox('Platinum', 'Не удалось запустить локальный сервер. Подробности в консоли.');
    app.quit();
    return;
  }

  registerIpc();
  createWindow(api.url);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && api) createWindow(api.url);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (splashTimer) {
    clearTimeout(splashTimer);
    splashTimer = null;
  }
  if (splashWindow && !splashWindow.isDestroyed()) splashWindow.destroy();
  splashWindow = null;
  if (discordRetry) {
    clearInterval(discordRetry);
    discordRetry = null;
  }
  if (discordClient) {
    void discordClient.destroy().catch(() => undefined);
    discordClient = null;
  }
  api?.server.close();
  db?.close();
  api = null;
  db = null;
});
