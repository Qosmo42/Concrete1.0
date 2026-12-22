import mqtt from 'mqtt';

/**
 * Optional local Zigbee2MQTT simulator (`npm run simulate`).
 * Publishes realistic Sonoff coordinator, smart plugs, lights, and PIR motion sensors
 * over the embedded MQTT broker so you can test automations and UI before pairing hardware.
 */
export function startSimulator({ mqttUrl, baseTopic = 'zigbee2mqtt' }) {
  const client = mqtt.connect(mqttUrl, { clientId: `sonoff-sim-${process.pid}` });

  const virtualDevices = [
    {
      ieee_address: '0x00124b0024c00001',
      friendly_name: 'Coordinator',
      type: 'Coordinator',
      model_id: 'ZBDongle-P',
      manufacturer: 'SONOFF',
      power_source: 'Mains (single phase)',
      supported: true,
    },
    {
      ieee_address: '0x00124b0024c10002',
      friendly_name: 'living_room_plug',
      type: 'Router',
      model_id: 'S26R2ZB',
      manufacturer: 'SONOFF',
      power_source: 'Mains (single phase)',
      supported: true,
      definition: {
        model: 'S26R2ZB',
        vendor: 'SONOFF',
        description: 'Zigbee smart plug (Router)',
        exposes: [{ type: 'switch', features: [{ property: 'state', type: 'binary' }] }],
      },
    },
    {
      ieee_address: '0x00124b0024c10003',
      friendly_name: 'desk_plug',
      type: 'Router',
      model_id: 'S60ZBTPF',
      manufacturer: 'SONOFF',
      power_source: 'Mains (single phase)',
      supported: true,
      definition: {
        model: 'S60ZBTPF',
        vendor: 'SONOFF',
        description: 'Zigbee smart plug with power monitoring (Router)',
        exposes: [
          { type: 'switch', features: [{ property: 'state', type: 'binary' }] },
          { property: 'power', type: 'numeric', unit: 'W' },
        ],
      },
    },
    {
      ieee_address: '0x00124b0024c10004',
      friendly_name: 'hallway_light',
      type: 'Router',
      model_id: 'ZBMINIR2',
      manufacturer: 'SONOFF',
      power_source: 'Mains (single phase)',
      supported: true,
      definition: {
        model: 'ZBMINIR2',
        vendor: 'SONOFF',
        description: 'Zigbee smart light switch / bulb',
        exposes: [
          {
            type: 'light',
            features: [
              { property: 'state', type: 'binary' },
              { property: 'brightness', type: 'numeric' },
            ],
          },
        ],
      },
    },
    {
      ieee_address: '0x00124b0024c10005',
      friendly_name: 'hallway_pir',
      type: 'EndDevice',
      model_id: 'SNZB-03P',
      manufacturer: 'SONOFF',
      power_source: 'Battery',
      supported: true,
      definition: {
        model: 'SNZB-03P',
        vendor: 'SONOFF',
        description: 'Zigbee PIR motion sensor with light detection',
        exposes: [
          { property: 'occupancy', type: 'binary' },
          { property: 'illumination', type: 'enum', values: ['dim', 'bright'] },
          { property: 'battery', type: 'numeric', unit: '%' },
        ],
      },
    },
  ];

  const deviceStates = {
    living_room_plug: { state: 'OFF', linkquality: 148 },
    desk_plug: { state: 'ON', power: 42, linkquality: 136 },
    hallway_light: { state: 'OFF', brightness: 220, linkquality: 152 },
    hallway_pir: { occupancy: false, illumination: 'dim', battery: 96, linkquality: 124 },
  };

  const publishAll = () => {
    client.publish(`${baseTopic}/bridge/state`, JSON.stringify({ state: 'online' }), { retain: true });
    client.publish(
      `${baseTopic}/bridge/info`,
      JSON.stringify({
        version: '2.x (Simulator)',
        permit_join: false,
        coordinator: { type: 'zStack3x0 (Simulated)', ieee_address: '0x00124b0024c00001' },
        network: { channel: 25, pan_id: 6754 },
      }),
      { retain: true }
    );
    client.publish(`${baseTopic}/bridge/devices`, JSON.stringify(virtualDevices), { retain: true });
    for (const [name, state] of Object.entries(deviceStates)) {
      client.publish(`${baseTopic}/${name}`, JSON.stringify(state), { retain: true });
    }
  };

  client.on('connect', () => {
    client.subscribe(`${baseTopic}/+/set`);
    client.subscribe(`${baseTopic}/bridge/request/#`);
    publishAll();
  });

  client.on('message', (topic, buf) => {
    const raw = buf.toString('utf8');
    const prefix = `${baseTopic}/`;
    if (!topic.startsWith(prefix)) return;
    const rest = topic.slice(prefix.length);

    if (rest.endsWith('/set')) {
      const name = rest.slice(0, -4);
      if (!deviceStates[name]) return;
      try {
        const cmd = JSON.parse(raw);
        if (cmd.state === 'TOGGLE') {
          cmd.state = deviceStates[name].state === 'ON' ? 'OFF' : 'ON';
        }
        deviceStates[name] = { ...deviceStates[name], ...cmd };
        if (name === 'desk_plug' && cmd.state === 'OFF') {
          deviceStates[name].power = 0;
        }
        client.publish(`${baseTopic}/${name}`, JSON.stringify(deviceStates[name]), { retain: true });
      } catch {
        // ignore invalid payload
      }
    }
  });

  return {
    triggerMotion(deviceName = 'hallway_pir', occupied = true, illumination = 'dim') {
      if (!deviceStates[deviceName]) return;
      deviceStates[deviceName] = { ...deviceStates[deviceName], occupancy: occupied, illumination };
      client.publish(`${baseTopic}/${deviceName}`, JSON.stringify(deviceStates[deviceName]), { retain: true });
    },
    setPower(deviceName = 'desk_plug', watts = 2) {
      if (!deviceStates[deviceName]) return;
      deviceStates[deviceName] = { ...deviceStates[deviceName], power: watts };
      client.publish(`${baseTopic}/${deviceName}`, JSON.stringify(deviceStates[deviceName]), { retain: true });
    },
    close: () => new Promise((resolve) => client.end(false, {}, resolve)),
  };
}
