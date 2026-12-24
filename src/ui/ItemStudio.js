import { captureStudioThumbnail, createLiveStudioViewport, getCachedStudioThumbnail } from './LiveStudioViewport.js';

// 购置和领奖使用实景资产。一个弹窗只持有一个转台，列表的白棚照片分帧拍摄并复用。
export const itemStage = `<section class="lz-item-stage" data-item-stage>
  <div data-item-viewport></div>
  <div class="lz-item-caption"><b data-item-label></b><span>拖动查看</span></div>
  <button type="button" data-item-light aria-label="切换展台明暗" aria-pressed="false">夜景</button>
</section>`;

const styles = `
.lz-item-stage { position:relative; border:2px solid var(--lz-ink,#14181f); border-radius:14px; overflow:hidden; isolation:isolate; background:#f5f8fe; min-width:0 }
.lz-item-stage [data-item-viewport] { position:absolute; inset:0; touch-action:none }
.lz-item-caption { position:absolute; bottom:7px; left:9px; right:9px; display:flex; align-items:center; gap:5px; justify-content:space-between; pointer-events:none; color:#132431; font:800 11px/1.3 var(--font-ui,sans-serif) }
.lz-item-caption b { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.lz-item-caption span { flex:none; font-size:10px; opacity:.78 }
.lz-item-stage[data-dark=true] .lz-item-caption { color:#f0fcff }
.lz-item-stage [data-item-light] { position:absolute; top:6px; right:6px; color:#14212a; background:#fff; font:800 11px/1 var(--font-ui,sans-serif); padding:6px 9px; border-radius:20px; border:1.5px solid currentColor; cursor:pointer }
.lz-item-stage [data-item-light][aria-pressed=true] { background:#ccf73a }
img[data-item-shot]:not([src]) { visibility:hidden }
`;

export function mountItemStudio({engine, root, items, model, key, onSelect, initial, darkColor=0x122737, backdrop=0xf3f7fb, paper=0xffffff}) {
  if (!document.getElementById('lz-item-stage-css')) {
    const node = document.createElement('style');
    node.id = 'lz-item-stage-css';
    node.textContent = styles;
    document.head.append(node);
  }
  const stage = root.querySelector('[data-item-stage]');
  const light = stage.querySelector('[data-item-light]');
  const products = new Map(items.map(item => [item.id,item]));
  const views = [...root.querySelectorAll('[data-item-id]')];
  let dark = false, selected, frame = 0, disposed = false;
  const live = engine?.renderer && createLiveStudioViewport({
    engine, container:stage.querySelector('[data-item-viewport]'),
    backgroundColor:backdrop, darkBackgroundColor:darkColor,
    showPedestal:true, autoSpin:true, autoSpinSpeed:.29,
    maxWidth:640, maxHeight:380, minFrameIntervalMs:33,
  });
  light.onclick = () => {
    dark = !dark;
    stage.dataset.dark = String(dark);
    light.setAttribute('aria-pressed',String(dark));
    light.textContent = dark ? '日景' : '夜景';
    live?.setDarkBackdrop(dark,{ immediate:true });
  };
  const select = id => {
    const item = products.get(id);
    if (!item || selected === id || disposed) return;
    selected = id;
    stage.dataset.current = id;
    stage.querySelector('[data-item-label]').textContent = item.name;
    for (const el of views) el.setAttribute('aria-pressed',String(el.dataset.itemId === id));
    const rod = !!item.level;
    live?.setModel(model(item), {
      preset:{ azimuth:rod ? -.18 : .54, elevation:rod ? .13 : .22, distMul:rod ? .68 : .88,
        targetOffsetRatio:[0,-.025,0] },
      autoFrame:true, groundAlign:true, disposePrevious:true, ownsModel:true, immediate:true, keepAutoSpin:true,
    });
    live?.resize();
    onSelect?.(item);
  };
  for (const button of views) button.onclick = () => select(button.dataset.itemId);
  select(products.has(initial) ? initial : items[0]?.id);
  live?.start();

  const pending = [];
  for (const img of root.querySelectorAll('img[data-item-shot]')) {
    const item = products.get(img.dataset.itemShot);
    if (!item) continue;
    const cacheKey = key + ':' + item.id;
    const cached = getCachedStudioThumbnail(cacheKey);
    if (cached) img.src = cached;
    else pending.push({img,item,cacheKey});
  }
  function capture() {
    if (!pending.length || disposed || !root.isConnected) return;
    const {img,item,cacheKey} = pending.shift();
    const url = captureStudioThumbnail(engine, () => model(item), {
      cacheKey, width:200, height:128, backgroundColor:paper,
      azimuth:item.level ? -.15 : .48, elevation:item.level ? .12 : .21,
      fov:28, fillRatio:item.level ? 1.52 : 1.65, groundShadow:true,
    });
    if (url) img.src = url;
    if (pending.length) frame = requestAnimationFrame(capture);
  }
  if (pending.length && live) frame = requestAnimationFrame(capture);
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      live?.dispose();
      light.onclick = null;
      for (const b of views) b.onclick = null;
    },
  };
}

