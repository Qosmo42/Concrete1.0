import os from 'os';
import si from 'systeminformation';
import type { SystemStats } from '../src/types';
import { APP_MODE } from './config';

let demoPhase = 0;
let lastDemoStats: SystemStats = {
  timestamp: Date.now(),
  cpuLoad: 24.6,
  cpuTemp: 52,
  cpuCores: 12,
  ramUsedGb: 10.4,
  ramTotalGb: 32,
  ramPercent: 32.5,
  diskUsedGb: 248.6,
  diskTotalGb: 512,
  diskPercent: 48.6,
  batteryPercent: 86,
  batteryCharging: true,
  netDownMbps: 18.4,
  netUpMbps: 4.2,
  uptimeSeconds: 18_420,
  hostname: 'STARK-WIN11',
  platform: 'Windows 11 Pro (DEMO)',
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function getDemoStats(): SystemStats {
  demoPhase += 0.35;
  const cpuLoad = clamp(
    26 + Math.sin(demoPhase) * 9 + Math.cos(demoPhase * 0.45) * 6 + (Math.random() - 0.5) * 4,
    8,
    78
  );
  const ramUsedGb = clamp(10.6 + Math.sin(demoPhase * 0.18) * 1.1 + (Math.random() - 0.5) * 0.25, 7.2, 22);
  const ramTotalGb = 32;
  const netDownMbps = clamp(12 + Math.abs(Math.sin(demoPhase * 0.9)) * 28 + (Math.random() - 0.5) * 6, 0.4, 96);
  const netUpMbps = clamp(2.1 + Math.abs(Math.cos(demoPhase * 0.7)) * 7.5 + (Math.random() - 0.5) * 1.8, 0.2, 24);
  const cpuTemp = Math.round(46 + cpuLoad * 0.34);

  lastDemoStats = {
    timestamp: Date.now(),
    cpuLoad: Math.round(cpuLoad * 10) / 10,
    cpuTemp,
    cpuCores: 12,
    ramUsedGb: Math.round(ramUsedGb * 10) / 10,
    ramTotalGb,
    ramPercent: Math.round((ramUsedGb / ramTotalGb) * 1000) / 10,
    diskUsedGb: 248.6,
    diskTotalGb: 512,
    diskPercent: 48.6,
    batteryPercent: 86,
    batteryCharging: true,
    netDownMbps: Math.round(netDownMbps * 10) / 10,
    netUpMbps: Math.round(netUpMbps * 10) / 10,
    uptimeSeconds: Math.round(lastDemoStats.uptimeSeconds + 2.5),
    hostname: 'STARK-WIN11',
    platform: 'Windows 11 Pro (DEMO)',
  };
  return lastDemoStats;
}

export async function collectSystemStats(): Promise<SystemStats> {
  if (APP_MODE === 'DEMO') {
    return getDemoStats();
  }

  try {
    const [load, mem, fsList, battery, netStats, temp, cpuInfo] = await Promise.all([
      si.currentLoad(),
      si.mem(),
      si.fsSize(),
      si.battery().catch(() => null),
      si.networkStats().catch(() => []),
      si.cpuTemperature().catch(() => null),
      si.cpu().catch(() => null),
    ]);

    const mainDisk = fsList.find((d) => d.mount === 'C:' || d.mount === '/') || fsList[0];
    const diskUsedGb = mainDisk ? mainDisk.used / 1024 ** 3 : 0;
    const diskTotalGb = mainDisk ? mainDisk.size / 1024 ** 3 : 0;
    const diskPercent = mainDisk ? mainDisk.use : 0;

    const netDownBytes = Array.isArray(netStats)
      ? netStats.reduce((sum, n) => sum + (n.rx_sec || 0), 0)
      : 0;
    const netUpBytes = Array.isArray(netStats)
      ? netStats.reduce((sum, n) => sum + (n.tx_sec || 0), 0)
      : 0;

    const ramUsedGb = mem.active / 1024 ** 3;
    const ramTotalGb = mem.total / 1024 ** 3;
    const bat = Array.isArray(battery) ? battery[0] : battery;

    return {
      timestamp: Date.now(),
      cpuLoad: Math.round((load.currentLoad || 0) * 10) / 10,
      cpuTemp: temp && typeof temp.main === 'number' && temp.main > 0 ? Math.round(temp.main) : null,
      cpuCores: cpuInfo?.cores || os.cpus().length || 1,
      ramUsedGb: Math.round(ramUsedGb * 10) / 10,
      ramTotalGb: Math.round(ramTotalGb * 10) / 10,
      ramPercent: ramTotalGb > 0 ? Math.round((ramUsedGb / ramTotalGb) * 1000) / 10 : 0,
      diskUsedGb: Math.round(diskUsedGb * 10) / 10,
      diskTotalGb: Math.round(diskTotalGb * 10) / 10,
      diskPercent: Math.round((diskPercent || 0) * 10) / 10,
      batteryPercent:
        bat && typeof bat.percent === 'number' ? Math.round(bat.percent) : null,
      batteryCharging: Boolean(bat?.isCharging || bat?.acConnected),
      netDownMbps: Math.round(((netDownBytes * 8) / 1_000_000) * 100) / 100,
      netUpMbps: Math.round(((netUpBytes * 8) / 1_000_000) * 100) / 100,
      uptimeSeconds: Math.round(os.uptime()),
      hostname: os.hostname(),
      platform: `${os.type()} ${os.release()}`,
    };
  } catch {
    return getDemoStats();
  }
}
