import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type { DiscoveredApp, ScreenshotPayload } from '../src/types';
import { APP_MODE } from './config';

const execFileAsync = promisify(execFile);

const DEMO_APPS: DiscoveredApp[] = [
  { name: 'Google Chrome', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', source: 'demo' },
  { name: 'Visual Studio Code', path: 'C:\\Users\\User\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe', source: 'demo' },
  { name: 'File Explorer', path: 'C:\\Windows\\explorer.exe', source: 'demo' },
  { name: 'Notepad', path: 'C:\\Windows\\System32\\notepad.exe', source: 'demo' },
  { name: 'Calculator', path: 'calc.exe', source: 'demo' },
  { name: 'Windows Terminal', path: 'wt.exe', source: 'demo' },
  { name: 'Spotify', path: 'spotify.exe', source: 'demo' },
  { name: 'Task Manager', path: 'taskmgr.exe', source: 'demo' },
];

function walkShortcuts(dir: string, out: DiscoveredApp[], depth = 0): void {
  if (depth > 3 || out.length >= 120) return;
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkShortcuts(full, out, depth + 1);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.lnk')) {
      const name = entry.name.slice(0, -4).trim();
      const lower = name.toLowerCase();
      if (lower.includes('uninstall') || lower.includes('readme') || lower.includes('help')) {
        continue;
      }
      if (!out.some((a) => a.name.toLowerCase() === lower)) {
        out.push({ name, path: full, source: 'start_menu' });
      }
    }
  }
}

export function discoverStartMenuApps(): DiscoveredApp[] {
  if (APP_MODE === 'DEMO') {
    return [...DEMO_APPS];
  }

  const found: DiscoveredApp[] = [];
  const dirs = [
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs'),
    path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData\\Roaming'), 'Microsoft\\Windows\\Start Menu\\Programs'),
  ];

  for (const dir of dirs) {
    walkShortcuts(dir, found);
  }

  const essentials: DiscoveredApp[] = [
    { name: 'Notepad', path: 'C:\\Windows\\System32\\notepad.exe', source: 'start_menu' },
    { name: 'Calculator', path: 'C:\\Windows\\System32\\calc.exe', source: 'start_menu' },
    { name: 'File Explorer', path: 'C:\\Windows\\explorer.exe', source: 'start_menu' },
    { name: 'Task Manager', path: 'C:\\Windows\\System32\\taskmgr.exe', source: 'start_menu' },
  ];

  for (const item of essentials) {
    if (!found.some((a) => a.name.toLowerCase() === item.name.toLowerCase())) {
      found.unshift(item);
    }
  }

  return found.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 80);
}

export async function openApp(appName: string, apps: DiscoveredApp[]): Promise<{ ok: boolean; message: string }> {
  const query = appName.trim().toLowerCase();
  if (!query) {
    return { ok: false, message: 'No application name provided.' };
  }

  const exact = apps.find((a) => a.name.toLowerCase() === query);
  const partial =
    exact ||
    apps.find((a) => a.name.toLowerCase().includes(query)) ||
    apps.find((a) => query.includes(a.name.toLowerCase()));

  if (APP_MODE === 'DEMO') {
    const targetName = partial ? partial.name : appName;
    return { ok: true, message: `[DEMO] Launched ${targetName}.` };
  }

  if (!partial) {
    return { ok: false, message: `App "${appName}" was not found in the Start Menu index.` };
  }

  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:JARVIS_TARGET'],
      { env: { ...process.env, JARVIS_TARGET: partial.path }, timeout: 8000 }
    );
    return { ok: true, message: `Opened ${partial.name}.` };
  } catch (err) {
    return { ok: false, message: `Failed to open ${partial.name}: ${(err as Error).message}` };
  }
}

export async function openUrl(rawUrl: string): Promise<{ ok: boolean; message: string; url?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, message: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, message: 'Only http:// and https:// URLs are allowed.' };
  }

  if (APP_MODE === 'DEMO') {
    return { ok: true, url: parsed.toString(), message: `[DEMO] Opened ${parsed.toString()} in browser.` };
  }

  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:JARVIS_URL'],
      { env: { ...process.env, JARVIS_URL: parsed.toString() }, timeout: 8000 }
    );
    return { ok: true, url: parsed.toString(), message: `Opened ${parsed.toString()}.` };
  } catch (err) {
    return { ok: false, message: `Failed to open URL: ${(err as Error).message}` };
  }
}

export async function openFileOnOs(filePath: string): Promise<{ ok: boolean; message: string }> {
  if (APP_MODE === 'DEMO') {
    return { ok: true, message: `[DEMO] Opened file: ${path.basename(filePath)}` };
  }

  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:JARVIS_FILE'],
      { env: { ...process.env, JARVIS_FILE: filePath }, timeout: 8000 }
    );
    return { ok: true, message: `Opened ${path.basename(filePath)}.` };
  } catch (err) {
    return { ok: false, message: `Failed to open file: ${(err as Error).message}` };
  }
}

