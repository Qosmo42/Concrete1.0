// 热点在三列工具栏之间靠中。联机人数、显示昵称、菜单和导航后的地名都会改变可用空间。
export function placeHotspot(root) {
  const left = root.querySelector('.neo-tl');
  const right = root.querySelector('.neo-tr-row');
  const pill = root.querySelector('[data-hotspot-pill]');
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
  let contacts = null,
    frame = 0;
  if (left) observer?.observe(left);
  if (right) observer?.observe(right);
  function schedule() {
    if (!frame) frame = requestAnimationFrame(layout);
  }
  function layout() {
    frame = 0;
    if (!contacts?.isConnected) {
      contacts = document.querySelector('.lz-mp-tr-row');
      if (contacts) observer?.observe(contacts);
    }
    if (!pill || pill.hidden || !pill.offsetWidth) {
      root.dataset.topPillRow2 = '0';
      return;
    }
    const w = window.innerWidth;
    const map = left?.getBoundingClientRect();
    const bar = right?.getBoundingClientRect();
    const friends = contacts?.getBoundingClientRect();
    let min = (map?.right || 270) + 15;
    let max = (bar?.left || w - 450) - 15;
    let y = 20,
      compact = false;
    if (max - min < 338) {
      y = 68;
      max = (friends?.width ? friends.left : w - 234) - 13;
      if (max - min < 120) {
        // 不占用聊天入口和作者按钮。给地图留足高度，并保持一次点击导航。
        y = 108;
        min = 148;
        max = w - 164;
      }
      compact = max - min < 323;
    }
    pill.dataset.small = compact ? '1' : '0';
    pill.dataset.short = max - min < 202 ? '1' : '0';
    pill.style.maxWidth = Math.max(113, Math.min(368, Math.floor(max - min))) + 'px';
    pill.style.left = Math.round((min + max) * 0.5) + 'px';
    pill.style.top = y + 'px';
    root.dataset.topPillRow2 = y > 20 ? '1' : '0';
    root.style.setProperty('--hotspot-bottom', y + 44 + 'px');
  }
  window.addEventListener('resize', schedule);
  return {
    schedule,
    dispose() {
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
      if (frame) cancelAnimationFrame(frame);
    },
  };
}
