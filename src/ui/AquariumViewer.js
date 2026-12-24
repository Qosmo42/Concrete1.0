// 名单、编号和跟随指示指向同一尾鱼。同步新快照时先按 catchId 保持选择，再按新顺序编号。
export const aquariumStyles = `
.lz-aqua-hud {
  --pad: max(12px,env(safe-area-inset-bottom,0px));
  position: fixed; inset:0; z-index:var(--lz-z-controls,40); color:var(--lz-ink);
  pointer-events:none; user-select:none; font:800 13px/1.15 var(--font-ui);
  font-variant-numeric:tabular-nums;
}
.lz-aqua-hud * { box-sizing:border-box; }
.lz-aqua-hud [hidden] { display:none!important; }
.lz-aqua-hud button { color:inherit; font:inherit; cursor:pointer; pointer-events:auto; touch-action:manipulation; }
.lz-aqua-hud button:disabled { opacity:.6; cursor:default; }
.lz-aqua-hud button:not(:disabled):active { transform:translateY(2px); }
.lz-aqua-hud svg { width:16px; height:16px; flex-shrink:0; }
.lz-aqua-hud :is(.aq-bar,.aq-title,.aq-light,.aq-roster) {
  position:absolute; display:flex; align-items:center; gap:8px; padding:7px 11px;
  background:var(--lz-surface,#f4f6f9); border:var(--lz-stroke-lg) solid var(--lz-ink);
  border-radius:var(--lz-r-md); box-shadow:var(--lz-shadow-sm);
}
.lz-aqua-hud :is(.aq-title,.aq-light) { top:max(14px,env(safe-area-inset-top,0px)); min-height:38px; }
.lz-aqua-hud .aq-title { left:max(14px,env(safe-area-inset-left,0px)); background:var(--lz-ink); color:white; }
.lz-aqua-hud .aq-title .lz-fish-num { font-weight:900; color:var(--lz-lime); }
.lz-aqua-hud .aq-light { right:max(14px,env(safe-area-inset-right,0px)); color:var(--lz-jade-ink); font-size:12px; }
.lz-aqua-hud .aq-bar { pointer-events:auto; bottom:var(--pad); left:50%; transform:translateX(-50%);
  width:min(710px,calc(100vw - 28px)); padding:8px; gap:7px; }
.lz-aqua-hud .aq-nav { display:flex; align-items:center; min-width:0; gap:5px; flex:1; }
.lz-aqua-hud .aq-bar button { border:2px solid var(--lz-ink); background:var(--lz-white); white-space:nowrap; min-height:39px;
  display:flex; align-items:center; justify-content:center; gap:5px; padding:6px 10px; box-shadow:0 2px var(--lz-ink); border-radius:var(--lz-r-sm); }
.lz-aqua-hud .aq-bar [data-aqua-act=feed], .lz-aqua-hud [aria-pressed=true] { background:var(--lz-lime); }
.lz-aqua-hud .aq-bar [data-aqua-act=feed].is-pulse { background:var(--lz-jade); }
.lz-aqua-hud .aq-bar [data-aqua-act=list] { flex:1; min-width:0; padding-inline:6px; border-color:transparent; background:transparent; box-shadow:none; }
.lz-aqua-hud .aq-bar [data-aqua-act=list]:hover { border-color:var(--lz-border-soft); }
.lz-aqua-hud .aq-bar :is([data-aqua-act=prev],[data-aqua-act=next]) { width:38px; }
.lz-aqua-hud .aq-num { color:var(--lz-jade-ink); font-weight:900; }
.lz-aqua-hud .aq-name { overflow:hidden; text-overflow:ellipsis; }
.lz-aqua-hud small { color:var(--lz-sub); font:800 11px/1.2 var(--font-ui); }
.lz-aqua-hud .aq-flag { position:absolute; top:0; left:0; background:var(--lz-lime); color:var(--lz-ink);
  padding:3px 7px; font-weight:950; border:2px solid var(--lz-ink); border-radius:var(--lz-r-pill);
  box-shadow:0 2px var(--lz-ink); will-change:transform; }
.lz-aqua-hud .aq-flag:after { content:""; position:absolute; top:100%; left:50%; transform:translateX(-50%); border:6px solid transparent; border-top:9px solid var(--lz-ink); }
.lz-aqua-hud .aq-roster { pointer-events:auto; left:50%; transform:translateX(-50%); bottom:calc(var(--pad) + 68px); width:min(710px,calc(100vw - 28px));
  display:grid; align-items:stretch; grid-template-columns:repeat(3,minmax(0,1fr)); padding:9px; max-height:calc(100dvh - 150px); overflow:auto; overscroll-behavior:contain; }
.lz-aqua-hud .lz-aqua-fish-chip { display:flex; align-items:center; gap:6px; border:1.5px solid var(--lz-ink); border-radius:var(--lz-r-sm);
  padding:6px; background:var(--lz-white); white-space:nowrap; font-size:12px; min-height:38px; }
.lz-aqua-hud .lz-aqua-fish-chip small { margin-left:auto; }
.lz-aqua-hud .aq-empty { flex:1; text-align:center; font-size:12px; color:var(--lz-sub); }
@media (max-width:740px) {
  .lz-aqua-hud .aq-bar { width:min(420px,calc(100vw - 16px)); flex-wrap:wrap; justify-content:space-between; }
  .lz-aqua-hud .aq-bar button { flex:1; padding-inline:5px; font-size:12px; }
  .lz-aqua-hud .aq-bar .aq-nav button { flex: none; }
  .lz-aqua-hud .aq-bar .aq-nav [data-aqua-act=list] { flex:1; }
  .lz-aqua-hud .aq-bar :is(.aq-nav,.aq-empty) { flex-basis:100%; }
  .lz-aqua-hud .aq-roster { grid-template-columns:repeat(2,minmax(0,1fr)); bottom:calc(var(--pad) + 112px); max-height:calc(100dvh - 200px); }
  .lz-aqua-hud .aq-roster .lz-aqua-fish-chip { font-size:11px; gap:3px; }
  .lz-aqua-hud :is(.aq-title,.aq-light) { gap:5px; font-size:11px; padding:5px 8px; min-height:32px; }
}
@media (max-width:480px) {
  .lz-aqua-hud .aq-roster { grid-template-columns:1fr; }
  .lz-aqua-hud .aq-bar button { font-size:11.5px; }
}
@media (max-height:500px) and (orientation:landscape) {
  .lz-aqua-hud { --pad:max(6px,env(safe-area-inset-bottom,0px)); }
  .lz-aqua-hud .aq-bar { flex-wrap:nowrap; width:min(690px,calc(100vw - 20px)); padding:5px; gap:5px; }
  .lz-aqua-hud .aq-bar button { min-height:34px; padding:4px 7px; font-size:12px; flex:none; }
  .lz-aqua-hud .aq-bar :is(.aq-nav,.aq-empty) { flex:1; }
  .lz-aqua-hud .aq-roster { bottom:calc(var(--pad) + 56px); max-height:calc(100dvh - 124px); }
}
`;

