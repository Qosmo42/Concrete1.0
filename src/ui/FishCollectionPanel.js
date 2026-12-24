import { CREEL_SIZE } from '../game/fishing/FishCollection.js';
import { CATALOG_BY_ID } from '../game/fishing/FishCatalog.js';

export const collectionStyles = `
.lz-creel { display:grid; gap:12px; color:var(--lz-ink); font:700 13px/1.4 var(--font-ui); font-variant-numeric:tabular-nums }
.lz-creel h3 { margin:0; padding:0; font-size:17px; display:flex; gap:8px; align-items:center }
.lz-creel [data-lists] { display:grid; grid-template-columns:1fr 1fr; gap:18px }
.lz-creel [data-panel] { min-width:0; padding:12px; border:2px solid var(--lz-ink); border-radius:var(--lz-r-lg); background:var(--lz-sky) }
.lz-creel [data-panel="creel"] { background:var(--lz-surface-soft) }
.lz-creel [data-cards] { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(142px,100%),1fr)); gap:7px; margin-top:10px }
.lz-creel p { color:var(--lz-sub); margin:4px 0 }
.lz-creel [data-choice] { cursor:pointer; display:flex; align-items:center; justify-content:start; text-align:left; border:1.5px solid var(--lz-border-soft); border-radius:var(--lz-r-sm); padding:4px; min-width:0; font:inherit; font-size:12px; color:inherit; background:var(--lz-white); gap:6px }
.lz-creel [data-choice] img { width:46px; height:44px; object-fit:cover; border-radius:var(--lz-r-xs); background:var(--lz-surface-soft) }
.lz-creel [data-choice] small { display:block; font-size:12px; font-weight:800; color:var(--lz-jade-ink) }
.lz-creel [data-choice][aria-pressed=true] { background:var(--lz-lime); border-color:var(--lz-ink); box-shadow:var(--lz-shadow-xs) }
.lz-creel [data-buttons] { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding:10px; background:var(--lz-white); position:sticky; top:0; z-index:1; border:2px solid var(--lz-ink); border-radius:var(--lz-r-md); box-shadow:var(--lz-shadow-sm) }
.lz-creel [data-buttons] b { flex:1 1 168px }
.lz-creel [data-buttons] .lz-btn { min-height:36px; font-size:13px; padding:6px 12px }
.lz-creel [data-buttons] .is-confirm { background:var(--lz-coral); color:var(--lz-white) }
@media(max-width:640px) {
  .lz-creel [data-lists] { gap:6px }
  .lz-creel [data-panel] { padding:6px }
  .lz-creel [data-choice] { flex-wrap:wrap; font-size:11px; line-height:1.3 }
  .lz-creel [data-choice] img { width:36px; height:36px }
  .lz-creel h3 { font-size:14px; gap:4px; flex-wrap:wrap }
}
`;

// 选择只保存在弹窗内。交换与放流使用 catchId，不依赖排序或品种。
export function mountFishCollection(host, snapshot, { selectId, move, onChange, hydrate, escape }) {
  let selected = { tank: '', creel: '' };
  let confirming = false;
  let busy = false;
  let info = '';
  const lists = () => ({ tank: snapshot.aquariumFish, creel: snapshot.fishCreel });
  const selectedFish = (key) => lists()[key].find(f => f.catchId === selected[key]);
  const jin = (f) => (f.weightKg * 2).toFixed(2) + ' 斤';
  for (const key of ['tank', 'creel']) {
    const first = lists()[key].find(f => f.id === selectId);
    if (first) { selected[key] = first.catchId; break; }
  }
  function panel(key) {
    const tank = key === 'tank';
    const list = lists()[key];
    const cards = list.map((f, i) => {
      const item = CATALOG_BY_ID.get(f.id);
      const img = item ? `<img alt="" data-fish3d-unlocked="1" data-fish3d-id="${escape(f.id)}">` : '';
      return `<button type="button" data-choice="${key}" data-index="${i}" aria-pressed="${selected[key] === f.catchId}">
        ${img}<span>${escape(f.name)}<small>${jin(f)}</small></span>
      </button>`;
    }).join('');
    return `<section data-panel="${key}">
      <h3>${tank ? '家中鱼缸' : '随身鱼护'}<span class="lz-badge">${list.length} / ${tank ? snapshot.aquariumCapacity : CREEL_SIZE} 尾</span></h3>
      <div data-cards>${cards || `<p>${tank ? '钓到活鱼后选择收藏，即可放入鱼缸。' : '满缸后收藏的鱼、移出的鱼会留在这里。'}</p>`}</div>
    </section>`;
  }
  function controls() {
    const a = selectedFish('tank');
    const b = selectedFish('creel');
    const desc = f => escape(f.name) + ' ' + jin(f);
    const line = a && b ? desc(a) + ' ⇄ ' + desc(b) : a || b ? desc(a || b) : '点选一尾移动，两边各选一尾可交换';
    const button = (action, label, style = 'lz-btn-primary') =>
      `<button type="button" data-move="${action}" class="lz-btn ${style}">${label}</button>`;
    const actions = a && b ? button('tank', '交换这两尾')
      : a ? button('creel', '移入鱼护')
      : b ? button('tank', '放入鱼缸') + button('release', confirming ? '确认放流' : '放流', confirming ? 'is-confirm' : 'lz-btn-ghost') : '';
    host.querySelector('[data-buttons]').innerHTML = `<b aria-live="polite">${info || (confirming ? '放流后无法找回 · ' : '') + line}</b>${actions}
      ${a || b ? button('clear', '取消', 'lz-btn-ghost') : ''}`;
  }
  function render() {
    host.innerHTML = `<div data-buttons></div><div data-lists>${panel('tank')}${panel('creel')}</div>
      <p>全部住宅共用一缸。已收藏的鱼不能再卖，放流仍保留图鉴与重量纪录。</p>`;
    controls();
    hydrate(host);
  }
  host.addEventListener('click', async (event) => {
    const btn = event.target.closest('button');
    if (!btn || busy) return;
    info = '';
    const { choice, index, move: action } = btn.dataset;
    if (choice) {
      const id = lists()[choice][index].catchId;
      selected[choice] = selected[choice] === id ? '' : id;
      confirming = false;
    } else if (action === 'clear') {
      selected = { tank: '', creel: '' };
      confirming = false;
    } else if (action === 'release' && !confirming) {
      confirming = true;
    } else if (action) {
      const id = action === 'creel' ? selected.tank : selected.creel;
      busy = true;
      btn.textContent = '同步中…';
      let res;
      try {
        res = await move(id, action, action === 'tank' ? selected.tank : '');
      } catch {
        res = { ok: false, error: '网络中断，请重试' };
      } finally {
        busy = false;
      }
      if (!host.isConnected) return;
      confirming = false;
      if (res?.ok || res?.collection) {
        if (!res.ok) info = escape(res.error || '已同步最新鱼缸');
        snapshot = res.snapshot;
        onChange(snapshot);
        selected = { tank: '', creel: '' };
        render();
        return;
      }
      info = escape(res?.error || '操作未完成');
    }
    for (const el of host.querySelectorAll('[data-choice]')) {
      const key = el.dataset.choice;
      el.setAttribute('aria-pressed', String(lists()[key][el.dataset.index].catchId === selected[key]));
    }
    controls();
  });
  render();
}
