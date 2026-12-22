/**
 * Standalone CLI launcher for Pixel Office Borderless Native Floating Widget.
 * Usage:
 *   node packages/widget/launch-widget.mjs [--pos=top-right|top-center] [--width=450] [--height=285] [--no-pin]
 */
import path from 'node:path';
import { OfficeCollector } from '../core/collector.mjs';
import { RealtimeOfficeWatcher } from '../core/realtime-watcher.mjs';
import { FloatingWidgetManager } from './widget-manager.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function parseArgs(argv) {
  const opts = { pos: 'top-center', width: 450, height: 285, pinned: true };
  for (const a of argv) {
    if (a.startsWith('--pos=')) {
      const v = a.slice(6);
      if (v === 'top-center' || v === 'top-right') opts.pos = v;
    } else if (a.startsWith('--width=')) {
      const n = Number(a.slice(8));
      if (n >= 300 && n <= 1200) opts.width = Math.round(n);
    } else if (a.startsWith('--height=')) {
      const n = Number(a.slice(9));
      if (n >= 200 && n <= 900) opts.height = Math.round(n);
    } else if (a === '--no-pin') {
      opts.pinned = false;
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const collector = new OfficeCollector();
const watcher = new RealtimeOfficeWatcher(collector);

const manager = new FloatingWidgetManager({
  collector,
  watcher,
  webDir: path.join(ROOT, 'packages', 'web'),
  themesDir: path.join(ROOT, 'themes'),
  defaultPos: opts.pos,
  width: opts.width,
  height: opts.height,
  pinned: opts.pinned,
  onClose: () => {
    manager.dispose();
    watcher.stop();
    process.exit(0);
  },
});

process.on('SIGINT', () => { manager.dispose(); watcher.stop(); process.exit(0); });
process.on('SIGTERM', () => { manager.dispose(); watcher.stop(); process.exit(0); });

const res = await manager.open({ pos: opts.pos });
if (!res.ok) {
  console.error('Failed to launch Pixel Office widget:', res.error);
  process.exit(1);
}
console.log(`Pixel Office Borderless Widget running (${opts.pos}, hwnd=${res.hwnd}, port=${res.port})`);
