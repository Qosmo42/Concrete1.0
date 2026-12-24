// Runtime probes are installed only by the local Playwright checks. Keep a bounded
// trace of positions and timestamps, without profiles, message bodies or tokens.
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

// 只在本地测试页面固定地面场景。风情港停车与弱网路线都穿过整点升空区。
export function useGroundScene() {
  const M = window.__MAP_STUDIO__;
  M.setTimeOfDay('day');
  M.setWeather('clear', { lock: true });
  M.otherworld.setAutoSchedule(false);
  M.otherworld.setEnabled(false, { instant: true, silent: true });
  if (M.otherworld.getMix() !== 0) throw new Error('无法建立地面场景');
}

export async function startTrace(page, { peerId = '', vehicle = '' }) {
  await page.evaluate(
    ({ peerId, vehicle }) => {
      window.__endVerificationTrace?.();
      const { player, remotePlayers, multiplayer } = window.__MAP_STUDIO__;
      const frames = [],
        events = [];
      let raf,
        last = performance.now();
      const subscriptions = [];
      if (peerId)
        for (const type of ['state', 'chat', 'interact']) {
          subscriptions.push(
            multiplayer.on(type, (msg) => {
              if (type === 'state' && !msg?.d?.some((row) => row[0] === peerId)) return;
              if (type !== 'state' && (msg.id || msg.fromId) !== peerId) return;
              const packet = type === 'state' ? msg.d.find((row) => row[0] === peerId) : null;
              events.push({ type, at: performance.now(), st: msg.st ?? msg.ts, y: packet?.[2], vy: packet?.[10] ?? 0 });
              if (events.length > 120) events.shift();
            })
          );
        }
      function tick(t) {
        const p = player.position;
        const row = { at: t, dt: Math.max(0, t - last), position: [p.x, p.y, p.z], mode: player.mode };
        row.otherworld = window.__MAP_STUDIO__.otherworld?.getMix();
        row.lifting = player.isInAntiGravity?.() ?? false;
        row.vy = player.getNetSyncExtras?.().vy ?? 0;
        last = t;
        if (vehicle) {
          const v = vehicle === 'car' ? player.carState : player.bikeState;
          row.vehicle = [v.x, v.y, v.z, v.heading, Boolean(v.deployed)];
        }
        if (peerId) {
          const peer = remotePlayers.getPeer(peerId);
          if (peer) row.peer = [peer.x, peer.y, peer.z, peer.renderDelayMs, peer.hasChatBubble];
          row.chat = remotePlayers.getChatBubbleState?.(peerId);
        }
        frames.push(row);
        if (frames.length > 480) frames.shift();
        raf = requestAnimationFrame(tick);
      }
      raf = requestAnimationFrame(tick);
      window.__readVerificationTrace = () => ({ events, frames });
      window.__endVerificationTrace = () => {
        cancelAnimationFrame(raf);
        for (const off of subscriptions) off?.();
        delete window.__readVerificationTrace;
        delete window.__endVerificationTrace;
        return { events, frames, net: remotePlayers.getNetSimConfig?.() };
      };
    },
    { peerId, vehicle }
  );
}

export async function endTrace(page, name, passed, detail = {}) {
  const trace = await page.evaluate(() => window.__endVerificationTrace?.());
  if (passed) return trace;
  const output = process.env.VERIFY_ARTIFACTS || tmpdir();
  await fs.mkdir(output, { recursive: true });
  const dir = await fs.mkdtemp(path.join(output, 'lz-' + name + '-'));
  await fs.writeFile(path.join(dir, 'frames.json'), JSON.stringify({ detail, ...trace }, null, 2));
  await page.screenshot({ path: path.join(dir, 'failure.png'), timeout: 5000 }).catch(() => {});
  console.error('[诊断]', dir);
  return trace;
}
