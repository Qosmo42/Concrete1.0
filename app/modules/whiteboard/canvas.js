// Obsidian Canvas 导入：解析文本卡、分组框与连线，不把文件卡塞进白板。
// 输出使用 ref / fromRef / toRef，由白板页再换成自己的 n_ / e_ ID，避免外部 ID 冲突。
const NODE_MIN_W = 150;
const NODE_MAX_W = 520;
const NODE_MIN_H = 88;
const NODE_MAX_H = 360;
const GROUP_MIN_W = 260;
const GROUP_MAX_W = 2400;
const GROUP_MIN_H = 160;
const GROUP_MAX_H = 1800;
const NODE_COORD_MAX = 20000;
const NODE_COORD_MIN = -20000;
const NODE_TEXT_MAX = 1200;
const EDGE_LABEL_MAX = 30;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

const asNumber = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const asText = (value) => (typeof value === 'string' ? value.replace(/\r\n/g, '\n').replace(/\r/g, '\n') : '');

function parseJson(raw) {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch (e) {
      throw new Error('文件不是合法的 JSON');
    }
  }
  return raw;
}

/**
 * 解析 Obsidian .canvas JSON。
 * @param {string|object} raw 文件内容或已解析对象
 * @param {{maxNodes?:number,maxEdges?:number}} options 当前白板剩余容量
 * @returns {{nodes:Array,edges:Array,stats:Object}}
 */
