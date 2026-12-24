// 样式表加载前恢复外观，避免切换时重绘列表或丢失当前选中记录。
(() => {
  const key = 'sc-logbook.theme';
  const root = document.documentElement;
  root.dataset.theme = 'dark';
  try {
    if (localStorage.getItem(key) === 'light') root.dataset.theme = 'light';
  } catch (error) {
    console.warn('无法读取主题偏好', error);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('theme');
    function apply(theme) {
      const light = theme === 'light';
      root.dataset.theme = light ? 'light' : 'dark';
      toggle.title = light ? '切换到深色模式' : '切换到浅色模式';
      toggle.setAttribute('aria-label', toggle.title);
      window.chrome.webview.postMessage({ cmd: 'appearance', theme: root.dataset.theme });
    }
    apply(root.dataset.theme);
    toggle.addEventListener('click', () => {
      apply(root.dataset.theme === 'dark' ? 'light' : 'dark');
      try {
        localStorage.setItem(key, root.dataset.theme);
      } catch (error) {
        console.warn('外观已切换，但无法保存偏好', error);
      }
    });
    window.addEventListener('storage', (e) => {
      if (e.key === key) apply(e.newValue);
    });
  });
})();
