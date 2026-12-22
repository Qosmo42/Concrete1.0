export const $ = (id) => document.getElementById(id);
export const show = (id, on) => { $(id).hidden = !on; };
export const text = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
export async function post(path, body) {
  const res = await fetch(path, { method: 'POST', body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
export const vaultId = () => location.pathname.split('/').pop();
export const fragment = () => location.hash.slice(1);
export const taz = (zat) => `${zat / 1e8} TAZ`;
export const clock = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
// The time, with the weekday and date when it is not today.
export function when(ms) {
  const d = new Date(ms);
  return d.toDateString() === new Date().toDateString() ? clock(ms) : `${d.toLocaleDateString('en-GB', { weekday: 'long', month: 'long', day: 'numeric' })}, ${clock(ms)}`;
}
// Days, hours, minutes, seconds.
export function countdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0'));
}
export function duration(ms) {
  const min = Math.round(ms / 60_000);
  for (const [size, name] of [[1440, 'day'], [60, 'hour']]) if (min >= size && min % size === 0) return `${min / size} ${name}${min === size ? '' : 's'}`;
  return `${min} minute${min === 1 ? '' : 's'}`;
}
// Sidebar buttons scroll instead of using links: a link would replace the secret after # in the address.
export function sidebar() {
  for (const b of document.querySelectorAll('[data-go]')) {
    b.onclick = () => {
      const target = $(b.dataset.go);
      (target.hidden ? $('top') : target).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      for (const other of document.querySelectorAll('[data-go]')) other.classList.toggle('on', other === b);
    };
  }
}
// ZIP 321 payment request: the memo is base64url without padding.
export function paymentUri({ address, zat, memo }) {
  let bin = '';
  for (const b of new TextEncoder().encode(memo)) bin += String.fromCharCode(b);
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `zcash:${address}?amount=${zat / 1e8}&memo=${b64}`;
}
export function copyButton(button, getValue) {
  const label = button.textContent;
  button.onclick = async () => {
    await navigator.clipboard.writeText(getValue());
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = label; }, 1500);
  };
}

const H = 220; // drawing height; the width follows the shape of the host
const MID = 130;
function canvas(host) {
  const shown = host.clientHeight || 300;
  return { W: (Math.max(320, host.clientWidth) * H) / shown, px: H / shown };
}
// The light that runs along the line shows that the page is live. It is not a beat.
// Its phase follows the clock, so a redraw does not make it jump.
function put(host, svg) {
  host.innerHTML = svg;
  host.firstChild.style.setProperty('--phase', `-${Math.round(performance.now()) % 6000}ms`);
}

// One beat per real check-in. beats: [{ at }]; end: flatline time after a release, or null.
// The line is redrawn with motion only when something happened: first view, new beat, flatline.
export function drawEcg(host, { start, beats: all, deadline, now, end, note = '', slow = false }) {
  const event = `${all.length}/${end != null}`;
  const moved = host.dataset.event !== event;
  if (!moved && performance.now() - Number(host.dataset.at) < 4000) return; // let the motion finish
  if (moved) host.dataset.at = performance.now();
  host.dataset.event = event;
  const { W, px } = canvas(host);
  // Narrow screens show only the latest beats that fit without touching.
  const beats = all.slice(-Math.max(2, Math.floor(W / 110)));
  if (beats.length < all.length) start = beats[0].at - (now - beats[0].at) * 0.08;
  const last = Math.max(now, deadline ?? now);
  const x = (t) => 24 + ((t - start) / Math.max(1, last - start)) * (W - 130);
  const stop = x(end ?? now);
  let d = `M0 ${MID}`;
  let free = 0;
  for (const b of beats) {
    const c = Math.max(free + 28, Math.min(x(b.at), stop - 2));
    free = c + 38;
    d += ` L${c - 24} ${MID} q6 -14 12 0 l5 0 l4 10 l6 -92 l7 112 l5 -30 l6 0 q8 -20 16 0`;
  }
  const tail = Math.max(free + 10, stop);
  d += ` L${tail} ${MID}`;
  const ended = end != null;
  const size = `font-size="${15 * px}"`;
  const mark = deadline && !ended ? `<line class="mark" stroke-width="${1.5 * px}" x1="${x(deadline)}" x2="${x(deadline)}" y1="30" y2="200"/><text ${size} x="${Math.min(x(deadline) + 8 * px, W - 76 * px)}" y="42">deadline</text>` : '';
  // The time left until the deadline, still empty.
  const ahead = deadline && !ended && x(deadline) > tail + 20 ? `<path class="ahead" stroke-width="${2 * px}" d="M${tail + 14 * px} ${MID} L${x(deadline)} ${MID}"/>` : '';
  const tip = ended
    ? `<path class="trace flat" stroke-width="${3.5 * px}" pathLength="1" d="M${tail} ${MID} L${W} ${MID}"/><text class="gone" ${size} x="${Math.min(tail + 14 * px, W - 80 * px)}" y="${MID - 14 * px}">no signal</text>`
    : `<path class="spark" stroke-width="${4 * px}" pathLength="1" d="${d}"/><circle class="pen" cx="${tail}" cy="${MID}" r="${6 * px}"/>`;
  const label = `${note ? `${note}. ` : ''}${all.length} ${all.length === 1 ? 'check-in' : 'check-ins'} recorded. ${ended ? 'The signal stopped and the letter opened.' : 'The signal is live.'}`;
  put(host, `<svg class="${moved ? 'moved' : ''}${slow ? ' slow' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}"><path class="trace" stroke-width="${3 * px}" pathLength="1" d="${d}"/>${ahead}${mark}${tip}${note ? `<text ${size} x="24" y="${46 * px}">${note}</text>` : ''}</svg>`);
}

// The recipient's line: a quiet line while the letter is sealed, a red one when it is open.
export function drawLine(host, open, label = open ? 'The letter is open.' : 'The heartbeat of the owner is private.') {
  const { W, px } = canvas(host);
  const d = `M0 ${MID} L${W} ${MID}`;
  const line = open ? `<path class="trace flat" stroke-width="${3.5 * px}" pathLength="1" d="${d}"/>` : `<path class="trace quiet" stroke-width="${2 * px}" d="${d}"/><path class="spark" stroke-width="${3 * px}" pathLength="1" d="${d}"/>`;
  put(host, `<svg class="${open ? 'moved now' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${line}</svg>`);
}

export async function systemLine(el) {
  try {
    const s = await (await fetch('/api/status')).json();
    const chain = s.chain.ok ? `Testnet block ${s.chain.height}` : 'Chain sync paused, every letter stays closed';
    const ai = { available: 'AI available', unavailable: 'AI unavailable, vault stays armed', unknown: 'Checking AI' }[s.ai];
    el.textContent = `${chain}. ${ai}.`;
    document.body.classList.toggle('synced', s.chain.ok);
    return s;
  } catch { document.body.classList.remove('synced'); el.textContent = 'Server unreachable. Letters stay closed while it is down.'; return null; }
}