const arrow = (d) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const seq = i => String(i+1).padStart(2,'0');

export function createTankViewer({ icons, escape, onFeed, onManage, onCycleLight, onClose, sound }) {
  let host, flag, selected = 0, data = {}, pulse, expanded = false;
  const button = (id, label, content, extra='') => `<button type="button" data-aqua-act="${id}" aria-label="${label}" title="${label}" ${extra}>${content}</button>`;
  const summary = (f, i) => `<b class="aq-num">${seq(i)}</b><span class="aq-name">${escape(f.name || '柳江鱼')}</span><small>${(Number(f.weightKg || 0)*2).toFixed(2)} 斤</small>`;

  function render() {
    const { fish=[], visiting=false, capacity=8, lightPreset }=data;
    const f = fish[selected];
    host.innerHTML=`
      <div class="aq-title">${icons.fish} ${visiting?'房主的鱼缸':'柳江生态鱼缸'}
        <span class="lz-fish-num">${fish.length} / ${capacity} 尾</span></div>
      <div class="aq-light">${icons.lamp} ${escape(lightPreset?.label || '清澈水草光')}</div>
      <span class="aq-flag" aria-hidden="true" hidden>${seq(selected)}</span>
      <div class="aq-bar">
        ${f ? `<div class="aq-nav">
          ${button('prev','上一尾',arrow('M13 4 7 10 13 16'),fish.length<2?'disabled':'')}
          ${button('list','查看全部鱼',summary(f,selected)+arrow(expanded?'M5 8 10 13 15 8':'M5 12 10 7 15 12'),'aria-expanded="'+expanded+'"')}
          ${button('next','下一尾',arrow('M7 4 13 10 7 16'),fish.length<2?'disabled':'')}
        </div>` : `<span class="aq-empty">${visiting?'这口鱼缸暂时空着':'钓到活鱼后选择收藏，或从鱼护放入鱼缸'}</span>`}
        ${button('feed','投喂鱼食 (Space)',icons.spark+'投喂',f?'':'disabled')}
        ${button('light','切换灯光 (L)',icons.lamp+'换灯')}
        ${visiting ? '' : button('manage','管理鱼缸和鱼护',icons.tank+'管理')}
        ${button('close','退出赏鱼 (Esc)',icons.close+'退出')}
      </div>
      <div class="aq-roster" ${expanded?'':'hidden'}>
        ${fish.map((it,i)=>`<button type="button" class="lz-aqua-fish-chip" data-see="${i}" aria-pressed="${selected===i}">${summary(it,i)}</button>`).join('')}
      </div>`;
    flag=host.querySelector('.aq-flag');
    if(expanded) host.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  }
  function click(e){
    const button=e.target.closest('button');
    if(!button || button.disabled) return;
    e.stopPropagation();
    const {aquaAct:id,see}=button.dataset;
    if(id==='close') return onClose?.();
    if(id==='feed') return onFeed?.();
    if(id==='light') return onCycleLight?.();
    if(id==='manage') return !data.visiting && onManage?.();
    if(!data.fish?.length) return;
    if(id==='list') expanded=!expanded;
    else {
      const count=data.fish.length;
      selected=see!==undefined ? Number(see) : (selected+(id==='prev'?-1:1)+count)%count;
      expanded=false;
    }
    sound?.playUiClick?.();
    render();
  }
  function open(opts) {
    if(typeof document==='undefined') return;
    if (!host) {
      host=document.createElement('div');
      host.className='lz-aqua-hud';
      host.dataset.role='aquarium-viewer-hud';
      host.addEventListener('click',click);
      document.body.appendChild(host);
    }
    host.hidden=false;
    selected=0;
    expanded=false;
    data={ fish:[], ...opts };
    render();
  }
  function update(opts) {
    if(!host||host.hidden) return;
    const id=data.fish?.[selected]?.catchId;
    data={...data,...opts};
    const idx=id?data.fish.findIndex(f=>f.catchId===id):-1;
    selected=idx>=0?idx:Math.max(0,Math.min(selected,data.fish.length-1));
    if(!data.fish.length) expanded=false;
    render();
  }
  function pulseFeed() {
    const btn=host?.querySelector('[data-aqua-act=feed]');
    if(!btn) return;
    btn.classList.add('is-pulse');
    clearTimeout(pulse);
    pulse=setTimeout(()=>btn.classList.remove('is-pulse'),180);
  }
  function track(tank, point, camera){
    if(!flag || !host || host.hidden || expanded || !data.fish?.length) return;
    const actor=tank?.getAquariumActor?.(selected);
    if(!actor || actor.userData.catchId!==data.fish[selected].catchId) {
      flag.hidden=true;
      return;
    }
    actor.getWorldPosition(point).project(camera);
    flag.hidden=point.z>1 || point.z< -1 || Math.abs(point.x)>1 || Math.abs(point.y)>1;
    const x=(1+point.x)*.5*window.innerWidth;
    const y=(1-point.y)*.5*window.innerHeight;
    flag.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,calc(-100% - 18px))`;
  }
  function close(){if(host)host.hidden=true;}
  function dispose(){clearTimeout(pulse);host?.remove();host=null;flag=null;}
  return { open,update,close,dispose,pulseFeed,track,isOpen:()=>Boolean(host&&!host.hidden),setLightPreset:p=>update({lightPreset:p}) };
}

