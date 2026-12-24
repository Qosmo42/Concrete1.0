// 便签 Markdown：只支持便签需要的轻量语法，所有文本先转义再拼 HTML，禁止直接插入用户 HTML。
// 支持：H1-H3、有序 / 无序列表、高亮 ==文字==、加粗、斜体、删除线、下划线、图片、链接、表情、:::left/center/right 对齐块。
import { openEmojiPicker } from './emoji.js';

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(value, imageOnly) {
  const url = String(value || '').trim().replace(/&amp;/g, '&');
  if (/^https?:\/\/[^\s"'<>]+$/i.test(url)) return url;
  if (imageOnly && /^app:\/\/note-image\/note-[a-z0-9-]+\.(?:png|jpe?g|gif|webp|bmp)$/i.test(url)) return url;
  if (imageOnly && /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i.test(url)) return url;
  return '';
}

function renderMath(tex, displayMode = false) {
  const source = String(tex == null ? '' : tex).trim();
  if (!source) return '';
  if (window.katex && typeof window.katex.renderToString === 'function') {
    try {
      return '<span class="md-math' + (displayMode ? ' md-math-display' : '') + '">'
        + window.katex.renderToString(source, {
          displayMode: !!displayMode,
          throwOnError: false,
          strict: 'ignore',
          trust: false,
        })
        + '</span>';
    } catch (e) { /* 落到下面的原始文本 */ }
  }
  return '<code class="md-math-raw">' + escapeHtml((displayMode ? '$$' : '$') + source + (displayMode ? '$$' : '$')) + '</code>';
}

function renderInline(value) {
  const stash = [];
  const keep = (html) => {
    stash.push(html);
    return '\u0000' + (stash.length - 1) + '\u0000';
  };
  let text = String(value == null ? '' : value);

  // 先把 LaTeX 抽出来，避免 $ 和反斜杠被 Markdown 规则误伤。
  text = text.replace(/\\\[([\s\S]+?)\\\]/g, (m, tex) => keep(renderMath(tex, true)));
  text = text.replace(/\\\(([\s\S]+?)\\\)/g, (m, tex) => keep(renderMath(tex, false)));
  text = text.replace(/(?<!\\)\$\$([^$\n]+?)\$\$/g, (m, tex) => keep(renderMath(tex, true)));
  text = text.replace(/(?<!\\)\$([^$\n]+?)\$/g, (m, tex) => keep(renderMath(tex, false)));
  text = escapeHtml(text);

  // 图片和链接先抽出来，避免后面的 * / _ / = 替换误伤 URL。
  text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (m, alt, url) => {
    const safe = safeUrl(url, true);
    if (!safe) return alt;
    return keep('<img class="md-img" src="' + escapeHtml(safe) + '" alt="' + escapeHtml(alt) + '" loading="lazy" />');
  });
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (m, label, url) => {
    const safe = safeUrl(url, false);
    if (!safe) return label;
    return keep('<a class="md-link" href="' + escapeHtml(safe) + '" target="_blank" rel="noreferrer noopener">' + label + '</a>');
  });
  text = text.replace(/`([^`\n]+)`/g, (m, code) => keep('<code class="md-code">' + code + '</code>'));

  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__([^_\n]+)__/g, '<u>$1</u>');
  text = text.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
  text = text.replace(/==([^=\n]+)==/g, '<mark>$1</mark>');
  text = text.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');

  return text.replace(/\u0000(\d+)\u0000/g, (m, i) => stash[Number(i)] || '');
}

function renderBlocks(lines) {
  let html = '';
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }

    const align = line.match(/^\s*:::(\w+)\s*$/);
    if (align && /^(left|center|right)$/.test(align[1])) {
      let end = i + 1;
      while (end < lines.length && !/^\s*:::\s*$/.test(lines[end])) end += 1;
      if (end < lines.length) {
        const inner = renderBlocks(lines.slice(i + 1, end));
        html += '<div class="md-align md-' + align[1] + '">' + (inner || '<br>') + '</div>';
        i = end + 1;
        continue;
      }
    }

    if (line.startsWith('```')) {
      const end = lines.indexOf('```', i + 1);
      if (end !== -1) {
        html += '<pre class="md-pre"><code>' + escapeHtml(lines.slice(i + 1, end).join('\n')) + '</code></pre>';
        i = end + 1;
        continue;
      }
    }

    // 块级公式：$$ ... $$ 或 \[ ... \]，支持跨行。
    const oneLineMath = line.match(/^\s*\$\$(.+?)\$\$\s*$/) || line.match(/^\s*\\\[(.+?)\\\]\s*$/);
    if (oneLineMath) {
      html += '<div class="md-math-block">' + renderMath(oneLineMath[1], true) + '</div>';
      i += 1;
      continue;
    }
    if (/^\s*\$\$\s*$/.test(line) || /^\s*\\\[\s*$/.test(line)) {
      const closeRe = /^\s*\$\$\s*$/.test(line) ? /^\s*\$\$\s*$/ : /^\s*\\\]\s*$/;
      let end = i + 1;
      while (end < lines.length && !closeRe.test(lines[end])) end += 1;
      if (end < lines.length) {
        html += '<div class="md-math-block">' + renderMath(lines.slice(i + 1, end).join('\n'), true) + '</div>';
        i = end + 1;
        continue;
      }
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      html += '<h' + level + ' class="md-h">' + renderInline(heading[2]) + '</h' + level + '>';
      i += 1;
      continue;
    }

    const ordered = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (ordered) {
      const start = Number(ordered[1]);
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*(\d+)\.\s+(.*)$/);
        if (!m) break;
        items.push('<li>' + renderInline(m[2]) + '</li>');
        i += 1;
      }
      html += '<ol class="md-list"' + (start !== 1 ? ' start="' + start + '"' : '') + '>' + items.join('') + '</ol>';
      continue;
    }

    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*[-*]\s+(.*)$/);
        if (!m) break;
        items.push('<li>' + renderInline(m[1]) + '</li>');
        i += 1;
      }
      html += '<ul class="md-list">' + items.join('') + '</ul>';
      continue;
    }

    const para = [];
    while (i < lines.length) {
      const current = lines[i];
      if (!current.trim()) break;
      if (/^\s*:::(left|center|right)\s*$/.test(current) || /^\s*:::\s*$/.test(current)) break;
      if (/^(#{1,3})\s+/.test(current) || /^\s*\d+\.\s+/.test(current) || /^\s*[-*]\s+/.test(current) || current.startsWith('```')) break;
      para.push(renderInline(current));
      i += 1;
    }
    if (para.length) html += '<p class="md-p">' + para.join('<br>') + '</p>';
  }
  return html;
}

