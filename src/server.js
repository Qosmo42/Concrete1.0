import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { createMqttBroker } from './mqtt-broker.js';
import { ZigbeeBridge } from './zigbee-bridge.js';
import { AutomationEngine } from './automation-engine.js';
import { startSimulator } from './simulator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SETTINGS_PATH = path.join(ROOT_DIR, 'config', 'settings.json');
const AUTOMATIONS_PATH = path.join(ROOT_DIR, 'config', 'automations.json');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

export async function startController({
  simulate = false,
  settingsOverride = {},
  automationsOverride = null,
  persistChanges = true,
} = {}) {
  const settings = {
    mqttPort: 1883,
    mqttHost: '127.0.0.1',
    httpPort: 3000,
    zigbee2mqttTopic: 'zigbee2mqtt',
    zigbee2mqttFrontendUrl: 'http://localhost:8080',
    location: { name: 'London, UK', latitude: 51.5074, longitude: -0.1278 },
    ...readJson(SETTINGS_PATH, {}),
    ...settingsOverride,
  };

  let rules = automationsOverride ?? readJson(AUTOMATIONS_PATH, []);

  // 1. Start embedded local MQTT broker
  const broker = await createMqttBroker({
    host: settings.mqttHost,
    port: settings.mqttPort,
  });
  const mqttUrl = `mqtt://${broker.host}:${broker.port}`;

  // 2. Connect Zigbee2MQTT bridge
  const bridge = new ZigbeeBridge({
    mqttUrl,
    baseTopic: settings.zigbee2mqttTopic,
  });
  await bridge.connect();

  // 3. Start offline automation engine
  const engine = new AutomationEngine({
    bridge,
    rules,
    location: settings.location,
  });
  engine.start();

  // 4. Optional simulator for testing without hardware
  const simulator = simulate
    ? startSimulator({ mqttUrl, baseTopic: settings.zigbee2mqttTopic })
    : null;

  // 5. Express HTTP + WebSocket dashboard server
  const app = express();
  app.use(express.json());
  app.use(express.static(PUBLIC_DIR));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server });

  const buildSnapshot = () => ({
    type: 'snapshot',
    simulate,
    settings,
    bridge: bridge.getBridgeSummary(),
    sun: engine.getSunStatus(),
    devices: bridge.getDevicesSnapshot(),
    automations: engine.rules,
    logs: engine.getLogs(),
  });

  const broadcast = (message) => {
    const payload = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === 1) client.send(payload);
    }
  };

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify(buildSnapshot()));
  });

  bridge.on('bridge', (summary) => broadcast({ type: 'bridge', bridge: summary }));
  bridge.on('devices', (devices) => broadcast({ type: 'devices', devices }));
  bridge.on('device_state', (update) =>
    broadcast({ type: 'device_state', ...update, devices: bridge.getDevicesSnapshot() })
  );
  engine.on('log', (entry) => broadcast({ type: 'log', entry }));
  engine.on('rules_updated', (updated) => broadcast({ type: 'automations', automations: updated }));

  // REST API routes
  app.get('/api/status', (_req, res) => res.json(buildSnapshot()));

  app.post('/api/devices/:name/set', (req, res) => {
    const name = req.params.name;
    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ error: 'JSON payload required' });
    }
    bridge.setDeviceState(name, payload);
    res.json({ ok: true, device: name, payload });
  });

  app.post('/api/permit-join', (req, res) => {
    const seconds = Math.min(254, Math.max(0, Number(req.body?.seconds ?? 120)));
    const router = req.body?.device || null;
    bridge.permitJoin(seconds, router);
    res.json({ ok: true, seconds, device: router });
  });

  app.post('/api/devices/rename', (req, res) => {
    const { from, to } = req.body || {};
    if (!from || !to) return res.status(400).json({ error: 'Both "from" and "to" are required' });
    bridge.renameDevice(from, to);
    res.json({ ok: true, from, to });
  });

  app.get('/api/automations', (_req, res) => res.json(engine.rules));

  app.post('/api/automations', (req, res) => {
    const body = req.body || {};
    if (!body.name || !body.type) {
      return res.status(400).json({ error: 'Automation "name" and "type" are required' });
    }
    const rule = {
      id: body.id || `rule-${Date.now()}`,
      enabled: body.enabled !== false,
      ...body,
    };
    rules = [...engine.rules.filter((r) => r.id !== rule.id), rule];
    engine.setRules(rules);
    if (persistChanges) writeJson(AUTOMATIONS_PATH, rules);
    res.status(201).json(rule);
  });

  app.put('/api/automations/:id', (req, res) => {
    const id = req.params.id;
    const existing = engine.rules.find((r) => r.id === id);
    if (!existing) return res.status(404).json({ error: 'Automation not found' });
    const updated = { ...existing, ...req.body, id };
    rules = engine.rules.map((r) => (r.id === id ? updated : r));
    engine.setRules(rules);
    if (persistChanges) writeJson(AUTOMATIONS_PATH, rules);
    res.json(updated);
  });

  app.delete('/api/automations/:id', (req, res) => {
    const id = req.params.id;
    rules = engine.rules.filter((r) => r.id !== id);
    engine.setRules(rules);
    if (persistChanges) writeJson(AUTOMATIONS_PATH, rules);
    res.json({ ok: true, id });
  });

  app.put('/api/settings/location', (req, res) => {
    const { name, latitude, longitude } = req.body || {};
    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      return res.status(400).json({ error: 'Valid numeric latitude and longitude required' });
    }
    settings.location = { name: name || 'Custom', latitude, longitude };
    engine.setLocation(settings.location);
    if (persistChanges) writeJson(SETTINGS_PATH, settings);
    broadcast({ type: 'sun', sun: engine.getSunStatus(), location: settings.location });
    res.json({ ok: true, location: settings.location, sun: engine.getSunStatus() });
  });

  // Simulation test helpers (only active when started with --simulate)
  app.post('/api/simulate/motion', (req, res) => {
    if (!simulator) return res.status(404).json({ error: 'Simulator mode not enabled' });
    const { device = 'hallway_pir', occupancy = true, illumination = 'dim' } = req.body || {};
    simulator.triggerMotion(device, occupancy, illumination);
    res.json({ ok: true, device, occupancy, illumination });
  });

  app.post('/api/simulate/power', (req, res) => {
    if (!simulator) return res.status(404).json({ error: 'Simulator mode not enabled' });
    const { device = 'desk_plug', watts = 2 } = req.body || {};
    simulator.setPower(device, Number(watts));
    res.json({ ok: true, device, watts: Number(watts) });
  });

  await new Promise((resolve) => server.listen(settings.httpPort, '127.0.0.1', resolve));
  const httpPort = server.address().port;

  return {
    broker,
    bridge,
    engine,
    simulator,
    server,
    httpPort,
    mqttPort: broker.port,
    close: async () => {
      engine.stop();
      if (simulator) await simulator.close();
      await bridge.close();
      wss.close();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      await broker.close();
    },
  };
}

// Run directly when executed via `node src/server.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const simulate = process.argv.includes('--simulate');
  startController({ simulate })
    .then(({ httpPort, mqttPort }) => {
      console.log('');
      console.log('======================================================');
      console.log('  Sonoff Zigbee Local Automation Controller Running');
      console.log('======================================================');
      console.log(`  Local MQTT Broker : mqtt://127.0.0.1:${mqttPort}`);
      console.log(`  Local Dashboard   : http://localhost:${httpPort}`);
      console.log(`  Zigbee2MQTT UI    : http://localhost:8080 (when Z2M is running)`);
      console.log(`  Mode              : ${simulate ? 'SIMULATOR (virtual Sonoff devices)' : 'LIVE (waiting for Zigbee2MQTT)'}`);
      console.log('======================================================');
      console.log('');
    })
    .catch((err) => {
      console.error('Failed to start controller:', err);
      process.exit(1);
    });
}
