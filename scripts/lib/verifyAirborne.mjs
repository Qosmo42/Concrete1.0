import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { HERMITE_DEFAULTS } from '../../src/net/RemoteMotion.js';
import { startTrace, endTrace } from './verificationTrace.mjs';

export async function verifyAirborneMovement(pageA, pageB, idA, idB, check) {
  // 只在开头摆放一次玩家。跳跃、水柱、惯性上升和落地全部经实际物理与 WS 广播，不注入坐标。
  const pages = [pageA, pageB];
  const other = [idB, idA];
  const watch = () => Promise.all(pages.map((page, i) => startTrace(page, { peerId: other[i] })));
  const toggle = (active) =>
    Promise.all(
      pages.map((page) =>
        page.evaluate((value) => {
          window.__MAP_STUDIO__.otherworld.setEnabled(value, { instant: true, silent: true });
        }, active)
      )
    );
  const read = async (phase) => {
    const traces = await Promise.all(pages.map((page) => endTrace(page, phase, true)));
    const reports = traces.map(({ frames, events, net }) => {
      const f = frames.filter((x) => x.peer);
      const moves = events.filter((x) => x.type === 'state');
      const steps = f.slice(1).map((b, i) => Math.hypot(...b.peer.slice(0, 3).map((v, j) => v - f[i].peer[j])));
      const local = f.map((x) => x.position[1]);
      const remote = f.map((x) => x.peer[1]);
      return {
        count: f.length,
        lifted: f.filter((x) => x.lifting).length,
        lag: net.lagMs,
        messages: moves.length,
        ownRise: Math.max(...local) - local[0],
        peerRise: Math.max(...remote) - remote[0],
        lowestPeer: Math.min(...remote),
        floorY: local[0],
        finalY: local.at(-1),
        finalPeerY: remote.at(-1),
        maxStep: Math.max(...steps),
        minVy: Math.min(...moves.map((m) => m.vy)),
        maxVy: Math.max(...moves.map((m) => m.vy)),
        lastVy: moves.at(-1)?.vy,
      };
    });
    if (process.env.VERIFY_ARTIFACTS) {
      await fs.writeFile(
        path.join(process.env.VERIFY_ARTIFACTS, 'air-' + phase + '.json'),
        JSON.stringify({ reports, traces })
      );
    }
    console.log('Air ' + phase + ' metrics:', JSON.stringify(reports));
    return reports;
  };
  if (process.env.VERIFY_ARTIFACTS) await fs.mkdir(process.env.VERIFY_ARTIFACTS, { recursive: true });
  await sleep(850);
  await watch();
  await sleep(140);
  await Promise.all(pages.map((page) => page.keyboard.press('Space')));
  await sleep(1700);
  // 原时限内必须收到下降、落地两个状态。发送端遇到长帧时，收包不等于播放完成。
  // 每端只补足从落地包到达起的一段固定播放窗口，不按高度等待，也不重试。
  const playbackMs = HERMITE_DEFAULTS.MAX_RENDER_DELAY_MS + HERMITE_DEFAULTS.MAX_EXTRAPOLATE_MS;
  const arrivals = await Promise.all(
    pages.map((page) =>
      page.evaluate(async (budget) => {
        const moves = window.__readVerificationTrace().events.filter((e) => e.type === 'state');
        const fall = moves.findLastIndex((e) => e.vy < 0);
        const landing = fall < 0 ? null : moves.slice(fall + 1).find((e) => e.vy === 0);
        if (!landing || moves.at(-1).vy !== 0 || !window.__MAP_STUDIO__.player.grounded) return null;
        const ageMs = Math.round(performance.now() - landing.at);
        if (ageMs < budget) await new Promise((resolve) => setTimeout(resolve, budget - ageMs));
        return ageMs;
      }, playbackMs)
    )
  );
  console.log('Landing packet age at jump check (ms):', arrivals);
  const jumps = await read('jump');
  check(
    'Ordinary jumping peers send signed vertical speed and land on the original surface',
    jumps.every(
      (x, i) =>
        arrivals[i] !== null &&
        x.maxStep < 1.8 &&
        x.ownRise > 0.35 &&
        x.peerRise > 0.25 &&
        x.lowestPeer >= x.floorY - HERMITE_DEFAULTS.FLOOR_TOLERANCE_M - 1e-6 &&
        x.maxVy > 0 &&
        x.minVy < 0 &&
        x.lastVy === 0 &&
        Math.abs(x.finalY - x.finalPeerY) < 0.12
    )
  );
  await watch();
  await toggle(true);
  await sleep(3200);
  const rises = await read('lift');
  check(
    'Both players rise smoothly through the same plaza updraft, including a weak network',
    rises[1].lag === 40 &&
      rises.every(
        (x) => x.count > 30 && x.lifted > 20 && x.ownRise > 15 && x.peerRise > 15 && x.maxVy > 15 && x.maxStep < 1.8
      )
  );
  if (process.env.VERIFY_ARTIFACTS) {
    await pageB.screenshot({ path: path.join(process.env.VERIFY_ARTIFACTS, 'air-lift.png') });
  }
  await watch();
  await toggle(false);
  await Promise.all(
    pages.map((page) =>
      page.waitForFunction(() => window.__MAP_STUDIO__.player.grounded, undefined, { timeout: 30000 })
    )
  );
  await sleep(950);
  const falls = await read('landing');
  check(
    'After the updraft ends both peers return to the same ground without a second teleport',
    falls.every(
      (x, i) =>
        x.minVy < -3 &&
        x.lastVy === 0 &&
        x.maxStep < 1.8 &&
        Math.abs(x.finalY - jumps[i].finalY) < 0.12 &&
        Math.abs(x.finalY - x.finalPeerY) < 0.12
    )
  );
}