export function renderMarkdown(value) {
  try {
    return renderBlocks(String(value == null ? '' : value).replace(/\r\n/g, '\n').split('\n'));
  } catch (e) {
    return '<p class="md-p">' + escapeHtml(value) + '</p>';
  }
}

export function stripMarkdown(value) {
  return String(value == null ? '' : value)
    .replace(/:::(\w+)/g, '')
    .replace(/^\s*#{1,3}\s+/gm, '')
    .replace(/^\s*(\d+)\.\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~=]/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function emitInput(textarea) {
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function insertWrap(textarea, before, after, placeholder) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = textarea.value.slice(start, end);
  const inner = selected || placeholder;
  const text = before + inner + after;
  textarea.setRangeText(text, start, end, 'end');
  const innerStart = start + before.length;
  textarea.setSelectionRange(innerStart, innerStart + inner.length);
  textarea.focus();
  emitInput(textarea);
}

function insertPlain(textarea, text, onError) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const max = Number(textarea.maxLength);
  if (max > 0 && textarea.value.length - (end - start) + text.length > max) {
    if (onError) onError('便签最多 ' + max + ' 字，表情放不下，请先删减正文');
    return;
  }
  textarea.setRangeText(text, start, end, 'end');
  const caret = start + text.length;
  textarea.setSelectionRange(caret, caret);
  textarea.focus();
  emitInput(textarea);
}

async function insertImage(textarea, onError) {
  const pick = window.ff && typeof window.ff.pickNoteImage === 'function'
    ? window.ff.pickNoteImage
    : null;
  if (!pick) {
    if (onError) onError('桌面版才能选择本地图片');
    return;
  }
  let picked = null;
  try {
    picked = await pick();
  } catch (e) {
    picked = null;
  }
  if (picked && picked.canceled) return;
  if (!picked || !picked.ok || !picked.url) {
    if (onError) onError((picked && picked.error) || '插入图片失败');
    return;
  }
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const mark = '![图片](' + picked.url + ')';
  const max = Number(textarea.maxLength);
  if (max > 0 && textarea.value.length - (end - start) + mark.length > max) {
    if (onError) onError('便签最多 ' + max + ' 字，图片地址放不下，请先删减正文');
    return;
  }
  textarea.setRangeText(mark, start, end, 'end');
  textarea.setSelectionRange(start + mark.length, start + mark.length);
  textarea.focus();
  emitInput(textarea);
}

function lineRange(textarea) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const lineStart = textarea.value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  let lineEnd = textarea.value.indexOf('\n', end);
  if (lineEnd === -1) lineEnd = textarea.value.length;
  return { start, end, lineStart, lineEnd };
}