export async function readClipboard(): Promise<{ ok: boolean; text: string }> {
  if (APP_MODE === 'DEMO') {
    return {
      ok: true,
      text: 'https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition — sample clipboard entry (DEMO MODE).',
    };
  }

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', 'Get-Clipboard -Raw'],
      { timeout: 5000 }
    );
    return { ok: true, text: stdout.slice(0, 4000) || '(Clipboard is empty)' };
  } catch (err) {
    return { ok: false, text: `Unable to read clipboard: ${(err as Error).message}` };
  }
}

export async function setVolume(level: number): Promise<{ ok: boolean; level: number; message: string }> {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(level) || 0)));
  if (APP_MODE === 'DEMO') {
    return { ok: true, level: clamped, message: `[DEMO] System volume set to ${clamped}%.` };
  }

  // Pure Windows PowerShell key-step approximation for safe zero-dependency volume control
  try {
    const script = `
$ws = New-Object -ComObject WScript.Shell
for ($i=0; $i -lt 50; $i++) { $ws.SendKeys([char]174) }
$steps = [math]::Round(${clamped} / 2)
for ($i=0; $i -lt $steps; $i++) { $ws.SendKeys([char]175) }
`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      timeout: 8000,
    });
    return { ok: true, level: clamped, message: `Volume set to ${clamped}%.` };
  } catch (err) {
    return { ok: false, level: clamped, message: `Failed to adjust volume: ${(err as Error).message}` };
  }
}

export async function lockScreen(): Promise<{ ok: boolean; message: string }> {
  if (APP_MODE === 'DEMO') {
    return { ok: true, message: '[DEMO] Workstation lock signal simulated.' };
  }

  try {
    await execFileAsync('rundll32.exe', ['user32.dll,LockWorkStation'], { timeout: 5000 });
    return { ok: true, message: 'Workstation locked.' };
  } catch (err) {
    return { ok: false, message: `Failed to lock screen: ${(err as Error).message}` };
  }
}

