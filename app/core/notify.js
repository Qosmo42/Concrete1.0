// 通知：桌面走系统通知，浏览器/失败场景退回应用内轻提示。
import { toast } from './dom.js';

export function createNotifier() {
  async function notify({ title = 'TomaPlan', body = '' } = {}) {
    if (window.ff && typeof window.ff.notify === 'function') {
      try {
        const r = await window.ff.notify({ title, body });
        if (r && r.ok) return true;
      } catch (e) { /* 失败则退回 toast */ }
    }
    toast(body ? title + '：' + body : title, 3200);
    return false;
  }

  function trayText(text) {
    if (window.ff && typeof window.ff.setTrayText === 'function') {
      window.ff.setTrayText(text).catch(() => {});
    }
  }

  return { notify, trayText };
}
