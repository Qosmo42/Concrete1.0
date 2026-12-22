import EventEmitter from 'node:events';
import mqtt from 'mqtt';

/**
 * Classifies a Zigbee2MQTT device entry into a UI/automation category
 * (pir, light, plug, coordinator, router, other).
 */
export function classifyDevice(device) {
  if (!device) return 'other';
  if (device.type === 'Coordinator') return 'coordinator';

  const model = `${device.model_id || ''} ${device.definition?.model || ''}`.toUpperCase();
  const desc = `${device.definition?.description || ''}`.toLowerCase();
  const exposes = flattenExposes(device.definition?.exposes || []);
  const propNames = new Set(exposes.map((e) => e.property || e.name));

  if (
    propNames.has('occupancy') ||
    model.includes('SNZB-03') ||
    desc.includes('motion') ||
    desc.includes('pir') ||
    desc.includes('presence')
  ) {
    return 'pir';
  }

  if (
    exposes.some((e) => e.type === 'light') ||
    propNames.has('brightness') ||
    propNames.has('color_temp') ||
    model.includes('ZBMINI') ||
    desc.includes('bulb') ||
    desc.includes('light') ||
    desc.includes('lamp')
  ) {
    return 'light';
  }

  if (
    exposes.some((e) => e.type === 'switch') ||
    model.includes('S26') ||
    model.includes('S31') ||
    model.includes('S40') ||
    model.includes('S60') ||
    desc.includes('plug') ||
    desc.includes('socket') ||
    desc.includes('outlet')
  ) {
    return 'plug';
  }

  return device.type === 'Router' ? 'router' : 'other';
}

function flattenExposes(list, acc = []) {
  for (const item of list) {
    if (!item) continue;
    acc.push(item);
    if (Array.isArray(item.features)) {
      flattenExposes(item.features, acc);
    }
  }
  return acc;
}

/**
 * Bridges local Zigbee2MQTT topics over MQTT into clean JS state & events.
 */