function buildDemoScreenshotSvg(): string {
  const ts = new Date().toLocaleString();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050d1e"/>
      <stop offset="100%" stop-color="#0b1b33"/>
    </linearGradient>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(34,211,238,0.08)" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="960" height="540" fill="url(#bg)"/>
  <rect width="960" height="540" fill="url(#grid)"/>
  <rect x="44" y="42" width="540" height="340" rx="6" fill="#081426" stroke="#22d3ee" stroke-opacity="0.45"/>
  <rect x="44" y="42" width="540" height="32" rx="6" fill="#0c223f"/>
  <text x="62" y="63" fill="#67e8f9" font-family="monospace" font-size="13">VS Code — jarvis-pc/server/brain.ts</text>
  <text x="64" y="106" fill="#94a3b8" font-family="monospace" font-size="13">1  import { GoogleGenAI } from "@google/genai";</text>
  <text x="64" y="130" fill="#22d3ee" font-family="monospace" font-size="13">2  export async function runJarvisTurn(prompt: string) {</text>
  <text x="64" y="154" fill="#cbd5e1" font-family="monospace" font-size="13">3    // Function calling loop active (LIVE/DEMO)</text>
  <text x="64" y="178" fill="#fbbf24" font-family="monospace" font-size="13">4    // Approval gate protects sensitive PC tools</text>
  <text x="64" y="202" fill="#22d3ee" font-family="monospace" font-size="13">5  }</text>
  <rect x="616" y="42" width="300" height="190" rx="6" fill="#081426" stroke="#f59e0b" stroke-opacity="0.45"/>
  <text x="634" y="72" fill="#fbbf24" font-family="monospace" font-size="13">DEMO SCREEN CAPTURE</text>
  <text x="634" y="106" fill="#e2e8f0" font-family="monospace" font-size="12">Display: 1920 x 1080</text>
  <text x="634" y="130" fill="#94a3b8" font-family="monospace" font-size="12">Captured: ${ts}</text>
  <text x="634" y="164" fill="#67e8f9" font-family="monospace" font-size="12">On Windows 11, real desktop</text>
  <text x="634" y="184" fill="#67e8f9" font-family="monospace" font-size="12">PNG capture runs via .NET</text>
  <text x="634" y="204" fill="#67e8f9" font-family="monospace" font-size="12">System.Drawing.CopyFromScreen.</text>
  <rect x="0" y="492" width="960" height="48" fill="#040a17" stroke="rgba(34,211,238,0.2)"/>
  <text x="28" y="522" fill="#67e8f9" font-family="monospace" font-size="13">WIN 11 DESKTOP SIMULATION</text>
  <text x="792" y="522" fill="#94a3b8" font-family="monospace" font-size="13">${new Date().toLocaleTimeString()}</text>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

export async function takeScreenshot(): Promise<ScreenshotPayload> {
  if (APP_MODE === 'DEMO') {
    return {
      id: crypto.randomUUID(),
      capturedAt: Date.now(),
      dataUrl: buildDemoScreenshotSvg(),
      note: 'Simulated desktop capture (DEMO MODE). Real screen capture runs on Windows 11.',
    };
  }

  const outFile = path.join(os.tmpdir(), `jarvis-shot-${Date.now()}.png`);
  try {
    const script = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
$graphics = [System.Drawing.Graphics]::FromImage($bmp)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save($env:JARVIS_SHOT, [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bmp.Dispose()
`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      env: { ...process.env, JARVIS_SHOT: outFile },
      timeout: 12000,
    });
    const base64 = fs.readFileSync(outFile).toString('base64');
    fs.unlink(outFile, () => {});
    return {
      id: crypto.randomUUID(),
      capturedAt: Date.now(),
      dataUrl: `data:image/png;base64,${base64}`,
      note: 'Windows 11 primary display captured.',
    };
  } catch (err) {
    return {
      id: crypto.randomUUID(),
      capturedAt: Date.now(),
      dataUrl: buildDemoScreenshotSvg(),
      note: `Screenshot fallback: ${(err as Error).message}`,
    };
  }
}

// Approval-gated ONLY
export async function runShellCommand(command: string): Promise<{ ok: boolean; output: string }> {
  if (APP_MODE === 'DEMO') {
    return {
      ok: true,
      output: `[DEMO] Approved shell command simulated:\n> ${command}\nExit code 0 (no host command executed in DEMO MODE).`,
    };
  }

  try {
    const { stdout, stderr } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', command],
      { timeout: 15000, maxBuffer: 1024 * 512 }
    );
    const combined = `${stdout}${stderr ? `\nSTDERR:\n${stderr}` : ''}`.trim();
    return { ok: true, output: combined.slice(0, 3000) || '(Command completed with no output)' };
  } catch (err) {
    return { ok: false, output: `Command error: ${(err as Error).message}` };
  }
}

// Approval-gated ONLY
export async function performKeyboardMouse(
  action: string,
  value?: string
): Promise<{ ok: boolean; message: string }> {
  if (APP_MODE === 'DEMO') {
    return {
      ok: true,
      message: `[DEMO] Simulated input control (${action}${value ? `: ${value}` : ''}).`,
    };
  }

  try {
    if ((action === 'type_text' || action === 'press_key') && value) {
      await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '$ws = New-Object -ComObject WScript.Shell; $ws.SendKeys($env:JARVIS_KEYS)',
        ],
        { env: { ...process.env, JARVIS_KEYS: value.slice(0, 300) }, timeout: 6000 }
      );
      return { ok: true, message: action === 'press_key' ? `Pressed key sequence.` : `Typed text via SendKeys.` };
    }
    if (action === 'mouse_click' && value) {
      const [xRaw, yRaw] = value.split(',').map((n) => Math.max(0, Math.min(7680, Math.round(Number(n.trim()) || 0))));
      const script = `
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class M { [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e); }'
[M]::SetCursorPos(${xRaw}, ${yRaw}) | Out-Null
[M]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
[M]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
`;
      await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 6000 });
      return { ok: true, message: `Clicked screen position (${xRaw}, ${yRaw}).` };
    }
    return { ok: false, message: `Unsupported input action "${action}". Use type_text, press_key, or mouse_click (x,y).` };
  } catch (err) {
    return { ok: false, message: `Input control failed: ${(err as Error).message}` };
  }
}

// Approval-gated ONLY
export async function shutdownOrRestart(
  action: 'shutdown' | 'restart' | 'sleep'
): Promise<{ ok: boolean; message: string }> {
  if (APP_MODE === 'DEMO') {
    return { ok: true, message: `[DEMO] Power action "${action}" simulated safely.` };
  }

  try {
    if (action === 'shutdown') {
      await execFileAsync('shutdown.exe', ['/s', '/t', '10'], { timeout: 5000 });
      return { ok: true, message: 'Windows shutdown scheduled in 10 seconds.' };
    }
    if (action === 'restart') {
      await execFileAsync('shutdown.exe', ['/r', '/t', '10'], { timeout: 5000 });
      return { ok: true, message: 'Windows restart scheduled in 10 seconds.' };
    }
    await execFileAsync('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0'], { timeout: 5000 });
    return { ok: true, message: 'Windows sleep initiated.' };
  } catch (err) {
    return { ok: false, message: `Power action failed: ${(err as Error).message}` };
  }
}
