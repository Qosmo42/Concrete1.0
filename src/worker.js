import { LogBuffer, analyze } from './engine.js';
import { parseVehicleNames } from './vehicles.js';
let names = new Map();
let buffer,
  generation,
  timer,
  transmitted = 0,
  resetPending = false;
self.onmessage = ({ data: m }) => {
  if (m.type === 'names') {
    names = parseVehicleNames(m.entries);
    return;
  }
  if (m.reset || generation !== m.generation) {
    clearTimeout(timer);
    generation = m.generation;
    buffer = new LogBuffer();
    transmitted = 0;
    resetPending = true;
  }
  try {
    const block = Uint8Array.from(atob(m.data), (c) => c.charCodeAt(0));
    const lines = buffer.push(block, !m.more && !m.live);
    if (m.more || (!resetPending && transmitted === lines.length)) return;
    clearTimeout(timer);
    timer = setTimeout(
      () => {
        try {
          const events = analyze(lines, m.file, names);
          self.postMessage({
            generation,
            events,
            lines: lines.slice(transmitted),
            reset: resetPending,
            size: m.size,
          });
          transmitted = lines.length;
          resetPending = false;
        } catch (err) {
          self.postMessage({ generation, error: err.message + ' ' + err.stack });
        }
      },
      resetPending ? 0 : 45,
    );
  } catch (err) {
    self.postMessage({ generation, error: err.message });
  }
};
