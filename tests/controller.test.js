import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyDevice } from '../src/zigbee-bridge.js';
import { resolveTimeSpec, isNightTime, AutomationEngine } from '../src/automation-engine.js';
import { startController } from '../src/server.js';
import EventEmitter from 'node:events';

test('classifyDevice identifies Sonoff PIR, lights, plugs, and coordinator', () => {
  assert.equal(classifyDevice({ type: 'Coordinator' }), 'coordinator');
  assert.equal(classifyDevice({ type: 'EndDevice', model_id: 'SNZB-03P' }), 'pir');
  assert.equal(classifyDevice({ type: 'EndDevice', model_id: 'ZBMINI-L2' }), 'light');
  assert.equal(classifyDevice({ type: 'Router', model_id: 'S26R2ZB' }), 'plug');
  assert.equal(
    classifyDevice({
      type: 'Router',
      definition: { exposes: [{ type: 'light', features: [{ property: 'brightness' }] }] },
    }),
    'light'
  );
});

test('resolveTimeSpec and isNightTime compute offline sun times accurately', () => {
  const london = { latitude: 51.5074, longitude: -0.1278 };
  const noon = new Date('2026-06-21T12:00:00Z');
  const midnight = new Date('2026-06-21T00:00:00Z');

  assert.equal(resolveTimeSpec('23:05', noon, london), '23:05');
  assert.match(resolveTimeSpec('sunset-15', noon, london), /^\d{2}:\d{2}$/);
  assert.equal(isNightTime(noon, london), false);
  assert.equal(isNightTime(midnight, london), true);
});

test('AutomationEngine enforces night-only PIR lighting, auto-off, schedules, and idle power', async () => {
  const calls = [];
  const fakeBridge = new EventEmitter();
  fakeBridge.setDeviceState = (device, payload) => calls.push({ device, payload });

  const london = { latitude: 51.5074, longitude: -0.1278 };
  let currentNow = new Date('2026-06-21T12:00:00Z'); // Daytime in London

  const engine = new AutomationEngine({
    bridge: fakeBridge,
    location: london,
    nowFn: () => currentNow,
    rules: [
      {
        id: 'motion-1',
        name: 'Night Motion',
        type: 'motion_light',
        enabled: true,
        triggerDevice: 'hallway_pir',
        targetDevices: ['hallway_light'],
        onlyAtNight: true,
        offDelaySeconds: 1,
        brightness: 200,
      },
      {
        id: 'sched-1',
        name: 'Evening Plug',
        type: 'schedule',
        enabled: true,
        targetDevices: ['living_room_plug'],
        onTime: '12:00',
        offTime: '23:00',
      },
    ],
  });
  engine.start();

  try {
    // 1. Schedule should fire at 12:00
    assert.deepEqual(calls[0], { device: 'living_room_plug', payload: { state: 'ON' } });

    // 2. Motion during daytime should be ignored
    fakeBridge.emit('device_state', {
      friendlyName: 'hallway_pir',
      state: { occupancy: true },
      delta: { occupancy: true },
    });
    assert.equal(calls.length, 1);

    // 3. Switch to midnight -> motion should turn ON light
    currentNow = new Date('2026-06-21T00:00:00Z');
    fakeBridge.emit('device_state', {
      friendlyName: 'hallway_pir',
      state: { occupancy: true },
      delta: { occupancy: true },
    });
    assert.deepEqual(calls[1], {
      device: 'hallway_light',
      payload: { state: 'ON', brightness: 200 },
    });

    // 4. Clear motion -> auto-off after 1s
    fakeBridge.emit('device_state', {
      friendlyName: 'hallway_pir',
      state: { occupancy: false },
      delta: { occupancy: false },
    });
    await new Promise((r) => setTimeout(r, 1150));
    assert.deepEqual(calls[2], { device: 'hallway_light', payload: { state: 'OFF' } });
  } finally {
    engine.stop();
  }
});

test('End-to-end controller boots embedded MQTT broker, simulator, API, and dashboard', async () => {
  const ctrl = await startController({
    simulate: true,
    persistChanges: false,
    settingsOverride: { mqttPort: 0, httpPort: 0 },
    automationsOverride: [
      {
        id: 'sim-motion',
        name: 'Sim Motion',
        type: 'motion_light',
        enabled: true,
        triggerDevice: 'hallway_pir',
        targetDevices: ['hallway_light'],
        onlyAtNight: false,
        onlyWhenDim: true,
        offDelaySeconds: 2,
      },
    ],
  });

  try {
    // Wait briefly for simulator retained MQTT messages to arrive
    await new Promise((r) => setTimeout(r, 350));

    const baseUrl = `http://127.0.0.1:${ctrl.httpPort}`;

    // Verify HTML dashboard is served
    const htmlRes = await fetch(baseUrl);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /Sonoff Zigbee Local/);

    // Verify /api/status has simulated Sonoff devices
    const statusRes = await fetch(`${baseUrl}/api/status`);
    const status = await statusRes.json();
    assert.equal(status.bridge.state, 'online');
    assert.ok(status.devices.some((d) => d.friendlyName === 'hallway_pir'));
    assert.ok(status.devices.some((d) => d.friendlyName === 'hallway_light'));
    assert.ok(status.devices.some((d) => d.friendlyName === 'living_room_plug'));

    // Trigger simulated PIR motion -> verify hallway_light turns ON via MQTT automation!
    const motionRes = await fetch(`${baseUrl}/api/simulate/motion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device: 'hallway_pir', occupancy: true, illumination: 'dim' }),
    });
    assert.equal(motionRes.status, 200);

    await new Promise((r) => setTimeout(r, 200));
    const afterStatus = await (await fetch(`${baseUrl}/api/status`)).json();
    const light = afterStatus.devices.find((d) => d.friendlyName === 'hallway_light');
    assert.equal(light.state.state, 'ON');

    // Verify creating a new automation via REST API
    const createRes = await fetch(`${baseUrl}/api/automations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Plug Rule',
        type: 'schedule',
        targetDevices: ['living_room_plug'],
        onTime: '19:00',
        offTime: '22:00',
      }),
    });
    assert.equal(createRes.status, 201);
  } finally {
    await ctrl.close();
  }
});
