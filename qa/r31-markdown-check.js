import assert from 'node:assert/strict';
import { renderMarkdown, stripMarkdown, handleMarkdownEnter } from '../app/core/markdown.js';

function ta(value, pos) {
  return {
    value,
    selectionStart: pos == null ? value.length : pos,
    selectionEnd: pos == null ? value.length : pos,
    focused: false,
    lastEvent: '',
    setRangeText(text, start, end) {
      this.value = this.value.slice(0, start) + text + this.value.slice(end);
      this.selectionStart = this.selectionEnd = start + text.length;
    },
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
    focus() { this.focused = true; },
    dispatchEvent(e) { this.lastEvent = e.type; return true; },
  };
}

assert.match(renderMarkdown('<img src=x onerror=alert(1)>'), /&lt;img/);
assert.ok(!renderMarkdown('<img src=x onerror=alert(1)>').includes('<img'), 'raw html escaped');
assert.ok(renderMarkdown('**粗** *斜* ~~删~~ __下__ ==高==').includes('<mark>高</mark>'));
assert.ok(renderMarkdown('![x](javascript:alert(1))').includes('x'));
assert.ok(!renderMarkdown('![x](javascript:alert(1))').includes('<img'));
assert.ok(renderMarkdown('![x](data:image/png;base64,AAAA)').includes('class="md-img"'));
assert.ok(renderMarkdown('# 一\n## 二\n### 三').includes('<h3'));
assert.ok(renderMarkdown('1. 甲\n2. 乙').includes('<ol'));
assert.ok(renderMarkdown(':::center\n居中\n:::').includes('md-center'));
assert.equal(stripMarkdown('**粗** ==高== [链](https://x.test)'), '粗 高 链');

let box = ta('1. 第一项', 6);
let ev = { key: 'Enter', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, preventDefault() { this.defaulted = true; } };
assert.equal(handleMarkdownEnter(ev, box), true);
assert.equal(box.value, '1. 第一项\n2. ');
assert.equal(box.selectionStart, 10);
assert.equal(box.lastEvent, 'input');

box = ta('1. ', 3);
ev = { key: 'Enter', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, preventDefault() { this.defaulted = true; } };
assert.equal(handleMarkdownEnter(ev, box), true);
assert.equal(box.value, '\n');
assert.equal(box.selectionStart, 1);

box = ta('- 不是序号', 6);
ev = { key: 'Enter', shiftKey: false };
assert.equal(handleMarkdownEnter(ev, box), false);

assert.ok(renderMarkdown('```\n<b>x</b>\n```').includes('&lt;b&gt;'));
console.log(JSON.stringify({ ok: true, checks: 15 }));
