/**
 * Tiny view renderer for the HTML views in `views/`.
 * Same syntax as the static prototype build:
 *   {{ path }}            escaped output
 *   {{{ path }}}          raw output
 *   {{> components/x }}   partial include
 *   {{#each path }}..{{/each}}   (with {{else}})
 *   {{#if path }}..{{else}}..{{/if}}
 *   {{#unless path }}..{{/unless}}
 *   ../path for the parent context, @index / @first / @last inside each
 */
import fs from 'node:fs';
import path from 'node:path';

const VIEWS_DIR = path.join(process.cwd(), 'views');
const compiled = new Map();

export function loadView(name) {
  if (compiled.has(name)) return compiled.get(name);
  const file = path.join(VIEWS_DIR, `${name}.html`);
  if (!fs.existsSync(file)) throw new Error(`View not found: ${name}`);
  const ast = parse(fs.readFileSync(file, 'utf8'), name);
  compiled.set(name, ast);
  return ast;
}

function parse(src, file) {
  const re = /\{\{\{([\s\S]*?)\}\}\}|\{\{([\s\S]*?)\}\}/g;
  const root = { children: [] };
  const stack = [{ node: root, list: root.children }];
  let cursor = 0;
  let match;

  while ((match = re.exec(src))) {
    const text = src.slice(cursor, match.index);
    if (text) stack[stack.length - 1].list.push({ type: 'text', value: text });
    cursor = re.lastIndex;

    const raw = match[1] !== undefined;
    const expr = (raw ? match[1] : match[2]).trim();
    const top = stack[stack.length - 1];

    if (expr.startsWith('#each ')) {
      const node = { type: 'each', path: expr.slice(6).trim(), children: [], elseChildren: [] };
      top.list.push(node);
      stack.push({ node, list: node.children, file });
    } else if (expr.startsWith('#if ')) {
      const node = { type: 'if', path: expr.slice(4).trim(), children: [], elseChildren: [] };
      top.list.push(node);
      stack.push({ node, list: node.children, file });
    } else if (expr.startsWith('#unless ')) {
      const node = { type: 'unless', path: expr.slice(8).trim(), children: [], elseChildren: [] };
      top.list.push(node);
      stack.push({ node, list: node.children, file });
    } else if (expr === 'else') {
      const entry = stack[stack.length - 1];
      if (!entry.node || !entry.node.elseChildren) throw new Error(`{{else}} outside a block in ${file}`);
      entry.list = entry.node.elseChildren;
    } else if (expr.startsWith('/')) {
      const closing = expr.slice(1).trim();
      const entry = stack.pop();
      if (!entry || !entry.node || entry.node.type !== closing) throw new Error(`Unexpected {{/${closing}}} in ${file}`);
    } else if (expr.startsWith('>')) {
      top.list.push({ type: 'include', name: expr.slice(1).trim() });
    } else {
      top.list.push({ type: 'var', path: expr, raw });
    }
  }

  if (stack.length !== 1) throw new Error(`Unclosed block in ${file}`);
  const text = src.slice(cursor);
  if (text) root.children.push({ type: 'text', value: text });
  return root;
}

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function lookup(ctx, rawPath) {
  let p = rawPath.trim();
  let scope = ctx;
  while (p.startsWith('../')) {
    scope = scope.parent || scope;
    p = p.slice(3);
  }
  if (p === 'this' || p === '.') return scope.data;
  let current = scope.data;
  for (const key of p.split('.')) {
    if (current == null) return '';
    current = current[key];
  }
  return current;
}

function truthy(value) {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'string') return value.length > 0;
  return Boolean(value);
}

function renderNodes(nodes, ctx) {
  let out = '';
  for (const node of nodes) out += renderNode(node, ctx);
  return out;
}

function renderNode(node, ctx) {
  switch (node.type) {
    case 'text':
      return node.value;
    case 'var': {
      const value = lookup(ctx, node.path);
      if (value == null) return '';
      return node.raw ? String(value) : escapeHtml(value);
    }
    case 'include':
      return renderNodes(loadView(node.name).children, ctx);
    case 'each': {
      const list = lookup(ctx, node.path);
      const items = Array.isArray(list) ? list : [];
      if (!items.length) return renderNodes(node.elseChildren, ctx);
      return items
        .map((item, index) => {
          const data =
            item && typeof item === 'object'
              ? { ...item, '@index': index, '@first': index === 0, '@last': index === items.length - 1 }
              : { value: item, '@index': index, '@first': index === 0, '@last': index === items.length - 1 };
          return renderNodes(node.children, { data, parent: ctx });
        })
        .join('');
    }
    case 'if': {
      const ok = truthy(lookup(ctx, node.path));
      return renderNodes(ok ? node.children : node.elseChildren, ctx);
    }
    case 'unless': {
      const ok = truthy(lookup(ctx, node.path));
      return renderNodes(ok ? node.elseChildren : node.children, ctx);
    }
    default:
      throw new Error(`Unknown node type ${node.type}`);
  }
}

export function renderView(view, data) {
  return renderNodes(loadView(view).children, { data, parent: null });
}
