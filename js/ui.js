export const $ = id => document.getElementById(id);
export const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const when = t => t ? new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
export function ytId(raw) { try { const u = new URL(raw); if (u.hostname.endsWith('youtu.be')) return u.pathname.slice(1).split('/')[0]; if (u.hostname.includes('youtube.com')) return u.searchParams.get('v') || u.pathname.match(/\/(?:live|embed|shorts)\/([^/?]+)/)?.[1] || null; } catch { } return null; }
export const ballCls = l => l[0] === 'W' && l[1] !== 'd' ? 'w' : l === '4' ? 'f' : l === '6' ? 's' : /^(Wd|Nb|B|LB)/.test(l) ? 'x' : '';
export const balls = arr => (arr || []).map(l => `<span class="bl ${ballCls(l)}">${esc(l)}</span>`).join('') || '<span class="muted small">—</span>';
export function toast(msg) { const el = $('toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2800); }
export const sr = (r, b) => b ? (r * 100 / b).toFixed(1) : '0.0';
export const ovs = b => `${Math.floor(b / 6)}.${b % 6}`;
export const rank = s => ({ live: 0, break: 0, upcoming: 1, completed: 2 }[s] ?? 1);
export const statusText = s => ({ live: 'LIVE', break: 'INNINGS BREAK', upcoming: 'UPCOMING', completed: 'RESULT' }[s] || 'MATCH');