export function parseCanvas(raw, options = {}) {
  const data = parseJson(raw);
  if (!data || typeof data !== 'object' || !Array.isArray(data.nodes)) {
    throw new Error('不是有效的 Obsidian Canvas：缺少 nodes 数组');
  }

  const maxNodes = Math.max(0, Math.floor(asNumber(options.maxNodes, 120)));
  const maxEdges = Math.max(0, Math.floor(asNumber(options.maxEdges, 200)));
  const sourceEdges = Array.isArray(data.edges) ? data.edges : [];
  const stats = {
    sourceNodes: data.nodes.length,
    sourceEdges: sourceEdges.length,
    skippedFile: 0,
    skippedGroup: 0,
    skippedEmpty: 0,
    skippedOther: 0,
    skippedDuplicate: 0,
    skippedCapacity: 0,
    skippedEdges: 0,
    truncatedTexts: 0,
  };

  // 先看哪些文本节点在外部 canvas 里参与了连线：连过线的按流程卡，孤立的按灵感卡。
  // 只统计「两端都是文本节点」的边，避免分组 / 文件节点的边把普通文本误判成流程。
  const textIds = new Set();
  for (const source of data.nodes) {
    if (!source || typeof source !== 'object') continue;
    const type = source.type || 'text';
    if (type === 'text' && source.id !== undefined) textIds.add(String(source.id));
  }
  const connected = new Set();
  for (const edge of sourceEdges) {
    if (!edge || typeof edge !== 'object') continue;
    const from = String(edge.fromNode ?? edge.from ?? '');
    const to = String(edge.toNode ?? edge.to ?? '');
    if (from && to && textIds.has(from) && textIds.has(to)) {
      connected.add(from);
      connected.add(to);
    }
  }

  const nodes = [];
  const nodeMap = new Map();
  for (const source of data.nodes) {
    if (!source || typeof source !== 'object') {
      stats.skippedOther += 1;
      continue;
    }
    const type = source.type || 'text';
    if (type === 'file') { stats.skippedFile += 1; continue; }
    if (type === 'group') {
      const ref = String(source.id ?? '');
      if (!ref) { stats.skippedOther += 1; continue; }
      if (nodeMap.has(ref)) { stats.skippedDuplicate += 1; continue; }
      if (nodes.length >= maxNodes) { stats.skippedCapacity += 1; continue; }
      const label = (asText(source.label) || asText(source.text)).replace(/\s+/g, ' ').trim().slice(0, 30) || '分组';
      const group = {
        ref,
        kind: 'group',
        x: Math.round(clamp(asNumber(source.x, 0), NODE_COORD_MIN, NODE_COORD_MAX)),
        y: Math.round(clamp(asNumber(source.y, 0), NODE_COORD_MIN, NODE_COORD_MAX)),
        w: Math.round(clamp(asNumber(source.width, 420), GROUP_MIN_W, GROUP_MAX_W)),
        h: Math.round(clamp(asNumber(source.height, 260), GROUP_MIN_H, GROUP_MAX_H)),
        text: label,
        done: false,
      };
      nodes.push(group);
      nodeMap.set(ref, group);
      continue;
    }
    if (type !== 'text') { stats.skippedOther += 1; continue; }

    const ref = String(source.id ?? '');
    if (!ref) { stats.skippedOther += 1; continue; }
    if (nodeMap.has(ref)) { stats.skippedDuplicate += 1; continue; }

    const text = asText(source.text);
    if (!text.trim()) { stats.skippedEmpty += 1; continue; }
    if (nodes.length >= maxNodes) { stats.skippedCapacity += 1; continue; }

    if (text.length > NODE_TEXT_MAX) stats.truncatedTexts += 1;
    const node = {
      ref,
      kind: connected.has(ref) ? 'step' : 'idea',
      x: Math.round(clamp(asNumber(source.x, 0), NODE_COORD_MIN, NODE_COORD_MAX)),
      y: Math.round(clamp(asNumber(source.y, 0), NODE_COORD_MIN, NODE_COORD_MAX)),
      w: Math.round(clamp(asNumber(source.width, connected.has(ref) ? 240 : 220), NODE_MIN_W, NODE_MAX_W)),
      h: Math.round(clamp(asNumber(source.height, 150), NODE_MIN_H, NODE_MAX_H)),
      text: text.slice(0, NODE_TEXT_MAX),
      done: false,
    };
    nodes.push(node);
    nodeMap.set(ref, node);
  }

  const edges = [];
  const seenPairs = new Set();
  for (const source of sourceEdges) {
    if (!source || typeof source !== 'object') continue;
    const fromRef = String(source.fromNode ?? source.from ?? '');
    const toRef = String(source.toNode ?? source.to ?? '');
    if (!fromRef || !toRef || fromRef === toRef) continue;
    if (!nodeMap.has(fromRef) || !nodeMap.has(toRef)) continue;
    if (nodeMap.get(fromRef).kind === 'group' || nodeMap.get(toRef).kind === 'group') continue;
    const pair = fromRef + '>' + toRef;
    if (seenPairs.has(pair)) continue;
    if (edges.length >= maxEdges) { stats.skippedEdges += 1; continue; }

    seenPairs.add(pair);
    const label = asText(source.label).replace(/\s+/g, ' ').trim().slice(0, EDGE_LABEL_MAX);
    const sideOf = (v) => (['top', 'right', 'bottom', 'left'].includes(v) ? v : '');
    const color = /^(?:[1-6]|#[0-9a-f]{6})$/i.test(String(source.color || '')) ? String(source.color).toLowerCase() : '';
    edges.push({
      ref: String(source.id ?? ''),
      fromRef,
      toRef,
      fromSide: sideOf(source.fromSide),
      toSide: sideOf(source.toSide),
      color,
      label,
    });
  }

  return { nodes, edges, stats };
}

/**
 * 把白板导出为 Obsidian Canvas 对象。
 * 保留卡片位置、尺寸、文字、分组框与连线标签；流程卡用绿色、灵感卡用橙色，导回 Obsidian 后仍能一眼区分。
 * @param {{title?:string,nodes?:Array,edges?:Array}} board
 * @returns {{nodes:Array,edges:Array}}
 */
export function buildCanvas(board) {
  const nodes = Array.isArray(board && board.nodes) ? board.nodes : [];
  const edges = Array.isArray(board && board.edges) ? board.edges : [];
  const ids = new Set(nodes.map(n => String(n.id)));
  return {
    nodes: nodes.map((node) => {
      if (node.kind === 'group') {
        return {
          id: String(node.id),
          type: 'group',
          label: asText(node.text),
          x: Math.round(asNumber(node.x, 0)),
          y: Math.round(asNumber(node.y, 0)),
          width: Math.round(clamp(asNumber(node.w, 420), GROUP_MIN_W, GROUP_MAX_W)),
          height: Math.round(clamp(asNumber(node.h, 260), GROUP_MIN_H, GROUP_MAX_H)),
        };
      }
      return {
        id: String(node.id),
        type: 'text',
        text: asText(node.text),
        x: Math.round(asNumber(node.x, 0)),
        y: Math.round(asNumber(node.y, 0)),
        width: Math.round(clamp(asNumber(node.w, 220), NODE_MIN_W, NODE_MAX_W)),
        height: Math.round(clamp(asNumber(node.h, 150), NODE_MIN_H, NODE_MAX_H)),
        color: node.kind === 'step' ? '4' : '2',
      };
    }),
    edges: edges
      .filter((edge) => {
        if (!edge || !ids.has(String(edge.from)) || !ids.has(String(edge.to))) return false;
        const from = nodes.find(n => String(n.id) === String(edge.from));
        const to = nodes.find(n => String(n.id) === String(edge.to));
        return from && to && from.kind !== 'group' && to.kind !== 'group';
      })
      .map((edge) => {
        const out = {
          id: String(edge.id || ('e_' + edge.from + '_' + edge.to)),
          fromNode: String(edge.from),
          toNode: String(edge.to),
        };
        if (['top', 'right', 'bottom', 'left'].includes(edge.fromSide)) out.fromSide = edge.fromSide;
        if (['top', 'right', 'bottom', 'left'].includes(edge.toSide)) out.toSide = edge.toSide;
        if (/^(?:[1-6]|#[0-9a-f]{6})$/i.test(String(edge.color || ''))) out.color = String(edge.color).toLowerCase();
        const label = asText(edge.label).replace(/\s+/g, ' ').trim().slice(0, EDGE_LABEL_MAX);
        if (label) out.label = label;
        return out;
      }),
  };
}
