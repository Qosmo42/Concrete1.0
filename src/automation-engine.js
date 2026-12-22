import EventEmitter from 'node:events';
import SunCalc from 'suncalc';

/**
 * Resolves a time specification like "23:00", "sunset-15", or "sunrise+10"
 * into "HH:MM" in local machine time for the given date and coordinates.
 */
export function resolveTimeSpec(spec, date, location) {
  if (!spec || typeof spec !== 'string') return null;
  const trimmed = spec.trim().toLowerCase();

  if (/^\d{1,2}:\d{2}$/.test(trimmed)) {
    const [h, m] = trimmed.split(':').map(Number);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  const sunMatch = trimmed.match(/^(sunrise|sunset)([+-]\d+)?$/);
  if (sunMatch) {
    const event = sunMatch[1];
    const offsetMin = sunMatch[2] ? Number(sunMatch[2]) : 0;
    const lat = location?.latitude ?? 51.5074;
    const lon = location?.longitude ?? -0.1278;
    const times = SunCalc.getTimes(date, lat, lon);
    const base = times[event];
    if (!base || Number.isNaN(base.getTime())) return null;
    const shifted = new Date(base.getTime() + offsetMin * 60_000);
    return `${String(shifted.getHours()).padStart(2, '0')}:${String(shifted.getMinutes()).padStart(2, '0')}`;
  }

  return null;
}

/**
 * Returns true if the sun is currently below the horizon at the configured location.
 */
export function isNightTime(date, location) {
  const lat = location?.latitude ?? 51.5074;
  const lon = location?.longitude ?? -0.1278;
  const pos = SunCalc.getPosition(date, lat, lon);
  return pos.altitude < 0;
}

/**
 * Evaluates local PIR motion-light, scheduled plug, and idle-power automations
 * completely offline without cloud dependencies.
 */
export class AutomationEngine extends EventEmitter {
  constructor({ bridge, rules = [], location, nowFn = () => new Date() }) {
    super();
    this.bridge = bridge;
    this.rules = rules;
    this.location = location;
    this.nowFn = nowFn;
    this.offTimers = new Map();       // ruleId -> Timeout
    this.idleTimers = new Map();      // ruleId -> Timeout
    this.lastScheduleRun = new Map(); // `${ruleId}:${action}` -> "YYYY-MM-DD HH:MM"
    this.logs = [];
    this.scheduleInterval = null;
  }

  #boundOnDeviceState = (event) => {
    this.#onDeviceState(event);
  };

  start() {
    this.bridge.on('device_state', this.#boundOnDeviceState);
    this.scheduleInterval = setInterval(() => this.tickSchedules(), 15_000);
    this.tickSchedules();
  }

  stop() {
    this.bridge.off('device_state', this.#boundOnDeviceState);
    if (this.scheduleInterval) {
      clearInterval(this.scheduleInterval);
      this.scheduleInterval = null;
    }
    for (const timer of this.offTimers.values()) clearTimeout(timer);
    for (const timer of this.idleTimers.values()) clearTimeout(timer);
    this.offTimers.clear();
    this.idleTimers.clear();
  }

  setRules(nextRules) {
    // Cancel active timers for deleted or disabled rules
    const nextIds = new Set(nextRules.filter((r) => r.enabled).map((r) => r.id));
    for (const [id, timer] of this.offTimers.entries()) {
      if (!nextIds.has(id)) {
        clearTimeout(timer);
        this.offTimers.delete(id);
      }
    }
    for (const [id, timer] of this.idleTimers.entries()) {
      if (!nextIds.has(id)) {
        clearTimeout(timer);
        this.idleTimers.delete(id);
      }
    }
    this.rules = nextRules;
    this.emit('rules_updated', this.rules);
  }

  setLocation(location) {
    this.location = location;
  }

  getSunStatus() {
    const now = this.nowFn();
    const lat = this.location?.latitude ?? 51.5074;
    const lon = this.location?.longitude ?? -0.1278;
    const times = SunCalc.getTimes(now, lat, lon);
    return {
      isNight: isNightTime(now, this.location),
      sunrise: resolveTimeSpec('sunrise', now, this.location),
      sunset: resolveTimeSpec('sunset', now, this.location),
      sunriseIso: times.sunrise?.toISOString() || null,
      sunsetIso: times.sunset?.toISOString() || null,
    };
  }

  getLogs() {
    return this.logs;
  }

  #log(level, ruleName, message) {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: this.nowFn().toISOString(),
      level,
      ruleName,
      message,
    };
    this.logs.unshift(entry);
    if (this.logs.length > 100) this.logs.pop();
    this.emit('log', entry);
  }

  #onDeviceState({ friendlyName, state, delta }) {
    for (const rule of this.rules) {
      if (!rule.enabled) continue;

      if (rule.type === 'motion_light' && rule.triggerDevice === friendlyName) {
        this.#handleMotionRule(rule, state, delta);
      } else if (rule.type === 'idle_power_off' && rule.triggerDevice === friendlyName) {
        this.#handleIdlePowerRule(rule, state);
      }
    }
  }

  #handleMotionRule(rule, state, delta) {
    if (typeof delta.occupancy !== 'boolean' && typeof state.occupancy !== 'boolean') return;
    const occupied = state.occupancy === true;

    if (occupied) {
      // Cancel any pending auto-off countdown (acts like Home Assistant mode: restart)
      if (this.offTimers.has(rule.id)) {
        clearTimeout(this.offTimers.get(rule.id));
        this.offTimers.delete(rule.id);
      }

      const now = this.nowFn();
      if (rule.onlyAtNight && !isNightTime(now, this.location)) {
        this.#log('info', rule.name, `Motion on ${rule.triggerDevice} ignored (daytime).`);
        return;
      }

      if (rule.onlyWhenDim) {
        const isDim =
          state.illumination === 'dim' ||
          (typeof state.illuminance_lux === 'number' && state.illuminance_lux < (rule.maxLux ?? 40)) ||
          (typeof state.illuminance === 'number' && state.illuminance < (rule.maxLux ?? 40));
        if (!isDim) {
          this.#log('info', rule.name, `Motion on ${rule.triggerDevice} ignored (room is bright).`);
          return;
        }
      }

      const payload = { state: 'ON' };
      if (typeof rule.brightness === 'number' && rule.brightness > 0) {
        payload.brightness = Math.min(254, Math.max(1, rule.brightness));
      }

      for (const target of rule.targetDevices || []) {
        this.bridge.setDeviceState(target, payload);
      }
      this.#log('action', rule.name, `Motion detected on ${rule.triggerDevice} → turned ON ${(rule.targetDevices || []).join(', ')}.`);
    } else if (delta.occupancy === false) {
      const delaySec = Math.max(1, Number(rule.offDelaySeconds ?? 180));
      if (this.offTimers.has(rule.id)) clearTimeout(this.offTimers.get(rule.id));

      this.#log('info', rule.name, `Motion cleared on ${rule.triggerDevice} → turning OFF in ${delaySec}s.`);
      const timer = setTimeout(() => {
        this.offTimers.delete(rule.id);
        for (const target of rule.targetDevices || []) {
          this.bridge.setDeviceState(target, { state: 'OFF' });
        }
        this.#log('action', rule.name, `Inactivity timeout (${delaySec}s) → turned OFF ${(rule.targetDevices || []).join(', ')}.`);
      }, delaySec * 1000);
      this.offTimers.set(rule.id, timer);
    }
  }

  #handleIdlePowerRule(rule, state) {
    const isOn = String(state.state || '').toUpperCase() === 'ON';
    const power = typeof state.power === 'number' ? state.power : null;
    if (!isOn || power === null) {
      if (this.idleTimers.has(rule.id)) {
        clearTimeout(this.idleTimers.get(rule.id));
        this.idleTimers.delete(rule.id);
      }
      return;
    }

    const threshold = Number(rule.thresholdWatts ?? 5);
    const delaySec = Math.max(5, Number(rule.delaySeconds ?? 900));

    if (power < threshold) {
      if (!this.idleTimers.has(rule.id)) {
        this.#log('info', rule.name, `${rule.triggerDevice} power dropped to ${power}W (<${threshold}W) → shutting off in ${delaySec}s.`);
        const timer = setTimeout(() => {
          this.idleTimers.delete(rule.id);
          for (const target of rule.targetDevices || [rule.triggerDevice]) {
            this.bridge.setDeviceState(target, { state: 'OFF' });
          }
          this.#log('action', rule.name, `Idle power timeout → turned OFF ${(rule.targetDevices || [rule.triggerDevice]).join(', ')}.`);
        }, delaySec * 1000);
        this.idleTimers.set(rule.id, timer);
      }
    } else if (this.idleTimers.has(rule.id)) {
      clearTimeout(this.idleTimers.get(rule.id));
      this.idleTimers.delete(rule.id);
      this.#log('info', rule.name, `${rule.triggerDevice} power rose to ${power}W → cancelled idle auto-off.`);
    }
  }

  tickSchedules() {
    const now = this.nowFn();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const dayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${hhmm}`;

    for (const rule of this.rules) {
      if (!rule.enabled || rule.type !== 'schedule') continue;

      const onTarget = resolveTimeSpec(rule.onTime, now, this.location);
      const offTarget = resolveTimeSpec(rule.offTime, now, this.location);

      if (onTarget && onTarget === hhmm && this.lastScheduleRun.get(`${rule.id}:ON`) !== dayKey) {
        this.lastScheduleRun.set(`${rule.id}:ON`, dayKey);
        for (const target of rule.targetDevices || []) {
          this.bridge.setDeviceState(target, { state: 'ON' });
        }
        this.#log('action', rule.name, `Schedule (${rule.onTime} → ${hhmm}) → turned ON ${(rule.targetDevices || []).join(', ')}.`);
      }

      if (offTarget && offTarget === hhmm && this.lastScheduleRun.get(`${rule.id}:OFF`) !== dayKey) {
        this.lastScheduleRun.set(`${rule.id}:OFF`, dayKey);
        for (const target of rule.targetDevices || []) {
          this.bridge.setDeviceState(target, { state: 'OFF' });
        }
        this.#log('action', rule.name, `Schedule (${rule.offTime} → ${hhmm}) → turned OFF ${(rule.targetDevices || []).join(', ')}.`);
      }
    }
  }
}