function insertHeading(textarea, level) {
  const r = lineRange(textarea);
  const block = textarea.value.slice(r.lineStart, r.lineEnd) || '标题';
  const lines = block.split('\n').map((line) => {
    const clean = line.replace(/^\s*#{1,3}\s+/, '');
    return '#'.repeat(level) + ' ' + clean;
  });
  const text = lines.join('\n');
  textarea.setRangeText(text, r.lineStart, r.lineEnd, 'end');
  textarea.setSelectionRange(r.lineStart + level + 1, r.lineStart + text.length);
  textarea.focus();
  emitInput(textarea);
}

function insertList(textarea) {
  const r = lineRange(textarea);
  const block = textarea.value.slice(r.lineStart, r.lineEnd);
  const lines = block ? block.split('\n') : ['待办事项'];
  const text = lines.map((line, index) => {
    const clean = line.replace(/^\s*\d+\.\s+/, '');
    return (index + 1) + '. ' + clean;
  }).join('\n');
  textarea.setRangeText(text, r.lineStart, r.lineEnd, 'end');
  textarea.setSelectionRange(r.lineStart + 3, r.lineStart + text.length);
  textarea.focus();
  emitInput(textarea);
}

function insertAlign(textarea, dir) {
  const r = lineRange(textarea);
  const block = textarea.value.slice(r.lineStart, r.lineEnd) || '对齐文字';
  const text = ':::' + dir + '\n' + block + '\n:::\n';
  textarea.setRangeText(text, r.lineStart, r.lineEnd, 'end');
  const innerStart = r.lineStart + dir.length + 4;
  textarea.setSelectionRange(innerStart, innerStart + block.length);
  textarea.focus();
  emitInput(textarea);
}

export function handleMarkdownEnter(event, textarea) {
  if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  if (start !== end) return false;
  const lineStart = textarea.value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  let lineEnd = textarea.value.indexOf('\n', start);
  if (lineEnd === -1) lineEnd = textarea.value.length;
  const line = textarea.value.slice(lineStart, lineEnd);
  const match = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
  if (!match) return false;
  const indent = match[1];
  const body = match[3];
  if (!body.trim()) {
    event.preventDefault();
    textarea.setRangeText('\n', lineStart, lineEnd, 'end');
    emitInput(textarea);
    return true;
  }
  if (start < lineEnd - body.length) return false;
  event.preventDefault();
  const next = '\n' + indent + (Number(match[2]) + 1) + '. ';
  textarea.setRangeText(next, start, end, 'end');
  textarea.focus();
  emitInput(textarea);
  return true;
}

const BUTTONS = [
  { key: 'highlight', label: '高', title: '高亮（==文字==）', kind: 'wrap', before: '==', after: '==', placeholder: '高亮文字' },
  { key: 'bold', label: 'B', title: '加粗（**文字**）', kind: 'wrap', before: '**', after: '**', placeholder: '加粗文字' },
  { key: 'italic', label: 'I', title: '斜体（*文字*）', kind: 'wrap', before: '*', after: '*', placeholder: '斜体文字' },
  { key: 'strike', label: 'S', title: '删除线（~~文字~~）', kind: 'wrap', before: '~~', after: '~~', placeholder: '删除文字' },
  { key: 'underline', label: 'U', title: '下划线（__文字__）', kind: 'wrap', before: '__', after: '__', placeholder: '下划线文字' },
  { key: 'list', label: '1.', title: '有序列表，回车自动续号', kind: 'list' },
  { key: 'left', label: '左', title: '左对齐（:::left 区块）', kind: 'align', dir: 'left' },
  { key: 'right', label: '右', title: '右对齐（:::right 区块）', kind: 'align', dir: 'right' },
  { key: 'center', label: '中', title: '居中（:::center 区块）', kind: 'align', dir: 'center' },
  { key: 'image', label: '图', title: '插入图片（从本地选择）', kind: 'image' },
  { key: 'emoji', label: '🙂', title: '插入表情（上下滚动选择）', kind: 'emoji' },
  { key: 'h1', label: 'H1', title: '一级标题', kind: 'heading', level: 1 },
  { key: 'h2', label: 'H2', title: '二级标题', kind: 'heading', level: 2 },
  { key: 'h3', label: 'H3', title: '三级标题', kind: 'heading', level: 3 },
];

export function createMarkdownToolbar(textarea, options = {}) {
  const onError = typeof options.onError === 'function' ? options.onError : null;
  const host = document.createElement('div');
  host.className = 'md-toolbar';
  host.setAttribute('role', 'toolbar');
  host.setAttribute('aria-label', '便签 Markdown 格式');
  for (const spec of BUTTONS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'md-btn';
    button.dataset.md = spec.key;
    button.title = spec.title;
    button.setAttribute('aria-label', spec.title);
    button.textContent = spec.label;
    // 单字按钮（高/左/右/中/图）在版式上等于图标，英文界面也保留中文单字：
    // 换成 Left / Center 会把 24px 见方的按钮撑破，英文释义交给 title 与 aria-label。
    if (/^[\u4e00-\u9fa5]$/.test(spec.label)) button.setAttribute('data-i18n-skip', '');
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', () => {
      if (spec.kind === 'wrap') insertWrap(textarea, spec.before, spec.after, spec.placeholder);
      else if (spec.kind === 'heading') insertHeading(textarea, spec.level);
      else if (spec.kind === 'list') insertList(textarea);
      else if (spec.kind === 'align') insertAlign(textarea, spec.dir);
      else if (spec.kind === 'image') insertImage(textarea, onError);
      else if (spec.kind === 'emoji') openEmojiPicker({
        anchor: button,
        onPick: (mood) => insertPlain(textarea, mood, onError),
      });
    });
    host.append(button);
  }
  return host;
}
