// 表情选择：日历和便签共用同一套 200 个表情。
// 便签里用浮层二级面板呈现，面板内上下滚动，不把编辑区撑高。
export const MOODS = [
  '🙂', '😄', '😁', '😆', '😊', '😉', '😍', '🤩', '😎', '🥳', '😐', '😑', '🙃', '🤔', '😕', '😟', '😮', '😢', '😭', '🥲',
  '😤', '😠', '😡', '😬', '😅', '😂', '🤣', '😴', '😪', '🥱', '🤯', '😨', '😰', '😱', '😵', '😋', '🤤', '😷', '🤒', '🤕',
  '😇', '🥰', '😘', '😗', '😙', '😚', '🤗', '🤭', '🤫', '🤥', '😶', '😶‍🌫️', '😳', '🥵', '🥶', '😖', '😣', '😞', '😓', '😥',
  '🙄', '😯', '😦', '😧', '😮‍💨', '🤐', '🥴', '🤢', '🤮', '🤧', '😵‍💫', '🤠', '🥸', '😈', '👿', '👹', '👺', '🤡', '💩', '👻',
  '👍', '👎', '👌', '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆', '👇', '☝️', '👏', '🙌', '🤝', '🙏', '💪', '🫶', '👀',
  '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧', '🐦', '🦄', '🐝',
  '🌱', '🌿', '🍀', '🌸', '🌼', '🌻', '🌹', '🌷', '🍄', '🌞', '🌙', '⭐', '🌈', '❄️', '🔥', '💧', '🍎', '🍊', '🍋', '🍉',
  '🍇', '🍓', '🍒', '🍑', '🥝', '🍍', '🥥', '🍞', '🍰', '🍫', '🍬', '🍭', '☕', '🍵', '🥤', '🍜', '🍚', '🍕', '⚽', '🏀',
  '🏃', '🚴', '🏊', '🧘', '🎯', '🎮', '🎧', '🎨', '📚', '✏️', '📝', '💻', '📱', '⏰', '🎁', '🎉', '🏆', '🥇', '💡', '🚀',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💯', '✅', '❌', '⚠️', '♻️', '🌏', '🌊', '🏔️', '🌅', '🌃', '🛏️', '🕯️',
];

let activeClose = null;

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** 关闭当前表情面板；没有打开时是空操作。 */
export function closeEmojiPicker() {
  if (activeClose) activeClose();
}

/**
 * 打开表情二级面板。
 * anchor: 触发按钮，用来决定面板位置；onPick: 选中表情后的回调。
 */
export function openEmojiPicker({ anchor, onPick } = {}) {
  closeEmojiPicker();
  if (!anchor) return;

  const backdrop = make('div', 'emoji-pop-backdrop');
  const pop = make('div', 'emoji-pop');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', '选择表情');
  pop.tabIndex = -1;

  const head = make('div', 'emoji-pop-head');
  const titleBox = make('div', 'emoji-pop-title');
  titleBox.append(make('strong', '', '插入表情'));
  titleBox.append(make('span', 'emoji-pop-sub', MOODS.length + ' 个 · 上下滚动选择'));
  const closeBtn = make('button', 'btn-icon emoji-pop-close', '×');
  closeBtn.type = 'button';
  closeBtn.title = '关闭表情面板';
  closeBtn.setAttribute('aria-label', '关闭表情面板');
  head.append(titleBox, closeBtn);

  const grid = make('div', 'emoji-grid');
  for (const mood of MOODS) {
    const btn = make('button', 'emoji-item', mood);
    btn.type = 'button';
    btn.title = '插入 ' + mood;
    btn.setAttribute('aria-label', '插入 ' + mood);
    btn.addEventListener('click', () => {
      try {
        if (typeof onPick === 'function') onPick(mood);
      } finally {
        close(false);
      }
    });
    grid.append(btn);
  }
  pop.append(head, grid);
  document.body.append(backdrop, pop);

  function position() {
    const a = anchor.getBoundingClientRect();
    const p = pop.getBoundingClientRect();
    const gap = 8;
    const edge = 10;
    let left = a.left;
    if (left + p.width > window.innerWidth - edge) left = window.innerWidth - p.width - edge;
    left = Math.max(edge, left);
    let top = a.bottom + gap;
    if (top + p.height > window.innerHeight - edge) top = a.top - p.height - gap;
    top = Math.max(edge, top);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  let closed = false;
  function close(restoreFocus = true) {
    if (closed) return;
    closed = true;
    activeClose = null;
    document.removeEventListener('mousedown', onDocMouse, true);
    window.removeEventListener('resize', close);
    pop.removeEventListener('keydown', onKey);
    backdrop.remove();
    pop.remove();
    if (restoreFocus) {
      try { anchor.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
    }
  }
  function onDocMouse(e) {
    if (pop.contains(e.target) || anchor.contains(e.target)) return;
    close();
  }
  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }

  activeClose = close;
  backdrop.addEventListener('mousedown', close);
  closeBtn.addEventListener('click', close);
  pop.addEventListener('keydown', onKey);
  document.addEventListener('mousedown', onDocMouse, true);
  window.addEventListener('resize', close);
  position();
  const first = grid.querySelector('button');
  if (first) first.focus({ preventScroll: true });
}