export class ZigbeeBridge extends EventEmitter {
  constructor({ mqttUrl, baseTopic = 'zigbee2mqtt' }) {
    super();
    this.mqttUrl = mqttUrl;
    this.baseTopic = baseTopic;
    this.client = null;
    this.bridgeState = 'offline';
    this.bridgeInfo = {};
    this.permitJoinActive = false;
    this.permitJoinRemaining = 0;
    this.permitJoinTimer = null;
    this.devices = new Map(); // friendly_name -> device metadata
    this.states = new Map();  // friendly_name -> latest state payload
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.client = mqtt.connect(this.mqttUrl, {
        clientId: `sonoff-local-controller-${process.pid}`,
        reconnectPeriod: 2000,
      });

      this.client.once('connect', () => {
        this.client.subscribe(`${this.baseTopic}/#`, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });

      this.client.on('error', (err) => {
        this.emit('error', err);
      });

      this.client.on('message', (topic, buffer) => {
        this.#handleMessage(topic, buffer.toString('utf8'));
      });
    });
  }

  #handleMessage(topic, raw) {
    const prefix = `${this.baseTopic}/`;
    if (!topic.startsWith(prefix)) return;
    const subtopic = topic.slice(prefix.length);

    if (subtopic === 'bridge/state') {
      let state = raw;
      try {
        const parsed = JSON.parse(raw);
        state = parsed.state || raw;
      } catch {
        // plain string 'online' / 'offline'
      }
      this.bridgeState = state;
      this.emit('bridge', this.getBridgeSummary());
      return;
    }

    if (subtopic === 'bridge/info') {
      try {
        this.bridgeInfo = JSON.parse(raw);
        if (typeof this.bridgeInfo.permit_join === 'boolean') {
          this.permitJoinActive = this.bridgeInfo.permit_join;
        }
        if (typeof this.bridgeInfo.permit_join_end === 'number') {
          const secs = Math.max(0, Math.round((this.bridgeInfo.permit_join_end - Date.now()) / 1000));
          this.permitJoinRemaining = this.permitJoinActive ? secs : 0;
          this.#syncPermitCountdown();
        }
        this.emit('bridge', this.getBridgeSummary());
      } catch {
        // ignore malformed json
      }
      return;
    }

    if (subtopic === 'bridge/devices') {
      try {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const next = new Map();
          for (const d of list) {
            const name = d.friendly_name || d.ieee_address;
            next.set(name, {
              friendlyName: name,
              ieeeAddress: d.ieee_address,
              type: d.type || 'Unknown',
              model: d.definition?.model || d.model_id || 'Unknown',
              vendor: d.definition?.vendor || d.manufacturer || 'Unknown',
              description: d.definition?.description || '',
              powerSource: d.power_source || (d.type === 'Router' ? 'Mains' : 'Battery'),
              category: classifyDevice(d),
              supported: d.supported !== false,
            });
          }
          this.devices = next;
          this.emit('devices', this.getDevicesSnapshot());
        }
      } catch {
        // ignore malformed json
      }
      return;
    }

    if (subtopic.startsWith('bridge/')) {
      return;
    }

    // Ignore /set, /get, /availability suffixes for state updates
    if (subtopic.endsWith('/set') || subtopic.endsWith('/get') || subtopic.endsWith('/availability')) {
      return;
    }

    try {
      const payload = JSON.parse(raw);
      if (payload && typeof payload === 'object') {
        const prev = this.states.get(subtopic) || {};
        const merged = { ...prev, ...payload, _updatedAt: new Date().toISOString() };
        this.states.set(subtopic, merged);
        this.emit('device_state', {
          friendlyName: subtopic,
          prevState: prev,
          state: merged,
          delta: payload,
        });
      }
    } catch {
      // non-JSON device topic
    }
  }

  getBridgeSummary() {
    return {
      state: this.bridgeState,
      permitJoin: this.permitJoinActive,
      permitJoinRemaining: this.permitJoinRemaining,
      coordinator: this.bridgeInfo.coordinator || null,
      network: this.bridgeInfo.network || null,
      version: this.bridgeInfo.version || null,
    };
  }

  getDevicesSnapshot() {
    const out = [];
    for (const [name, meta] of this.devices.entries()) {
      out.push({
        ...meta,
        state: this.states.get(name) || {},
      });
    }
    return out;
  }

  setDeviceState(friendlyName, payload) {
    if (!this.client) return;
    const topic = `${this.baseTopic}/${friendlyName}/set`;
    this.client.publish(topic, JSON.stringify(payload));
  }

  #syncPermitCountdown() {
    if (this.permitJoinTimer) {
      clearInterval(this.permitJoinTimer);
      this.permitJoinTimer = null;
    }
    if (this.permitJoinActive && this.permitJoinRemaining > 0) {
      this.permitJoinTimer = setInterval(() => {
        this.permitJoinRemaining = Math.max(0, this.permitJoinRemaining - 1);
        if (this.permitJoinRemaining === 0) {
          this.permitJoinActive = false;
          clearInterval(this.permitJoinTimer);
          this.permitJoinTimer = null;
        }
        this.emit('bridge', this.getBridgeSummary());
      }, 1000);
    }
  }

  permitJoin(seconds = 120, device = null) {
    if (!this.client) return;
    const duration = Math.min(254, Math.max(0, Math.round(Number(seconds) || 0)));
    const enable = duration > 0;
    // Zigbee2MQTT 2.x schema: { time: <0..254>, device?: <friendly_name> } (no 'value' key)
    const body = enable
      ? { time: duration, ...(device ? { device } : {}) }
      : { time: 0 };
    this.client.publish(`${this.baseTopic}/bridge/request/permit_join`, JSON.stringify(body));

    this.permitJoinActive = enable;
    this.permitJoinRemaining = duration;
    this.#syncPermitCountdown();
    this.emit('bridge', this.getBridgeSummary());
  }

  renameDevice(from, to) {
    if (!this.client) return;
    this.client.publish(
      `${this.baseTopic}/bridge/request/device/rename`,
      JSON.stringify({ from, to })
    );
  }

  removeDevice(id, force = false) {
    if (!this.client) return;
    this.client.publish(
      `${this.baseTopic}/bridge/request/device/remove`,
      JSON.stringify({ id, force })
    );
  }

  async close() {
    if (this.permitJoinTimer) clearInterval(this.permitJoinTimer);
    if (!this.client) return;
    await new Promise((resolve) => this.client.end(false, {}, resolve));
  }
}
