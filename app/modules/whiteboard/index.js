// 实验白板：把实验流程、步骤状态和灵感放在同一张可拖拽画布上。
// 这是一个可关闭插件：只在白板页读写自己的 tools.whiteboard，不碰计时、任务、统计和便签。
import { el, clear, toast } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { uid } from '../../core/model.js';
import { renderMarkdown } from '../../core/markdown.js';
import { parseCanvas, buildCanvas } from './canvas.js';

const BOARDS_MAX = 8;
const NODES_MAX = 120;
const EDGES_MAX = 200;
const MIN_SCALE = 0.35;
const MAX_SCALE = 2.5;
const SNAP_GRID = 8;
const NODE_MIN_W = 150;
const NODE_MAX_W = 520;
const NODE_MIN_H = 88;
const NODE_MAX_H = 360;
const GROUP_MIN_W = 260;
const GROUP_MIN_H = 160;
const GROUP_MAX_W = 2400;
const GROUP_MAX_H = 1800;
const NODE_COORD_MAX = 20000;
const NODE_COORD_MIN = -20000;
const NODE_TEXT_MAX = 1200;
const SVG_NS = 'http://www.w3.org/2000/svg';
const EDGE_COLORS = {
  1: '#d85b52',
  2: '#d8953f',
  3: '#d7b53e',
  4: '#4f9d69',
  5: '#4f9aa8',
  6: '#8a6bb8',
};
const EDGE_SIDES = ['top', 'right', 'bottom', 'left'];
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const clone = (v) => JSON.parse(JSON.stringify(v));

function blankBoard(title = '实验白板') {
  const now = Date.now();
  return {
    id: uid('b_'),
    title: String(title || '实验白板').slice(0, 28),
    nodes: [],
    edges: [],
    createdAt: now,
    updatedAt: now,
  };
}

function blankNode(kind, x, y) {
  const isStep = kind === 'step';
  const isGroup = kind === 'group';
  return {
    id: uid('n_'),
    kind: isGroup ? 'group' : (isStep ? 'step' : 'idea'),
    x: Math.round(x),
    y: Math.round(y),
    w: isGroup ? 420 : (isStep ? 240 : 220),
    h: isGroup ? 260 : (isStep ? 136 : 150),
    text: '',
    done: false,
    doneAt: 0,
  };
}

function svgNode(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    node.setAttribute(k, v);
  }
  return node;
}

function blankEdge(from, to, fromSide = '', toSide = '') {
  return {
    id: uid('e_'),
    from,
    to,
    fromSide: EDGE_SIDES.includes(fromSide) ? fromSide : '',
    toSide: EDGE_SIDES.includes(toSide) ? toSide : '',
    color: '',
    label: '',
  };
}

function portPoint(node, side) {
  const cx = node.x + node.w / 2;
  const cy = node.y + node.h / 2;
  if (side === 'top') return { x: cx, y: node.y };
  if (side === 'right') return { x: node.x + node.w, y: cy };
  if (side === 'bottom') return { x: cx, y: node.y + node.h };
  return { x: node.x, y: cy };
}

function sideNormal(side) {
  if (side === 'top') return { x: 0, y: -1 };
  if (side === 'right') return { x: 1, y: 0 };
  if (side === 'bottom') return { x: 0, y: 1 };
  return { x: -1, y: 0 };
}

function nearestSide(node, point) {
  const dx = point.x - (node.x + node.w / 2);
  const dy = point.y - (node.y + node.h / 2);
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
}

function nodeInsideGroup(node, group) {
  if (!node || !group || node === group) return false;
  const cx = node.x + node.w / 2;
  const cy = node.y + node.h / 2;
  return cx >= group.x && cx <= group.x + group.w
    && cy >= group.y && cy <= group.y + group.h;
}

function groupMembers(group, nodes, includeGroups = false) {
  return (nodes || []).filter(node => {
    if (!includeGroups && node.kind === 'group') return false;
    return nodeInsideGroup(node, group);
  });
}

function edgePath(from, to, fromSide = '', toSide = '') {
  if (EDGE_SIDES.includes(fromSide) && EDGE_SIDES.includes(toSide)) {
    const start = portPoint(from, fromSide);
    const end = portPoint(to, toSide);
    const n1 = sideNormal(fromSide);
    const n2 = sideNormal(toSide);
    const bend = Math.max(42, Math.hypot(end.x - start.x, end.y - start.y) * 0.32);
    return {
      d: 'M' + start.x + ',' + start.y
        + ' C' + (start.x + n1.x * bend) + ',' + (start.y + n1.y * bend)
        + ' ' + (end.x + n2.x * bend) + ',' + (end.y + n2.y * bend)
        + ' ' + end.x + ',' + end.y,
      mx: (start.x + end.x) / 2,
      my: (start.y + end.y) / 2,
    };
  }

  const fc = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
  const tc = { x: to.x + to.w / 2, y: to.y + to.h / 2 };
  const horizontal = Math.abs(tc.x - fc.x) >= Math.abs(tc.y - fc.y);

  if (horizontal) {
    const right = tc.x >= fc.x;
    const sx = right ? from.x + from.w : from.x;
    const ex = right ? to.x : to.x + to.w;
    const sy = fc.y;
    const ey = tc.y;
    const bend = Math.max(40, Math.abs(ex - sx) * 0.42);
    return {
      d: 'M' + sx + ',' + sy + ' C' + (sx + (right ? bend : -bend)) + ',' + sy
        + ' ' + (ex - (right ? bend : -bend)) + ',' + ey + ' ' + ex + ',' + ey,
      mx: (sx + ex) / 2,
      my: (sy + ey) / 2,
    };
  }

  const down = tc.y >= fc.y;
  const sx = fc.x;
  const ex = tc.x;
  const sy = down ? from.y + from.h : from.y;
  const ey = down ? to.y : to.y + to.h;
  const bend = Math.max(34, Math.abs(ey - sy) * 0.42);
  return {
    d: 'M' + sx + ',' + sy + ' C' + sx + ',' + (sy + (down ? bend : -bend))
      + ' ' + ex + ',' + (ey - (down ? bend : -bend)) + ' ' + ex + ',' + ey,
    mx: (sx + ex) / 2,
    my: (sy + ey) / 2,
  };
}

let closeImportMask = null;

export default {
  id: 'whiteboard',
  title: '实验白板',
  icon: 'board',
  order: 7.5,
  canDisable: true,
  desc: '实验流程与灵感的自由画布',
  styles: ['./modules/whiteboard/view.css'],

  mount(root, ctx) {
    // ---------- 数据 ----------
    const readBoards = () => {
      const raw = ctx.data && ctx.data.tools && ctx.data.tools.whiteboard;
      const list = Array.isArray(raw && raw.boards) ? raw.boards : [];
      return list.map(clone);
    };

    let boards = readBoards();
    let needsFirstSave = false;
    if (!boards.length) {
      boards.push(blankBoard());
      needsFirstSave = true;
    }

    let activeId = String(ctx.ui.get('whiteboardBoard', '') || '');
    if (!boards.some(b => b.id === activeId)) activeId = boards[0].id;
    let board = boards.find(b => b.id === activeId) || boards[0];

    const storedViewFor = (id) => {
      const map = ctx.ui.get('whiteboardViews', {});
      const v = map && typeof map === 'object' ? map[id] : null;
      if (!v || typeof v !== 'object') return null;
      const x = Number(v.x);
      const y = Number(v.y);
      const scale = Number(v.scale);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(scale)) return null;
      return { x, y, scale: clamp(scale, MIN_SCALE, MAX_SCALE) };
    };
    const storedView = storedViewFor(activeId);
    let view = storedView || { x: 120, y: 80, scale: 1 };
    let selectedEdge = '';
    let selectedAnchor = '';
    let connectFrom = '';
    let saveTimer = null;
    let viewTimer = null;
    let queryTimer = null;
    let disposed = false;
    let zCounter = 10;
    let pan = null;
    let marquee = null;
    let suppressCardClickUntil = 0;
    let gridOn = ctx.ui.get('whiteboardGrid', true) !== false;
    let focusMode = false;
    let fsOwned = false;

    // 搜索词按白板分别记录。它不是业务数据，和当前板、网格、筛选一样只存 settings.ui。
    const readQueryMap = () => {
      const raw = ctx.ui.get('whiteboardQueries', {});
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
      const out = {};
      for (const [id, value] of Object.entries(raw)) {
        const text = typeof value === 'string' ? value.trim().slice(0, 80) : '';
        if (text) out[id] = text;
      }
      return out;
    };
    const storedQueries = readQueryMap();
    let query = String(storedQueries[activeId] || '');
    let kindFilter = String(ctx.ui.get('whiteboardFilter', 'all') || 'all');
    if (!['all', 'step', 'idea', 'undone'].includes(kindFilter)) kindFilter = 'all';
    let renamingBoardId = '';
    const selectedIds = new Set();
    const historyByBoard = new Map();
    const HISTORY_MAX = 20;
    const HISTORY_BOARD_MAX = 2;
    const snapValue = (v) => (gridOn ? Math.round(v / SNAP_GRID) * SNAP_GRID : Math.round(v));

    // ---------- 保存 ----------
    const persistNow = (reason = 'whiteboard:save') => {
      if (disposed && !boards.length) return;
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      if (!board) return;
      board.updatedAt = Date.now();
      const snapshot = clone(boards);
      try {
        ctx.save(reason, (d) => {
          if (!d.tools || typeof d.tools !== 'object') d.tools = {};
          d.tools.whiteboard = { boards: snapshot };
        });
      } catch (e) {
        console.error('[whiteboard] save failed', e);
      }
    };

    const scheduleSave = (reason = 'whiteboard:text') => {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveTimer = null;
        persistNow(reason);
      }, 420);
    };

    // 画布位置 / 缩放属于“界面调整”，和当前板、网格、筛选一样写进设置存档。
    const saveViewNow = () => {
      if (!board || disposed) return;
      if (viewTimer) {
        clearTimeout(viewTimer);
        viewTimer = null;
      }
      const map = ctx.ui.get('whiteboardViews', {});
      const next = (map && typeof map === 'object' && !Array.isArray(map))
        ? Object.fromEntries(Object.entries(map)) : {};
      next[board.id] = {
        x: Math.round(view.x),
        y: Math.round(view.y),
        scale: Math.round(view.scale * 1000) / 1000,
      };
      try {
        ctx.ui.set({ whiteboardViews: next });
      } catch (e) {
        console.error('[whiteboard] save view failed', e);
      }
    };

    const scheduleViewSave = () => {
      if (disposed) return;
      if (viewTimer) clearTimeout(viewTimer);
      viewTimer = setTimeout(() => {
        viewTimer = null;
        saveViewNow();
      }, 260);
    };

    const dropStoredView = (id) => {
      const map = ctx.ui.get('whiteboardViews', {});
      if (!map || typeof map !== 'object' || !Object.prototype.hasOwnProperty.call(map, id)) return;
      const next = Object.fromEntries(Object.entries(map));
      delete next[id];
      try {
        ctx.ui.set({ whiteboardViews: next });
      } catch (e) {
        console.error('[whiteboard] drop view failed', e);
      }
    };

    const saveQueryNow = (id = activeId, value = query) => {
      if (!id || disposed) return;
      if (queryTimer) {
        clearTimeout(queryTimer);
        queryTimer = null;
      }
      try {
        const next = readQueryMap();
        const text = String(value || '').trim().slice(0, 80);
        if (text) next[id] = text;
        else delete next[id];
        ctx.ui.set({ whiteboardQueries: next });
      } catch (e) {
        console.error('[whiteboard] save query failed', e);
      }
    };

    const scheduleQuerySave = () => {
      if (disposed) return;
      if (queryTimer) clearTimeout(queryTimer);
      queryTimer = setTimeout(() => {
        queryTimer = null;
        saveQueryNow();
      }, 380);
    };

    const dropStoredQuery = (id) => {
      if (!id) return;
      if (queryTimer) {
        clearTimeout(queryTimer);
        queryTimer = null;
      }
      const map = readQueryMap();
      if (!Object.prototype.hasOwnProperty.call(map, id)) return;
      delete map[id];
      try {
        ctx.ui.set({ whiteboardQueries: map });
      } catch (e) {
        console.error('[whiteboard] drop query failed', e);
      }
    };

    // ---------- 撤销 / 重做 ----------
    const snapshotBoard = () => (board ? {
      title: board.title,
      nodes: clone(board.nodes),
      edges: clone(board.edges),
      updatedAt: board.updatedAt,
    } : null);

    const historyState = (id = board && board.id) => {
      if (!id) return { undo: [], redo: [] };
      if (!historyByBoard.has(id)) historyByBoard.set(id, { undo: [], redo: [] });
      return historyByBoard.get(id);
    };

    const pushHistory = (before) => {
      if (!before || !board) return;
      const h = historyState();
      h.undo.push(before);
      if (h.undo.length > HISTORY_MAX) h.undo.shift();
      h.redo.length = 0;
      // 只在内存里保留最近两张板的撤销栈，切板多了也不会把旧节点快照一直攒着。
      while (historyByBoard.size > HISTORY_BOARD_MAX) {
        const victim = Array.from(historyByBoard.keys()).find(id => id !== board.id);
        if (!victim) break;
        historyByBoard.delete(victim);
      }
      paintHistory();
    };

    const restoreSnapshot = (snap) => {
      if (!snap || !board) return;
      const keepId = board.id;
      Object.assign(board, clone(snap), { id: keepId });
      selectedIds.clear();
      selectedEdge = '';
      selectedAnchor = '';
      cancelLink();
      renderTabs();
      renderNodes();
      renderEdges();
      updateMeta();
      persistNow('whiteboard:history');
    };

    const undo = () => {
      const h = historyState();
      if (!h.undo.length) {
        toast('没有可以撤销的操作', 1600);
        return;
      }
      h.redo.push(snapshotBoard());
      restoreSnapshot(h.undo.pop());
      paintHistory();
    };

    const redo = () => {
      const h = historyState();
      if (!h.redo.length) {
        toast('没有可以重做的操作', 1600);
        return;
      }
      h.undo.push(snapshotBoard());
      restoreSnapshot(h.redo.pop());
      paintHistory();
    };

    // ---------- 页面骨架 ----------
    const boardTabs = el('div', { class: 'wb-board-tabs', role: 'tablist', 'aria-label': '白板标签' });
    const newBoardBtn = el('button', { class: 'wb-tab wb-tab-add', type: 'button', title: '新建一张白板' }, [
      el('span', { html: icon('plus') }),
      el('span', { class: 'wb-tab-add-text', text: '新建' }),
    ]);
    const deleteBoardBtn = el('button', { class: 'wb-tabs-del', type: 'button', title: '删除当前白板' }, [
      el('span', { html: icon('trash') }),
    ]);
    const tabsBar = el('div', { class: 'wb-board-tabs-bar' }, [
      el('div', { class: 'wb-tabs-scroll' }, [boardTabs, newBoardBtn]),
      deleteBoardBtn,
    ]);

    const boardMeta = el('span', { class: 'wb-board-meta', text: '' });
    const searchInput = el('input', {
      type: 'search',
      class: 'input wb-search-input',
      placeholder: '搜索卡片内容…',
      value: query,
      'aria-label': '搜索白板卡片内容',
    });
    const searchCount = el('span', { class: 'wb-search-count', text: '' });
    const searchWrap = el('div', { class: 'wb-search' }, [
      el('span', { class: 'wb-search-ico', html: icon('search') }),
      searchInput,
      searchCount,
    ]);
    const filterSelect = el('select', { class: 'input wb-filter-select', 'aria-label': '筛选卡片' }, [
      el('option', { value: 'all', text: '全部卡片' }),
      el('option', { value: 'step', text: '只看流程' }),
      el('option', { value: 'idea', text: '只看灵感' }),
      el('option', { value: 'undone', text: '只看未完成' }),
    ]);
    const undoBtn = el('button', { class: 'wb-mini-btn', type: 'button', title: '撤销（Ctrl+Z）' }, [
      el('span', { html: icon('undo') }),
    ]);
    const redoBtn = el('button', { class: 'wb-mini-btn', type: 'button', title: '重做（Ctrl+Shift+Z）' }, [
      el('span', { html: icon('redo') }),
    ]);

    const addIdeaBtn = el('button', { class: 'btn btn-sm wb-add-idea', type: 'button', title: '新建一张灵感卡' }, [
      el('span', { html: icon('note') }),
      el('span', { text: '灵感卡' }),
    ]);
    const addStepBtn = el('button', { class: 'btn btn-sm wb-add-step', type: 'button', title: '新建一张流程步骤卡' }, [
      el('span', { html: icon('tasks') }),
      el('span', { text: '流程卡' }),
    ]);
    const duplicateBtn = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', title: '复制选中的卡片（Ctrl+D）', disabled: true }, [
      el('span', { html: icon('copy') }),
      el('span', { text: '复制' }),
    ]);
    const groupBtn = el('button', {
      class: 'btn btn-ghost btn-sm wb-group-btn', type: 'button', disabled: true,
      title: '把选中的两张以上卡片框进一个分组（Shift 多选）',
    }, [
      el('span', { html: icon('folder') }),
      el('span', { text: '分组' }),
    ]);
    const fitBtn = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', title: '把所有卡片放进视野' }, [
      el('span', { html: icon('target') }),
      el('span', { text: '整理视图' }),
    ]);
    const importBtn = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', title: '导入 Obsidian .canvas 文件' }, [
      el('span', { html: icon('upload') }),
      el('span', { text: '导入' }),
    ]);
    const exportBtn = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', title: '导出为 Obsidian .canvas 文件' }, [
      el('span', { html: icon('download') }),
      el('span', { text: '导出' }),
    ]);
    const gridBtn = el('button', {
      class: 'btn btn-ghost btn-sm wb-grid-toggle' + (gridOn ? ' is-on' : ''),
      type: 'button',
      'aria-pressed': gridOn ? 'true' : 'false',
      title: gridOn ? '网格吸附已开启（8px），点击关闭' : '网格吸附已关闭，点击开启（8px）',
    }, [
      el('span', { html: icon('grid') }),
      el('span', { text: '网格' }),
    ]);
    const fsBtn = el('button', {
      class: 'btn btn-ghost btn-sm wb-fs-toggle',
      type: 'button',
      'aria-pressed': 'false',
      title: '全屏编辑白板（Esc 退出）',
    }, [
      el('span', { html: icon('expand') }),
      el('span', { class: 'wb-fs-label', text: '全屏' }),
    ]);
    const importInput = el('input', {
      type: 'file',
      accept: '.canvas,application/json',
      class: 'wb-file-input',
      tabindex: '-1',
      'aria-hidden': 'true',
    });
    const zoomOutBtn = el('button', { class: 'wb-zoom-btn', type: 'button', title: '缩小', text: '−' });
    const zoomInBtn = el('button', { class: 'wb-zoom-btn', type: 'button', title: '放大', text: '+' });
    const zoomLabel = el('span', { class: 'wb-zoom-label', text: '100%' });

    const edgeLayer = svgNode('svg', { class: 'wb-edges', width: '1', height: '1', 'aria-hidden': 'true' });
    // 箭头 marker 只建一次：拖动节点时每帧重绘连线，不再反复创建 / 丢弃 8 个 defs 节点。
    const edgeDefs = svgNode('defs');
    const markerColors = [['wb-arrow', '#3f8f5b'], ...Object.entries(EDGE_COLORS).map(([code, color]) => ['wb-arrow-' + code, color])];
    for (const [id, color] of markerColors) {
      const marker = svgNode('marker', {
        id, viewBox: '0 0 16 16', refX: '14.1', refY: '8',
        markerWidth: '16', markerHeight: '16', orient: 'auto-start-reverse', markerUnits: 'userSpaceOnUse',
      });
      marker.append(svgNode('path', { d: 'M1,1 L14.2,8 L1,15 Z', fill: color }));
      edgeDefs.append(marker);
    }
    edgeLayer.append(edgeDefs);
    // 分组底框单独一层：组背景在连线下方，卡片在连线上方。
    // 这样组内卡片之间的线不会被半透明分组底框盖住。
    const groupLayer = el('div', { class: 'wb-groups' });
    const nodeLayer = el('div', { class: 'wb-nodes' });
    const world = el('div', { class: 'wb-world' }, [groupLayer, edgeLayer, nodeLayer]);
    const edgeVisualByEdge = new Map();
    const cardElById = (id) => groupLayer.querySelector('[data-node="' + id + '"]')
      || nodeLayer.querySelector('[data-node="' + id + '"]');
    const allCardEls = () => [
      ...groupLayer.querySelectorAll('.wb-node'),
      ...nodeLayer.querySelectorAll('.wb-node'),
    ];
    const viewport = el('div', {
      class: 'wb-viewport',
      tabindex: '0',
      'aria-label': '实验白板画布，左键拖出多选框，右键拖动平移，Ctrl + 滚轮缩放',
    }, [world]);

    const empty = el('div', { class: 'wb-empty' }, [
      el('h3', { text: '这块板还是空的' }),
      el('p', { text: '先放一张流程卡，把下一步写下来；灵感来了就丢一张灵感卡在旁边。卡片支持 Markdown，也可以直接导入 Obsidian Canvas。' }),
      el('div', { class: 'wb-empty-acts' }, [
        el('button', { class: 'btn btn-sm wb-add-step', type: 'button', text: '放一张流程卡' }),
        el('button', { class: 'btn btn-sm wb-add-idea', type: 'button', text: '放一张灵感卡' }),
      ]),
    ]);

    // 选中连线后浮出的小工具条。它放在 viewport 里而不是 world 里，
    // 这样缩放画布时按钮尺寸不变，始终好点。
    const edgeToolsEdit = el('button', {
      class: 'wb-edge-tool', type: 'button', title: '修改这条连线的标签',
    }, [el('span', { html: icon('edit') }), el('span', { text: '改标签' })]);
    const edgeToolsDeleteLabel = el('button', {
      class: 'wb-edge-tool', type: 'button', title: '删除标签，保留这条线',
    }, [el('span', { html: icon('close') }), el('span', { text: '删标签' })]);
    const edgeToolsDeleteEdge = el('button', {
      class: 'wb-edge-tool is-danger', type: 'button', title: '删除整条连线',
    }, [el('span', { html: icon('trash') }), el('span', { text: '删线' })]);
    const edgeColorWrap = el('div', { class: 'wb-edge-colors', role: 'group', 'aria-label': '连线颜色' }, [
      el('button', {
        class: 'wb-edge-color is-auto', type: 'button', title: '跟随主题色',
        dataset: { color: '' }, 'aria-label': '跟随主题色',
      }),
      ...Object.entries(EDGE_COLORS).map(([code, color]) => el('button', {
        class: 'wb-edge-color', type: 'button', title: '连线颜色 ' + code,
        dataset: { color: code }, 'aria-label': '连线颜色 ' + code,
        style: '--edge-color:' + color,
      })),
    ]);
    const edgeTools = el('div', {
      class: 'wb-edge-tools', role: 'toolbar', 'aria-label': '连线操作',
    }, [edgeToolsEdit, edgeToolsDeleteLabel, edgeColorWrap, edgeToolsDeleteEdge]);
    edgeTools.hidden = true;
    edgeToolsDeleteLabel.hidden = true;

    const nodeToolsEdit = el('button', {
      class: 'wb-node-tool', type: 'button', title: '编辑这张卡片的 Markdown',
    }, [el('span', { html: icon('edit') }), el('span', { text: '编辑' })]);
    const nodeToolsDone = el('button', {
      class: 'wb-node-tool', type: 'button', title: '标记完成',
    }, [el('span', { html: icon('check') }), el('span', { text: '完成' })]);
    const nodeToolsDup = el('button', {
      class: 'wb-node-tool', type: 'button', title: '复制这张卡片',
    }, [el('span', { html: icon('copy') }), el('span', { text: '复制' })]);
    const nodeToolsDel = el('button', {
      class: 'wb-node-tool is-danger', type: 'button', title: '删除这张卡片',
    }, [el('span', { html: icon('trash') }), el('span', { text: '删除' })]);
    const nodeTools = el('div', {
      class: 'wb-node-tools', role: 'toolbar', 'aria-label': '卡片操作',
    }, [nodeToolsEdit, nodeToolsDone, nodeToolsDup, nodeToolsDel]);
    nodeTools.hidden = true;
    nodeTools.addEventListener('pointerdown', (e) => e.stopPropagation());
    viewport.append(empty, edgeTools, nodeTools);

    const toolbar = el('div', { class: 'wb-toolbar' }, [
      el('div', { class: 'wb-toolbar-main' }, [
        addStepBtn,
        addIdeaBtn,
        el('span', { class: 'wb-toolbar-sep' }),
        duplicateBtn,
        groupBtn,
        fitBtn,
        importBtn,
        exportBtn,
        gridBtn,
        fsBtn,
      ]),
      el('div', { class: 'wb-zoom' }, [zoomOutBtn, zoomLabel, zoomInBtn]),
    ]);
    const filterBar = el('div', { class: 'wb-filterbar' }, [
      boardMeta,
      searchWrap,
      filterSelect,
      undoBtn,
      redoBtn,
    ]);

    const HINT_DEFAULT = '左键拖空白框选 · 右键拖动平移 · 双击空白新建流程卡 · Shift 多选后点“分组” · 拖四边端口连到目标端口 · 双击正文编辑，支持 $公式$';
    const HINT_LINK = '已选中起点：再点另一张卡片完成连线 · 点空白或 Esc 取消';
    const footHint = el('span', { class: 'wb-foot-hint', text: HINT_DEFAULT });
    const shell = el('div', { class: 'wb-shell' }, [toolbar, filterBar, viewport, footHint, importInput]);
    const page = el('div', { class: 'page wb-page' }, [
      el('header', { class: 'page-head wb-head' }, [
        el('div', { class: 'wb-head-main' }, [
          el('h1', { text: '实验白板' }),
          el('p', { text: '一张板就是一次实验：流程卡记步骤，灵感卡记想法；顶部标签像文件夹一样切换不同实验。' }),
        ]),
      ]),
      tabsBar,
      shell,
    ]);
    root.append(page);

    // ---------- 视图 ----------
    const applyView = () => {
      world.style.transform = 'translate(' + view.x + 'px, ' + view.y + 'px) scale(' + view.scale + ')';
      zoomLabel.textContent = Math.round(view.scale * 100) + '%';
      const gap = Math.max(8, 24 * view.scale);
      viewport.style.backgroundSize = gap + 'px ' + gap + 'px';
      viewport.style.backgroundPosition = view.x + 'px ' + view.y + 'px';
      placeEdgeTools();
      placeNodeTools();
    };

    const worldCenter = () => {
      const vw = viewport.clientWidth || 0;
      const vh = viewport.clientHeight || 0;
      return {
        x: ((vw / 2) - view.x) / view.scale,
        y: ((vh / 2) - view.y) / view.scale,
      };
    };

    const recenterTo = (center) => {
      requestAnimationFrame(() => {
        if (disposed) return;
        const vw = viewport.clientWidth;
        const vh = viewport.clientHeight;
        if (!vw || !vh) return;
        view.x = (vw / 2) - center.x * view.scale;
        view.y = (vh / 2) - center.y * view.scale;
        applyView();
      });
    };

    const syncFocusUI = () => {
      fsBtn.classList.toggle('is-on', focusMode);
      fsBtn.setAttribute('aria-pressed', focusMode ? 'true' : 'false');
      fsBtn.title = focusMode ? '退出全屏，回到普通页面（Esc）' : '全屏编辑白板（Esc 退出）';
      const label = fsBtn.querySelector('.wb-fs-label');
      if (label) label.textContent = focusMode ? '退出全屏' : '全屏';
    };

    const enterFocus = async (withSystem = true) => {
      if (focusMode) return;
      const center = worldCenter();
      focusMode = true;
      document.body.classList.add('wb-focus');
      syncFocusUI();
      recenterTo(center);
      try {
        // 合成 click（自动化验收）不触发系统全屏，避免测试环境真的切到全屏。
        if (withSystem && !document.fullscreenElement) {
          fsOwned = true;
          await document.documentElement.requestFullscreen();
        }
      } catch (e) {
        fsOwned = false;
      }
    };

    const exitFocus = async () => {
      if (!focusMode) return;
      const center = worldCenter();
      focusMode = false;
      document.body.classList.remove('wb-focus');
      syncFocusUI();
      recenterTo(center);
      try {
        if (fsOwned && document.fullscreenElement) await document.exitFullscreen();
      } catch (e) { /* 忽略 */ }
      fsOwned = false;
    };

    const onFullscreenChange = () => {
      if (!focusMode) return;
      if (!document.fullscreenElement) {
        // 浏览器按 Esc 会先退出系统全屏；这里同步收回专注布局。
        const center = worldCenter();
        focusMode = false;
        document.body.classList.remove('wb-focus');
        syncFocusUI();
        recenterTo(center);
      } else {
        recenterTo(worldCenter());
      }
    };

    ctx.listen(document, 'fullscreenchange', onFullscreenChange);
    fsBtn.addEventListener('click', (e) => {
      if (focusMode) exitFocus();
      else enterFocus(!e || e.isTrusted !== false);
    });


    const nodeBounds = () => {
      if (!board.nodes.length) return null;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const n of board.nodes) {
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + n.w);
        maxY = Math.max(maxY, n.y + n.h);
      }
      return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
    };

    const fitView = () => {
      const vw = viewport.clientWidth;
      const vh = viewport.clientHeight;
      if (!vw || !vh) return;
      const b = nodeBounds();
      if (!b) {
        view = { x: Math.round(vw / 2), y: Math.round(vh / 2), scale: 1 };
        applyView();
        scheduleViewSave();
        return;
      }
      const pad = 72;
      const scale = clamp(Math.min((vw - pad * 2) / Math.max(b.w, 1), (vh - pad * 2) / Math.max(b.h, 1)), MIN_SCALE, 1.35);
      view.x = Math.round((vw - b.w * scale) / 2 - b.minX * scale);
      view.y = Math.round((vh - b.h * scale) / 2 - b.minY * scale);
      view.scale = scale;
      applyView();
      scheduleViewSave();
    };

    const zoomAt = (clientX, clientY, factor) => {
      const rect = viewport.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const wx = (sx - view.x) / view.scale;
      const wy = (sy - view.y) / view.scale;
      const next = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE);
      if (next === view.scale) return;
      view.scale = next;
      view.x = sx - wx * next;
      view.y = sy - wy * next;
      applyView();
      scheduleViewSave();
    };

    // ---------- 状态 ----------
    const formatDoneTime = (ts) => {
      if (!ts) return '';
      const d = new Date(ts);
      if (Number.isNaN(d.getTime())) return '';
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mi = String(d.getMinutes()).padStart(2, '0');
      return mm + '-' + dd + ' ' + hh + ':' + mi;
    };

    const filterMatch = (node) => {
      if (!node) return false;
      const q = query ? query.toLowerCase() : '';
      if (node.kind === 'group') {
        return kindFilter === 'all' && (!q || String(node.text || '').toLowerCase().includes(q));
      }
      if (kindFilter === 'step' && node.kind !== 'step') return false;
      if (kindFilter === 'idea' && node.kind !== 'idea') return false;
      if (kindFilter === 'undone' && !(node.kind === 'step' && !node.done)) return false;
      if (!q) return true;
      return String(node.text || '').toLowerCase().includes(q);
    };

    const paintHistory = () => {
      const h = historyState();
      undoBtn.disabled = !h.undo.length;
      redoBtn.disabled = !h.redo.length;
    };

    const paintFilter = () => {
      const cards = board ? board.nodes.filter(n => n.kind !== 'group') : [];
      const total = cards.length;
      const matched = cards.filter(filterMatch).length;
      const active = !!query || kindFilter !== 'all';
      searchCount.textContent = active ? matched + '/' + total : '';
      searchCount.classList.toggle('is-zero', active && matched === 0);
      filterSelect.value = kindFilter;
    };

    const paintSelection = () => {
      if (board) {
        for (const id of Array.from(selectedIds)) {
          if (!board.nodes.some(n => n.id === id)) selectedIds.delete(id);
        }
      }
      if (selectedIds.size === 1) {
        if (!selectedIds.has(selectedAnchor)) selectedAnchor = Array.from(selectedIds)[0];
      } else {
        selectedAnchor = '';
      }
      duplicateBtn.disabled = selectedIds.size === 0;
      const pickedCards = board ? board.nodes.filter(n => selectedIds.has(n.id) && n.kind !== 'group') : [];
      groupBtn.disabled = pickedCards.length < 2;
      groupBtn.title = pickedCards.length >= 2
        ? '把选中的 ' + pickedCards.length + ' 张卡片框进一个分组'
        : 'Shift 多选两张以上卡片后可以分组';
      for (const nodeEl of allCardEls()) {
        const on = selectedIds.has(nodeEl.dataset.node);
        nodeEl.classList.toggle('is-selected', on);
        const hint = nodeEl.querySelector('.wb-head-hint');
        if (hint) hint.textContent = on ? '选中' : '';
      }
      placeNodeTools();
    };

    const selectedNode = () => {
      if (!board || selectedIds.size !== 1) return null;
      return board.nodes.find(n => n.id === selectedAnchor) || null;
    };

    function placeNodeTools() {
      const node = selectedNode();
      if (!node || !world.isConnected) {
        nodeTools.hidden = true;
        return;
      }
      const card = cardElById(node.id);
      if (!card) {
        nodeTools.hidden = true;
        return;
      }
      const vr = viewport.getBoundingClientRect();
      const cr = card.getBoundingClientRect();
      const isGroup = node.kind === 'group';
      nodeToolsDone.hidden = isGroup || node.kind !== 'step';
      nodeToolsDup.hidden = isGroup;
      nodeToolsEdit.title = isGroup ? '修改分组名称' : '编辑这张卡片的 Markdown';
      nodeToolsDone.classList.toggle('is-on', !!node.done);
      nodeToolsDone.querySelector('span:last-child').textContent = node.done ? '取消完成' : '完成';
      nodeToolsEdit.querySelector('span:last-child').textContent = isGroup
        ? '改名'
        : (card.classList.contains('is-editing') ? '预览' : '编辑');
      nodeTools.hidden = false;
      const tw = nodeTools.offsetWidth || 220;
      const th = nodeTools.offsetHeight || 30;
      let left = cr.left - vr.left + cr.width / 2 - tw / 2;
      let top = cr.top - vr.top - th - 8;
      if (top < 8) top = cr.top - vr.top + cr.height + 8;
      left = clamp(left, 8, Math.max(8, vr.width - tw - 8));
      top = clamp(top, 8, Math.max(8, vr.height - th - 8));
      nodeTools.style.left = Math.round(left) + 'px';
      nodeTools.style.top = Math.round(top) + 'px';
    }

    nodeToolsEdit.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const node = selectedNode();
      if (!node) return;
      if (node.kind === 'group') {
        renameGroup(node);
        return;
      }
      const card = cardElById(node.id);
      if (card && card._ff) card._ff.edit();
    });
    nodeToolsDone.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const node = selectedNode();
      const card = node && cardElById(node.id);
      if (node && card) syncDone(node, card, !node.done);
    });
    nodeToolsDup.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const node = selectedNode();
      if (!node) return;
      selectedIds.clear();
      selectedIds.add(node.id);
      selectedAnchor = node.id;
      duplicateSelected();
    });
    nodeToolsDel.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const node = selectedNode();
      if (node) removeNode(node);
    });

    const paintGroupCounts = () => {
      if (!board) return;
      for (const card of groupLayer.querySelectorAll('.wb-node.is-group')) {
        const node = board.nodes.find(n => n.id === card.dataset.node);
        if (!node) continue;
        const count = groupMembers(node, board.nodes).length;
        const badge = card.querySelector('.wb-group-count');
        if (badge) badge.textContent = count ? count + ' 张' : '空分组';
      }
    };

    let groupCountsRaf = 0;
    const scheduleGroupCounts = () => {
      if (groupCountsRaf || disposed) return;
      groupCountsRaf = requestAnimationFrame(() => {
        groupCountsRaf = 0;
        if (!disposed) paintGroupCounts();
      });
    };

    const updateMeta = () => {
      if (!board) return;
      const cards = board.nodes.filter(n => n.kind !== 'group');
      const groups = board.nodes.filter(n => n.kind === 'group');
      const done = cards.filter(n => n.kind === 'step' && n.done).length;
      const steps = cards.filter(n => n.kind === 'step').length;
      boardMeta.textContent = cards.length + ' 张卡片'
        + (groups.length ? ' · ' + groups.length + ' 个分组' : '')
        + ' · ' + board.edges.length + ' 条连线'
        + (steps ? ' · ' + done + '/' + steps + ' 步完成' : ' · 暂无流程步骤');
      empty.classList.toggle('is-visible', board.nodes.length === 0);
      paintFilter();
      paintSelection();
      paintHistory();
      paintGroupCounts();
    };

    const renderTabs = () => {
      clear(boardTabs);
      for (const b of boards) {
        const active = b.id === board.id;
        const tab = el('button', {
          class: 'wb-tab' + (active ? ' is-active' : ''),
          type: 'button',
          role: 'tab',
          'aria-selected': active ? 'true' : 'false',
          title: b.title + ' · 双击标签重命名',
          'data-board': b.id,
        }, [
          el('span', { class: 'wb-tab-ico', html: icon('folder') }),
          el('span', { class: 'wb-tab-name', text: b.title }),
        ]);
        if (active) {
          const pencil = el('span', { class: 'wb-tab-pencil', html: icon('edit'), title: '重命名这张白板' });
          pencil.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            startRenameBoard(b.id);
          });
          tab.append(pencil);
        }
        tab.addEventListener('click', () => {
          if (b.id !== board.id) switchBoard(b.id);
        });
        tab.addEventListener('dblclick', (e) => {
          e.preventDefault();
          if (b.id === board.id) startRenameBoard(b.id);
        });
        boardTabs.append(tab);
      }
    };

    const startRenameBoard = (id) => {
      const target = boards.find(x => x.id === id);
      const tab = boardTabs.querySelector('[data-board="' + id + '"]');
      if (!target || !tab) return;
      if (target.id !== board.id) {
        switchBoard(target.id);
        window.setTimeout(() => startRenameBoard(target.id), 0);
        return;
      }
      if (renamingBoardId) return;
      renamingBoardId = id;
      const name = tab.querySelector('.wb-tab-name');
      if (!name) { renamingBoardId = ''; return; }
      const input = el('input', {
        class: 'wb-tab-input',
        type: 'text',
        maxlength: '28',
        value: target.title,
        'aria-label': '重命名白板',
      });
      name.replaceWith(input);
      const pencil = tab.querySelector('.wb-tab-pencil');
      if (pencil) pencil.hidden = true;
      input.focus();
      input.select();
      let settled = false;
      const finish = (save) => {
        if (settled) return;
        settled = true;
        const before = snapshotBoard();
        const next = save ? input.value.replace(/\s+/g, ' ').trim().slice(0, 28) : '';
        if (save && next && next !== target.title) {
          target.title = next;
          board.updatedAt = Date.now();
          pushHistory(before);
          persistNow('whiteboard:rename');
          toast('已重命名为「' + next + '」', 1600);
        }
        renamingBoardId = '';
        renderTabs();
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(true); }
        else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      });
      input.addEventListener('blur', () => finish(true));
      input.addEventListener('click', e => e.stopPropagation());
      input.addEventListener('dblclick', e => e.stopPropagation());
    };

    const setLinking = (on) => {
      viewport.classList.toggle('is-linking', !!on);
      footHint.textContent = on ? HINT_LINK : HINT_DEFAULT;
      for (const nodeEl of allCardEls()) {
        const isSource = on && nodeEl.dataset.node === connectFrom;
        nodeEl.classList.toggle('is-connecting', isSource);
        const link = nodeEl.querySelector('.wb-link');
        if (link) link.classList.toggle('is-on', isSource);
      }
    };

    const cancelLink = () => {
      connectFrom = '';
      setLinking(false);
    };

    const startLink = (node) => {
      clearEdgeSelection();
      if (connectFrom === node.id) {
        cancelLink();
        return;
      }
      connectFrom = node.id;
      setLinking(true);
      viewport.focus({ preventScroll: true });
    };

    // ---------- 连线 ----------
    // 标签默认放在连线中点；两条线中点太近时自动上下错开，避免文字叠在一起。
    const layoutEdgeLabels = (items) => {
      const layout = new Map();
      const occupied = [];
      const overlaps = (a, b) => a.left < b.right + 4 && a.right + 4 > b.left
        && a.top < b.bottom + 4 && a.bottom + 4 > b.top;
      const round1 = (v) => Math.round(v * 10) / 10;

      for (const item of items) {
        if (!item.label) continue;
        const manualDx = Number(item.edge.labelDx);
        const manualDy = Number(item.edge.labelDy);
        const hasManual = Number.isFinite(manualDx) && Number.isFinite(manualDy)
          && (Math.abs(manualDx) > 0.05 || Math.abs(manualDy) > 0.05);
        const width = item.labelW;
        const candidates = hasManual ? [[manualDx, manualDy]] : [[0, 0]];
        if (!hasManual) {
          for (let step = 1; step <= 6; step++) {
            candidates.push([0, -26 * step]);
            candidates.push([0, 26 * step]);
          }
          candidates.push([width / 2 + 26, 0]);
          candidates.push([-width / 2 - 26, 0]);
        }

        let chosen = null;
        let leastHits = Infinity;
        for (const [dx, dy] of candidates) {
          const box = {
            left: item.p.mx + dx - width / 2,
            right: item.p.mx + dx + width / 2,
            top: item.p.my + dy - 10,
            bottom: item.p.my + dy + 10,
          };
          const hits = occupied.filter((other) => overlaps(box, other)).length;
          if (!hits) { chosen = { dx, dy, box }; break; }
          if (hits < leastHits) { leastHits = hits; chosen = { dx, dy, box }; }
        }
        if (!chosen) chosen = {
          dx: 0, dy: 0,
          box: { left: item.p.mx - width / 2, right: item.p.mx + width / 2, top: item.p.my - 10, bottom: item.p.my + 10 },
        };
        occupied.push(chosen.box);
        layout.set(item.edge.id, { dx: round1(chosen.dx), dy: round1(chosen.dy), width });
      }
      return layout;
    };

    const selectEdge = (edge) => {
      if (!edge) return;
      selectedEdge = edge.id;
      selectedIds.clear();
      selectedAnchor = '';
      paintSelection();
      for (const lineEl of edgeLayer.querySelectorAll('.wb-edge')) {
        lineEl.classList.toggle('is-selected', lineEl.dataset.edge === edge.id);
      }
      for (const group of edgeLayer.querySelectorAll('.wb-edge-label-group')) {
        group.classList.toggle('is-selected', group.dataset.edge === edge.id);
      }
      placeEdgeTools();
    };

    const clearEdgeSelection = () => {
      selectedEdge = '';
      for (const lineEl of edgeLayer.querySelectorAll('.wb-edge')) lineEl.classList.remove('is-selected');
      for (const group of edgeLayer.querySelectorAll('.wb-edge-label-group')) group.classList.remove('is-selected');
      edgeTools.hidden = true;
    };

    // 工具条是 viewport 的浮层：位置按连线中点在屏幕上的坐标算，缩放后文字按钮仍是原尺寸。
    function placeEdgeTools() {
      if (!selectedEdge || !board) {
        edgeTools.hidden = true;
        return;
      }
      const visual = edgeVisualByEdge.get(selectedEdge);
      if (!visual) {
        edgeTools.hidden = true;
        return;
      }
      const vw = viewport.clientWidth;
      const vh = viewport.clientHeight;
      if (!vw || !vh) {
        edgeTools.hidden = true;
        return;
      }
      const sx = view.x + (visual.p.mx + visual.dx) * view.scale;
      const sy = view.y + (visual.p.my + visual.dy) * view.scale;
      if (sx < -32 || sx > vw + 32 || sy < -32 || sy > vh + 32) {
        edgeTools.hidden = true;
        return;
      }
      const hasLabel = !!visual.label;
      const editText = edgeToolsEdit.lastElementChild;
      if (editText) editText.textContent = hasLabel ? '改标签' : '加标签';
      edgeToolsEdit.title = hasLabel ? '修改这条连线的标签' : '给这条连线加一个标签';
      edgeToolsDeleteLabel.hidden = !hasLabel;
      const edge = board.edges.find(x => x.id === selectedEdge);
      for (const btn of edgeColorWrap.querySelectorAll('.wb-edge-color')) {
        btn.classList.toggle('is-on', (edge && edge.color ? edge.color : '') === (btn.dataset.color || ''));
      }

      edgeTools.hidden = false;
      const tw = edgeTools.offsetWidth || 190;
      const th = edgeTools.offsetHeight || 30;
      let left = sx - tw / 2;
      let top = sy - 10 * view.scale - th - 10;
      if (top < 8) top = sy + 10 * view.scale + 10;
      left = clamp(left, 8, Math.max(8, vw - tw - 8));
      top = clamp(top, 8, Math.max(8, vh - th - 8));
      edgeTools.style.left = Math.round(left) + 'px';
      edgeTools.style.top = Math.round(top) + 'px';
    }

    edgeToolsEdit.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const edge = board && board.edges.find(x => x.id === selectedEdge);
      if (edge) editEdgeLabel(edge);
    });
    edgeToolsDeleteLabel.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const edge = board && board.edges.find(x => x.id === selectedEdge);
      if (edge) removeEdgeLabel(edge);
    });
    edgeToolsDeleteEdge.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const edge = board && board.edges.find(x => x.id === selectedEdge);
      if (edge) removeEdge(edge);
    });
    edgeColorWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('.wb-edge-color');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const edge = board && board.edges.find(x => x.id === selectedEdge);
      if (!edge) return;
      const next = btn.dataset.color || '';
      if ((edge.color || '') === next) return;
      const before = snapshotBoard();
      edge.color = next;
      pushHistory(before);
      persistNow('whiteboard:edge-color');
      renderEdges();
    });
    edgeTools.addEventListener('pointerdown', (e) => e.stopPropagation());

    const renderEdges = () => {
      for (const child of Array.from(edgeLayer.children)) {
        if (child !== edgeDefs) child.remove();
      }
      edgeVisualByEdge.clear();
      if (!board) {
        edgeTools.hidden = true;
        return;
      }
      const byId = new Map(board.nodes.map(n => [n.id, n]));
      const items = [];
      for (const edge of board.edges) {
        const a = byId.get(edge.from);
        const b = byId.get(edge.to);
        if (!a || !b || a.kind === 'group' || b.kind === 'group') continue;
        const label = String(edge.label || '');
        const labelW = Math.min(320, Math.max(30, Array.from(label).length * 10.2 + 16));
        items.push({
          edge, p: edgePath(a, b, edge.fromSide, edge.toSide), label, labelW,
          dimmed: !filterMatch(a) || !filterMatch(b),
        });
      }
      const labelLayout = layoutEdgeLabels(items);

      for (const item of items) {
        const { edge, p, label, labelW, dimmed } = item;
        const labelPos = labelLayout.get(edge.id) || { dx: 0, dy: 0, width: labelW };
        edgeVisualByEdge.set(edge.id, {
          p, dx: labelPos.dx, dy: labelPos.dy, label,
        });

        const colorCode = edge.color && EDGE_COLORS[edge.color] ? edge.color : '';
        const hit = svgNode('path', {
          class: 'wb-edge-hit', d: p.d, 'data-edge': edge.id,
        });
        const line = svgNode('path', {
          class: 'wb-edge'
            + (selectedEdge === edge.id ? ' is-selected' : '')
            + (colorCode ? ' wb-edge-c' + colorCode : '')
            + (dimmed ? ' is-dimmed' : ''),
          d: p.d,
          'data-edge': edge.id,
          'marker-end': 'url(#' + (colorCode ? 'wb-arrow-' + colorCode : 'wb-arrow') + ')',
        });
        hit.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.detail > 1) return; // 第二击交给 dblclick，不重复改选中态
          selectEdge(edge);
          viewport.focus({ preventScroll: true });
        });
        hit.addEventListener('dblclick', (e) => {
          e.preventDefault();
          e.stopPropagation();
          editEdgeLabel(edge);
        });
        edgeLayer.append(line, hit);

        if (label) {
          const group = svgNode('g', {
            class: 'wb-edge-label-group' + (selectedEdge === edge.id ? ' is-selected' : ''),
            transform: 'translate(' + (p.mx + labelPos.dx) + ' ' + (p.my + labelPos.dy) + ')',
            'data-edge': edge.id,
          });
          const labelRect = svgNode('rect', {
            class: 'wb-edge-label-bg' + (dimmed ? ' is-dimmed' : ''),
            x: -labelW / 2, y: -10, width: labelW, height: 20, rx: 5,
          });
          const text = svgNode('text', {
            class: 'wb-edge-label' + (dimmed ? ' is-dimmed' : ''),
            x: 0, y: 1, 'text-anchor': 'middle', 'dominant-baseline': 'middle',
          });
          text.textContent = label;
          const title = svgNode('title');
          title.textContent = '拖动调整标签位置，双击修改文字';
          group.append(title, labelRect, text);
          edgeLayer.append(group);

          let drag = null;
          group.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            selectedEdge = edge.id;
            for (const lineEl of edgeLayer.querySelectorAll('.wb-edge')) {
              lineEl.classList.toggle('is-selected', lineEl.dataset.edge === edge.id);
            }
            for (const other of edgeLayer.querySelectorAll('.wb-edge-label-group')) {
              other.classList.toggle('is-selected', other === group);
            }
            drag = {
              id: e.pointerId,
              sx: e.clientX,
              sy: e.clientY,
              mx: p.mx,
              my: p.my,
              dx: labelPos.dx,
              dy: labelPos.dy,
              moved: false,
              before: snapshotBoard(),
              group,
            };
            edgeTools.hidden = true;
            group.classList.add('is-dragging');
            try { group.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
          });
          group.addEventListener('pointermove', (e) => {
            if (!drag || e.pointerId !== drag.id) return;
            const rawDx = drag.dx + (e.clientX - drag.sx) / view.scale;
            const rawDy = drag.dy + (e.clientY - drag.sy) / view.scale;
            drag.nextDx = Math.round(rawDx * 10) / 10;
            drag.nextDy = Math.round(rawDy * 10) / 10;
            if (Math.abs(e.clientX - drag.sx) > 3 || Math.abs(e.clientY - drag.sy) > 3) drag.moved = true;
            group.setAttribute('transform', 'translate(' + (drag.mx + drag.nextDx) + ' ' + (drag.my + drag.nextDy) + ')');
          });
          const endLabelDrag = (e, cancelled) => {
            if (!drag || e.pointerId !== drag.id) return;
            const info = drag;
            drag = null;
            group.classList.remove('is-dragging');
            try { group.releasePointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
            if (!cancelled && info.moved) {
              edge.labelDx = Number.isFinite(info.nextDx) ? info.nextDx : info.dx;
              edge.labelDy = Number.isFinite(info.nextDy) ? info.nextDy : info.dy;
              pushHistory(info.before);
              persistNow('whiteboard:edge-label-move');
              renderEdges();
            } else {
              group.setAttribute('transform', 'translate(' + (info.mx + info.dx) + ' ' + (info.my + info.dy) + ')');
              placeEdgeTools();
            }
          };
          group.addEventListener('pointerup', (e) => endLabelDrag(e, false));
          group.addEventListener('pointercancel', (e) => endLabelDrag(e, true));
          group.addEventListener('dblclick', (e) => {
            e.preventDefault();
            e.stopPropagation();
            editEdgeLabel(edge);
          });
        }
      }
      placeEdgeTools();
    };

    // 拖动时把连线重绘压到每帧一次，避免 pointermove 高频创建 / 销毁 SVG 节点。
    let edgeRaf = 0;
    const scheduleEdgeRender = () => {
      if (edgeRaf || disposed) return;
      edgeRaf = requestAnimationFrame(() => {
        edgeRaf = 0;
        if (!disposed) renderEdges();
      });
    };

    const removeEdgeLabel = (edge) => {
      if (!edge || !edge.label) return;
      const before = snapshotBoard();
      edge.label = '';
      delete edge.labelDx;
      delete edge.labelDy;
      pushHistory(before);
      persistNow('whiteboard:edge-label-delete');
      renderEdges();
      toast('标签已删除，Ctrl+Z 可撤销', 2200);
    };

    const editEdgeLabel = async (edge) => {
      if (!edge) return;
      const value = await ctx.prompt({
        title: '这条线表示什么？',
        value: edge.label || '',
        placeholder: '例如：下一步、先验证这个、失败了再回来',
        okText: '保存',
        maxlength: 30,
        deleteText: edge.label ? '删除标签' : '',
        onDelete: () => removeEdgeLabel(edge),
      });
      if (value == null) return;
      const before = snapshotBoard();
      edge.label = value.slice(0, 30);
      pushHistory(before);
      persistNow('whiteboard:edge-label');
      renderEdges();
    };

    const removeEdge = (edge) => {
      if (!edge) return;
      const before = snapshotBoard();
      board.edges = board.edges.filter(e => e.id !== edge.id);
      if (selectedEdge === edge.id) selectedEdge = '';
      pushHistory(before);
      persistNow('whiteboard:edge-delete');
      renderEdges();
      updateMeta();
      toast('连线已删除，Ctrl+Z 可撤销', 2200);
    };

    // ---------- 卡片 ----------
    const removeNodes = (ids) => {
      if (!board) return;
      const targets = board.nodes.filter(n => ids.includes(n.id));
      if (!targets.length) return;
      const onlyGroup = targets.length === 1 && targets[0].kind === 'group';
      const before = snapshotBoard();
      const drop = new Set(targets.map(n => n.id));
      board.nodes = board.nodes.filter(n => !drop.has(n.id));
      board.edges = board.edges.filter(e => !drop.has(e.from) && !drop.has(e.to));
      if (connectFrom && drop.has(connectFrom)) cancelLink();
      for (const id of drop) selectedIds.delete(id);
      pushHistory(before);
      persistNow('whiteboard:node-delete');
      renderNodes();
      renderEdges();
      updateMeta();
      toast(onlyGroup
        ? '分组框已删除，里面的卡片还在'
        : (targets.length > 1 ? '已删除 ' + targets.length + ' 张卡片，Ctrl+Z 可撤销' : '卡片已删除，Ctrl+Z 可撤销'), 2200);
    };

    const removeNode = (node) => removeNodes([node.id]);

    const paintDoneTime = (node, card) => {
      const at = card.querySelector('.wb-done-at');
      const text = node.done && node.doneAt ? '完成于 ' + formatDoneTime(node.doneAt) : '';
      if (at) {
        at.textContent = text;
        at.hidden = !text;
      }
      card.title = text;
    };

    const syncDone = (node, card, checked) => {
      const before = snapshotBoard();
      node.done = !!checked;
      node.doneAt = node.done ? Date.now() : 0;
      card.classList.toggle('is-done', node.done);
      const btn = card.querySelector('.wb-done');
      if (btn) {
        btn.classList.toggle('is-on', node.done);
        btn.title = node.done ? '标记为未完成' : '标记为完成';
      }
      paintDoneTime(node, card);
      pushHistory(before);
      updateMeta();
      persistNow('whiteboard:done');
      placeNodeTools();
    };

    const bindNodeDrag = (node, card) => {
      card.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (e.detail > 1) return; // 双击留给正文编辑
        if (e.target.closest('button, textarea, .wb-port, .wb-resize, a, input')) return;
        selectedEdge = '';
        clearEdgeSelection();
        if (e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          if (selectedIds.has(node.id)) {
            selectedIds.delete(node.id);
            if (selectedAnchor === node.id) selectedAnchor = '';
          } else {
            selectedIds.add(node.id);
            selectedAnchor = node.id;
          }
          paintSelection();
          return;
        }
        if (!selectedIds.has(node.id)) {
          selectedIds.clear();
          selectedIds.add(node.id);
          selectedAnchor = node.id;
          paintSelection();
        } else if (selectedIds.size === 1) {
          selectedAnchor = node.id;
          placeNodeTools();
        }
        e.preventDefault();
        e.stopPropagation();
        viewport.focus({ preventScroll: true });
        const moving = board.nodes.filter(n => selectedIds.has(n.id));
        if (!moving.length) return;
        const before = snapshotBoard();
        moving.forEach(n => {
          const elCard = cardElById(n.id);
          if (elCard) elCard.style.zIndex = String(++zCounter);
        });
        const startX = e.clientX;
        const startY = e.clientY;
        const starts = new Map(moving.map(n => [n.id, { x: n.x, y: n.y }]));
        const minX = Math.min(...moving.map(n => n.x));
        const maxX = Math.max(...moving.map(n => n.x + n.w));
        const minY = Math.min(...moving.map(n => n.y));
        const maxY = Math.max(...moving.map(n => n.y + n.h));
        let moved = false;
        let dx = 0;
        let dy = 0;
        const pointerId = e.pointerId;
        moving.forEach(n => {
          const elCard = cardElById(n.id);
          if (elCard) elCard.classList.add('is-dragging');
        });
        try { card.setPointerCapture(pointerId); } catch (err) { /* 旧内核忽略 */ }

        const move = (ev) => {
          if (ev.pointerId !== pointerId) return;
          if (Math.abs(ev.clientX - startX) > 2 || Math.abs(ev.clientY - startY) > 2) moved = true;
          dx = (ev.clientX - startX) / view.scale;
          dy = (ev.clientY - startY) / view.scale;
          if (gridOn) {
            dx = Math.round(dx / SNAP_GRID) * SNAP_GRID;
            dy = Math.round(dy / SNAP_GRID) * SNAP_GRID;
          }
          dx = clamp(dx, NODE_COORD_MIN - minX, NODE_COORD_MAX - maxX);
          dy = clamp(dy, NODE_COORD_MIN - minY, NODE_COORD_MAX - maxY);
          for (const n of moving) {
            const start = starts.get(n.id);
            n.x = start.x + dx;
            n.y = start.y + dy;
            const elCard = cardElById(n.id);
            if (elCard) {
              elCard.style.left = n.x + 'px';
              elCard.style.top = n.y + 'px';
            }
          }
          scheduleEdgeRender();
          placeNodeTools();
        };
        const end = (ev) => {
          if (ev && ev.pointerId !== pointerId) return;
          card.removeEventListener('pointermove', move);
          card.removeEventListener('pointerup', end);
          card.removeEventListener('pointercancel', end);
          moving.forEach(n => {
            const elCard = cardElById(n.id);
            if (elCard) elCard.classList.remove('is-dragging');
          });
          if (!moved) {
            for (const n of moving) {
              const start = starts.get(n.id);
              n.x = start.x;
              n.y = start.y;
            }
          } else {
            for (const n of moving) {
              n.x = Math.round(clamp(snapValue(n.x), NODE_COORD_MIN, NODE_COORD_MAX));
              n.y = Math.round(clamp(snapValue(n.y), NODE_COORD_MIN, NODE_COORD_MAX));
            }
            pushHistory(before);
            persistNow('whiteboard:move');
          }
          for (const n of moving) {
            const elCard = cardElById(n.id);
            if (elCard) {
              elCard.style.left = n.x + 'px';
              elCard.style.top = n.y + 'px';
            }
          }
          renderEdges();
          placeNodeTools();
          paintGroupCounts();
        };
        card.addEventListener('pointermove', move);
        card.addEventListener('pointerup', end);
        card.addEventListener('pointercancel', end);
      });
    };

    const bindNodeResize = (node, card) => {
      const handle = card.querySelector('.wb-resize');
      if (!handle) return;
      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const before = snapshotBoard();
        const startX = e.clientX;
        const startY = e.clientY;
        const ow = node.w;
        const oh = node.h;
        let moved = false;
        const pointerId = e.pointerId;
        card.classList.add('is-resizing');
        try { handle.setPointerCapture(pointerId); } catch (err) { /* 旧内核忽略 */ }

        const move = (ev) => {
          if (ev.pointerId !== pointerId) return;
          if (Math.abs(ev.clientX - startX) > 2 || Math.abs(ev.clientY - startY) > 2) moved = true;
          const nw = ow + (ev.clientX - startX) / view.scale;
          const nh = oh + (ev.clientY - startY) / view.scale;
          node.w = clamp(gridOn ? Math.round(nw / SNAP_GRID) * SNAP_GRID : nw, NODE_MIN_W, NODE_MAX_W);
          node.h = clamp(gridOn ? Math.round(nh / SNAP_GRID) * SNAP_GRID : nh, NODE_MIN_H, NODE_MAX_H);
          card.style.width = Math.round(node.w) + 'px';
          card.style.height = Math.round(node.h) + 'px';
          scheduleEdgeRender();
        };
        const end = (ev) => {
          if (ev && ev.pointerId !== pointerId) return;
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', end);
          handle.removeEventListener('pointercancel', end);
          card.classList.remove('is-resizing');
          if (!moved) {
            node.w = ow;
            node.h = oh;
          } else {
            node.w = Math.round(clamp(snapValue(node.w), NODE_MIN_W, NODE_MAX_W));
            node.h = Math.round(clamp(snapValue(node.h), NODE_MIN_H, NODE_MAX_H));
          }
          card.style.width = node.w + 'px';
          card.style.height = node.h + 'px';
          renderEdges();
          placeNodeTools();
          paintGroupCounts();
          if (moved) {
            pushHistory(before);
            persistNow('whiteboard:resize');
          }
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end);
      });
    };

    const renameGroup = async (node) => {
      if (!node || node.kind !== 'group') return;
      const value = await ctx.prompt({
        title: '给这个分组起个名字',
        value: node.text || '分组',
        placeholder: '例如：第一轮实验、待验证、对照组',
        okText: '保存',
        maxlength: 30,
      });
      if (value == null) return;
      const next = String(value).replace(/\s+/g, ' ').trim().slice(0, 30) || '分组';
      if (next === node.text) return;
      const before = snapshotBoard();
      node.text = next;
      pushHistory(before);
      persistNow('whiteboard:group-rename');
      renderNodes();
    };

    const bindGroupResize = (node, card) => {
      const handle = card.querySelector('.wb-group-resize');
      if (!handle) return;
      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const before = snapshotBoard();
        const startX = e.clientX;
        const startY = e.clientY;
        const ow = node.w;
        const oh = node.h;
        let moved = false;
        const pointerId = e.pointerId;
        card.classList.add('is-resizing');
        try { handle.setPointerCapture(pointerId); } catch (err) { /* 旧内核忽略 */ }

        const move = (ev) => {
          if (ev.pointerId !== pointerId) return;
          if (Math.abs(ev.clientX - startX) > 2 || Math.abs(ev.clientY - startY) > 2) moved = true;
          const nw = ow + (ev.clientX - startX) / view.scale;
          const nh = oh + (ev.clientY - startY) / view.scale;
          node.w = clamp(gridOn ? Math.round(nw / SNAP_GRID) * SNAP_GRID : nw, GROUP_MIN_W, GROUP_MAX_W);
          node.h = clamp(gridOn ? Math.round(nh / SNAP_GRID) * SNAP_GRID : nh, GROUP_MIN_H, GROUP_MAX_H);
          card.style.width = Math.round(node.w) + 'px';
          card.style.height = Math.round(node.h) + 'px';
          scheduleGroupCounts();
        };
        const end = (ev) => {
          if (ev && ev.pointerId !== pointerId) return;
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', end);
          handle.removeEventListener('pointercancel', end);
          card.classList.remove('is-resizing');
          if (!moved) {
            node.w = ow;
            node.h = oh;
          } else {
            node.w = Math.round(clamp(snapValue(node.w), GROUP_MIN_W, GROUP_MAX_W));
            node.h = Math.round(clamp(snapValue(node.h), GROUP_MIN_H, GROUP_MAX_H));
          }
          card.style.width = node.w + 'px';
          card.style.height = node.h + 'px';
          placeNodeTools();
          paintGroupCounts();
          if (moved) {
            pushHistory(before);
            persistNow('whiteboard:group-resize');
          }
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end);
      });
    };

    const bindGroupDrag = (node, card) => {
      const head = card.querySelector('.wb-group-head');
      if (!head) return;
      head.addEventListener('dblclick', (e) => {
        e.preventDefault();
        e.stopPropagation();
        renameGroup(node);
      });
      head.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.detail > 1) return;
        e.preventDefault();
        e.stopPropagation();
        selectedEdge = '';
        clearEdgeSelection();
        if (e.shiftKey) {
          if (selectedIds.has(node.id)) {
            selectedIds.delete(node.id);
            if (selectedAnchor === node.id) selectedAnchor = '';
          } else {
            selectedIds.add(node.id);
            selectedAnchor = node.id;
          }
          paintSelection();
          return;
        }
        if (!selectedIds.has(node.id)) {
          selectedIds.clear();
          selectedIds.add(node.id);
          selectedAnchor = node.id;
          paintSelection();
        }
        viewport.focus({ preventScroll: true });
        const members = groupMembers(node, board.nodes, true);
        const moving = [node, ...members.filter(n => n.id !== node.id)];
        const before = snapshotBoard();
        const startX = e.clientX;
        const startY = e.clientY;
        const starts = new Map(moving.map(n => [n.id, { x: n.x, y: n.y }]));
        const minX = Math.min(...moving.map(n => n.x));
        const maxX = Math.max(...moving.map(n => n.x + n.w));
        const minY = Math.min(...moving.map(n => n.y));
        const maxY = Math.max(...moving.map(n => n.y + n.h));
        let moved = false;
        let dx = 0;
        let dy = 0;
        const pointerId = e.pointerId;
        card.classList.add('is-dragging');
        try { head.setPointerCapture(pointerId); } catch (err) { /* 旧内核忽略 */ }

        const move = (ev) => {
          if (ev.pointerId !== pointerId) return;
          if (Math.abs(ev.clientX - startX) > 2 || Math.abs(ev.clientY - startY) > 2) moved = true;
          dx = (ev.clientX - startX) / view.scale;
          dy = (ev.clientY - startY) / view.scale;
          if (gridOn) {
            dx = Math.round(dx / SNAP_GRID) * SNAP_GRID;
            dy = Math.round(dy / SNAP_GRID) * SNAP_GRID;
          }
          dx = clamp(dx, NODE_COORD_MIN - minX, NODE_COORD_MAX - maxX);
          dy = clamp(dy, NODE_COORD_MIN - minY, NODE_COORD_MAX - maxY);
          for (const n of moving) {
            const start = starts.get(n.id);
            n.x = start.x + dx;
            n.y = start.y + dy;
            const elCard = cardElById(n.id);
            if (elCard) {
              elCard.style.left = n.x + 'px';
              elCard.style.top = n.y + 'px';
            }
          }
          scheduleEdgeRender();
          placeNodeTools();
        };
        const end = (ev) => {
          if (ev && ev.pointerId !== pointerId) return;
          head.removeEventListener('pointermove', move);
          head.removeEventListener('pointerup', end);
          head.removeEventListener('pointercancel', end);
          card.classList.remove('is-dragging');
          if (!moved) {
            for (const n of moving) {
              const start = starts.get(n.id);
              n.x = start.x;
              n.y = start.y;
            }
          } else {
            for (const n of moving) {
              n.x = Math.round(clamp(snapValue(n.x), NODE_COORD_MIN, NODE_COORD_MAX));
              n.y = Math.round(clamp(snapValue(n.y), NODE_COORD_MIN, NODE_COORD_MAX));
            }
            pushHistory(before);
            persistNow('whiteboard:group-move');
          }
          for (const n of moving) {
            const elCard = cardElById(n.id);
            if (elCard) {
              elCard.style.left = n.x + 'px';
              elCard.style.top = n.y + 'px';
            }
          }
          renderEdges();
          placeNodeTools();
          paintGroupCounts();
        };
        head.addEventListener('pointermove', move);
        head.addEventListener('pointerup', end);
        head.addEventListener('pointercancel', end);
      });
    };

    const makeGroupCard = (node) => {
      const card = el('div', {
        class: 'wb-node is-group' + (selectedIds.has(node.id) ? ' is-selected' : ''),
        dataset: { node: node.id },
        style: 'left:' + node.x + 'px;top:' + node.y + 'px;width:' + node.w + 'px;height:' + node.h + 'px',
      });
      const head = el('div', { class: 'wb-group-head', title: '拖动分组标题可整体移动，双击改名' }, [
        el('span', { class: 'wb-group-ico', html: icon('folder') }),
        el('span', { class: 'wb-group-name', text: node.text || '分组' }),
        el('span', { class: 'wb-group-hint', text: '拖动' }),
        el('span', { class: 'wb-group-count', text: '' }),
      ]);
      card.append(head, el('div', { class: 'wb-group-resize', title: '拖动调整分组范围' }));
      bindGroupDrag(node, card);
      bindGroupResize(node, card);
      return card;
    };

    const groupSelected = () => {
      if (!board) return;
      const picked = board.nodes.filter(n => selectedIds.has(n.id) && n.kind !== 'group');
      if (picked.length < 2) {
        toast('先按住 Shift 选中两张以上卡片，再点“分组”', 2400);
        return;
      }
      if (board.nodes.length >= NODES_MAX) {
        toast('这张板的卡片到上限了，先删几张再分组');
        return;
      }
      const minX = Math.min(...picked.map(n => n.x));
      const maxX = Math.max(...picked.map(n => n.x + n.w));
      const minY = Math.min(...picked.map(n => n.y));
      const maxY = Math.max(...picked.map(n => n.y + n.h));
      // 分组框有尺寸上限；跨度超过上限时如果硬裁，部分卡片会落在框外却提示“已分组”。
      if (maxX - minX + 64 > GROUP_MAX_W || maxY - minY + 80 > GROUP_MAX_H) {
        toast('选中的卡片跨度太大，先挪近一点再分组（分组上限 ' + GROUP_MAX_W + '×' + GROUP_MAX_H + '）', 2600);
        return;
      }
      const before = snapshotBoard();
      const group = blankNode('group', minX - 32, minY - 48);
      group.w = clamp(maxX - minX + 64, GROUP_MIN_W, GROUP_MAX_W);
      group.h = clamp(maxY - minY + 80, GROUP_MIN_H, GROUP_MAX_H);
      group.text = '分组 ' + (board.nodes.filter(n => n.kind === 'group').length + 1);
      board.nodes.unshift(group);
      selectedIds.clear();
      selectedIds.add(group.id);
      selectedAnchor = group.id;
      pushHistory(before);
      persistNow('whiteboard:group-add');
      renderNodes();
      renderEdges();
      updateMeta();
      toast('已分成「' + group.text + '」· 拖标题可整体移动', 2600);
    };

    const bindPortLink = (node, card, port, side) => {
      port.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !board) return;
        e.preventDefault();
        e.stopPropagation();
        if (board.edges.length >= EDGES_MAX) {
          toast('这张板的连线到上限了，先删几条再连');
          return;
        }
        selectedEdge = '';
        clearEdgeSelection();
        selectedIds.clear();
        selectedIds.add(node.id);
        selectedAnchor = node.id;
        paintSelection();
        viewport.focus({ preventScroll: true });

        const start = portPoint(node, side);
        const temp = svgNode('path', {
          class: 'wb-temp-edge',
          d: 'M' + start.x + ',' + start.y + ' L' + start.x + ',' + start.y,
        });
        edgeLayer.append(temp);
        viewport.classList.add('is-linking');
        let targetCard = null;
        let targetPort = null;
        let targetSide = '';
        let moved = false;
        const pointerId = e.pointerId;
        try { port.setPointerCapture(pointerId); } catch (err) { /* 旧内核忽略 */ }

        const clearTarget = () => {
          if (targetCard) targetCard.classList.remove('is-link-target');
          if (targetPort) targetPort.classList.remove('is-target');
          targetCard = null;
          targetPort = null;
          targetSide = '';
        };

        const move = (ev) => {
          if (ev.pointerId !== pointerId) return;
          moved = true;
          const rect = viewport.getBoundingClientRect();
          const wx = (ev.clientX - rect.left - view.x) / view.scale;
          const wy = (ev.clientY - rect.top - view.y) / view.scale;
          temp.setAttribute('d', 'M' + start.x + ',' + start.y + ' L' + wx + ',' + wy);
          const hitEl = document.elementFromPoint(ev.clientX, ev.clientY);
          const portEl = hitEl && hitEl.closest ? hitEl.closest('.wb-port') : null;
          const next = portEl
            ? portEl.closest('.wb-node')
            : (hitEl && hitEl.closest ? hitEl.closest('.wb-node') : null);
          const nextNode = next && next.dataset.node
            ? board.nodes.find(n => n.id === next.dataset.node)
            : null;
          if (next && next !== card && nextNode && nextNode.kind !== 'group') {
            const sideAtTarget = portEl && portEl.dataset.port
              ? portEl.dataset.port
              : nearestSide(nextNode, { x: wx, y: wy });
            if (targetCard !== next || targetSide !== sideAtTarget) {
              clearTarget();
              targetCard = next;
              targetSide = sideAtTarget;
              targetCard.classList.add('is-link-target');
              targetPort = targetCard.querySelector('.wb-port.is-' + sideAtTarget);
              if (targetPort) targetPort.classList.add('is-target');
            }
          } else {
            clearTarget();
          }
        };

        const finish = (ev, cancelled) => {
          if (ev && ev.pointerId !== pointerId) return;
          port.removeEventListener('pointermove', move);
          port.removeEventListener('pointerup', finish);
          port.removeEventListener('pointercancel', finish);
          try { port.releasePointerCapture(pointerId); } catch (err) { /* 忽略 */ }
          viewport.classList.remove('is-linking');
          temp.remove();
          const toId = targetCard && targetCard.dataset.node;
          const toSide = targetSide;
          clearTarget();
          if (!cancelled && moved && toId && toId !== node.id) {
            const toNode = board.nodes.find(n => n.id === toId);
            const dup = (edge) => edge.from === node.id && edge.to === toId
              && (edge.fromSide || '') === (side || '') && (edge.toSide || '') === (toSide || '');
            const dupReverse = (edge) => edge.from === toId && edge.to === node.id
              && (edge.fromSide || '') === (toSide || '') && (edge.toSide || '') === (side || '');
            if (!toNode || toNode.kind === 'group' || board.edges.some(edge => dup(edge) || dupReverse(edge))) {
              toast('这两张卡片的这组端口已经连过了');
              renderEdges();
              return;
            }
            const before = snapshotBoard();
            const edge = blankEdge(node.id, toId, side, toSide || nearestSide(toNode, start));
            board.edges.push(edge);
            pushHistory(before);
            selectedIds.clear();
            selectedAnchor = '';
            selectedEdge = edge.id;
            paintSelection();
            persistNow('whiteboard:edge-add');
            renderEdges();
            updateMeta();
            toast('已连线，点线可改颜色、加标签或删除', 2200);
            return;
          }
          renderEdges();
        };

        port.addEventListener('pointermove', move);
        port.addEventListener('pointerup', (ev) => finish(ev, false));
        port.addEventListener('pointercancel', (ev) => finish(ev, true));
      });
    };

    const makeNodeCard = (node) => {
      const card = el('div', {
        class: 'wb-node is-' + node.kind + (node.done ? ' is-done' : ''),
        dataset: { node: node.id },
        style: 'left:' + node.x + 'px;top:' + node.y + 'px;width:' + node.w + 'px;height:' + node.h + 'px',
      });

      const head = el('div', { class: 'wb-card-head' }, [
        el('span', { class: 'wb-kind', text: node.kind === 'step' ? '流程' : '灵感' }),
        el('span', { class: 'wb-head-hint', text: selectedIds.has(node.id) ? '选中' : '' }),
      ]);

      const textarea = el('textarea', {
        class: 'wb-text',
        rows: '4',
        maxlength: String(NODE_TEXT_MAX),
        placeholder: node.kind === 'step' ? '这一步具体要做什么？支持 Markdown 和 $公式$' : '记一个灵感、疑问或下一步…支持 Markdown 和 $公式$',
        'aria-label': node.kind === 'step' ? '流程步骤内容' : '灵感内容',
      });
      textarea.value = node.text;

      const preview = el('div', {
        class: 'wb-md',
        title: '双击编辑 Markdown / LaTeX',
        'aria-label': '卡片内容预览',
      });
      const body = el('div', { class: 'wb-body' }, [
        preview,
        textarea,
        el('span', { class: 'wb-done-at', hidden: true }),
      ]);
      const resize = el('div', { class: 'wb-resize', title: '拖动调整卡片大小' });
      const ports = EDGE_SIDES.map(side => el('div', {
        class: 'wb-port is-' + side,
        dataset: { port: side },
        title: '拖动到另一张卡片连线',
        'aria-label': '从' + ({ top: '上边', right: '右边', bottom: '下边', left: '左边' }[side]) + '中点拉出连线',
      }));
      card.append(head, body, resize, ...ports);
      paintDoneTime(node, card);

      const renderPreview = () => {
        if (node.text.trim()) preview.innerHTML = renderMarkdown(node.text);
        else preview.innerHTML = '<span class="wb-md-empty">双击这里写 Markdown；$E=mc^2$ 会渲染成公式…</span>';
      };
      let editSnapshot = null;
      let editTextBefore = '';
      const setEditing = (on) => {
        const was = card.classList.contains('is-editing');
        card.classList.toggle('is-editing', !!on);
        if (on) {
          if (!was) {
            editSnapshot = snapshotBoard();
            editTextBefore = node.text;
          }
          textarea.value = node.text;
          setTimeout(() => {
            if (!card.isConnected) return;
            textarea.focus();
            textarea.setSelectionRange(textarea.value.length, textarea.value.length);
          }, 0);
        } else {
          if (was && editSnapshot && node.text !== editTextBefore) {
            pushHistory(editSnapshot);
          }
          editSnapshot = null;
          editTextBefore = '';
          renderPreview();
          if (was) scheduleSave('whiteboard:text');
        }
        placeNodeTools();
      };

      card._ff = {
        edit() { setEditing(!card.classList.contains('is-editing')); },
      };

      textarea.addEventListener('input', () => {
        node.text = textarea.value.slice(0, NODE_TEXT_MAX);
        scheduleSave('whiteboard:text');
      });
      textarea.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        setEditing(false);
        viewport.focus({ preventScroll: true });
      });
      preview.addEventListener('dblclick', (e) => {
        if (e.target.closest('a')) return;
        e.preventDefault();
        e.stopPropagation();
        setEditing(true);
      });

      for (const port of ports) {
        bindPortLink(node, card, port, port.dataset.port);
      }

      setEditing(false);

      bindNodeDrag(node, card);
      bindNodeResize(node, card);
      return card;
    };

    const renderNodes = () => {
      clear(groupLayer);
      clear(nodeLayer);
      if (connectFrom && !board.nodes.some(n => n.id === connectFrom)) connectFrom = '';
      for (const node of board.nodes) {
        const card = node.kind === 'group' ? makeGroupCard(node) : makeNodeCard(node);
        card.classList.toggle('is-dimmed', !filterMatch(node));
        (node.kind === 'group' ? groupLayer : nodeLayer).append(card);
      }
      setLinking(!!connectFrom);
      paintSelection();
      updateMeta();
    };

    // ---------- 新建 / 删除 / 切板 ----------
    const viewCenter = () => {
      const vw = viewport.clientWidth || 600;
      const vh = viewport.clientHeight || 420;
      return {
        x: ((vw / 2) - view.x) / view.scale,
        y: ((vh / 2) - view.y) / view.scale,
      };
    };

    const addNodeAt = (kind, x, y, options = {}) => {
      if (!board) return null;
      if (board.nodes.length >= NODES_MAX) {
        toast('这张板的卡片到上限了，先删几张再继续');
        return null;
      }
      const node = blankNode(kind, snapValue(x), snapValue(y));
      const before = snapshotBoard();
      board.nodes.push(node);
      selectedIds.clear();
      selectedIds.add(node.id);
      selectedAnchor = node.id;
      pushHistory(before);
      persistNow('whiteboard:node-add');
      renderNodes();
      renderEdges();
      if (options.edit !== false) {
        setTimeout(() => {
          const card = cardElById(node.id);
          if (card && card._ff) card._ff.edit();
          const input = card && card.querySelector('.wb-text');
          if (input) input.focus();
        }, 20);
      }
      return node;
    };

    const addNode = (kind) => {
      if (!board) return;
      const c = viewCenter();
      const offset = (board.nodes.filter(n => n.kind !== 'group').length % 6) * 18;
      addNodeAt(
        kind,
        c.x - (kind === 'step' ? 120 : 110) + offset,
        c.y - (kind === 'step' ? 68 : 75) + offset
      );
    };

    const applyFilter = () => {
      if (!board) return;
      for (const card of allCardEls()) {
        const node = board.nodes.find(n => n.id === card.dataset.node);
        card.classList.toggle('is-dimmed', !node || !filterMatch(node));
      }
      renderEdges();
      paintFilter();
    };

    const centerNode = (node) => {
      if (!node) return;
      const vw = viewport.clientWidth || 600;
      const vh = viewport.clientHeight || 420;
      view.x = (vw / 2) - (node.x + node.w / 2) * view.scale;
      view.y = (vh / 2) - (node.y + node.h / 2) * view.scale;
      applyView();
      scheduleViewSave();
    };

    const duplicateSelected = () => {
      if (!board || !selectedIds.size) {
        toast('先点一下卡片标题选中，再复制', 1800);
        return;
      }
      const sources = board.nodes.filter(n => selectedIds.has(n.id));
      if (!sources.length) return;
      if (sources.some(n => n.kind === 'group')) {
        toast('分组框不支持直接复制，复制里面的卡片即可');
        return;
      }
      if (board.nodes.length + sources.length > NODES_MAX) {
        toast('复制后会超过卡片上限，先删几张再试');
        return;
      }
      const before = snapshotBoard();
      const idMap = new Map();
      const offset = SNAP_GRID * 3;
      const copies = sources.map((node) => {
        const id = uid('n_');
        idMap.set(node.id, id);
        return {
          id,
          kind: node.kind,
          x: Math.round(clamp(node.x + offset, NODE_COORD_MIN, NODE_COORD_MAX)),
          y: Math.round(clamp(node.y + offset, NODE_COORD_MIN, NODE_COORD_MAX)),
          w: node.w,
          h: node.h,
          text: node.text,
          done: false,
          doneAt: 0,
        };
      });
      const sourceIds = new Set(sources.map(n => n.id));
      const edgeCopies = [];
      for (const edge of board.edges) {
        if (!sourceIds.has(edge.from) || !sourceIds.has(edge.to)) continue;
        edgeCopies.push({
          id: uid('e_'),
          from: idMap.get(edge.from),
          to: idMap.get(edge.to),
          fromSide: edge.fromSide || '',
          toSide: edge.toSide || '',
          color: edge.color || '',
          label: edge.label || '',
          labelDx: edge.labelDx,
          labelDy: edge.labelDy,
        });
      }
      board.nodes.push(...copies);
      board.edges.push(...edgeCopies);
      selectedIds.clear();
      for (const node of copies) selectedIds.add(node.id);
      selectedAnchor = copies.length === 1 ? copies[0].id : '';
      pushHistory(before);
      persistNow('whiteboard:duplicate');
      renderNodes();
      renderEdges();
      updateMeta();
      toast('已复制 ' + copies.length + ' 张卡片' + (edgeCopies.length ? '和 ' + edgeCopies.length + ' 条连线' : ''), 2000);
    };

    const renderAll = () => {
      renderTabs();
      renderNodes();
      renderEdges();
      updateMeta();
      requestAnimationFrame(() => {
        applyView();
        scrollActiveTab();
      });
    };

    const scrollActiveTab = () => {
      const active = boardTabs.querySelector('.wb-tab.is-active');
      const scroller = boardTabs.parentElement;
      if (!active || !scroller) return;
      const target = active.offsetLeft - scroller.clientWidth / 2 + active.offsetWidth / 2;
      scroller.scrollLeft = Math.max(0, target);
    };

    const switchBoard = (id) => {
      if (!boards.some(b => b.id === id)) return;
      if (id === board.id) return;
      saveViewNow();
      saveQueryNow(board.id, query);
      persistNow('whiteboard:switch');
      board = boards.find(b => b.id === id);
      if (!board) return;
      activeId = id;
      selectedEdge = '';
      edgeTools.hidden = true;
      selectedIds.clear();
      selectedAnchor = '';
      cancelLink();
      ctx.ui.set({ whiteboardBoard: id });
      query = String(readQueryMap()[id] || '');
      searchInput.value = query;
      const stored = storedViewFor(id);
      view = stored || { x: 120, y: 80, scale: 1 };
      renderAll();
      // 切板后立即刷新变换与缩放标签，隐藏 / 后台窗口里 rAF 可能被节流，
      // 不能让用户看到上一张板的 100% 旧标签，也不能等下一帧才恢复视野。
      applyView();
      if (!stored) requestAnimationFrame(() => {
        if (activeId === id) fitView();
      });
    };

    const newBoard = async () => {
      if (boards.length >= BOARDS_MAX) {
        toast('最多保留 ' + BOARDS_MAX + ' 张白板，先删掉一张再建');
        return;
      }
      const title = await ctx.prompt({
        title: '新建白板',
        value: '实验流程 ' + (boards.length + 1),
        placeholder: '例如：甲烷干重整 · 本周',
        okText: '建白板',
        maxlength: 28,
      });
      if (!title) return;
      saveViewNow();
      saveQueryNow(board.id, query);
      const b = blankBoard(title);
      boards.push(b);
      board = b;
      activeId = b.id;
      selectedEdge = '';
      edgeTools.hidden = true;
      selectedIds.clear();
      query = '';
      searchInput.value = '';
      view = { x: 120, y: 80, scale: 1 };
      ctx.ui.set({ whiteboardBoard: b.id });
      persistNow('whiteboard:board-add');
      renderAll();
      requestAnimationFrame(() => {
        if (activeId === b.id) fitView();
      });
    };

    const deleteBoard = async () => {
      const ok = await ctx.confirm({
        title: '删除「' + board.title + '」？',
        body: '这张板的 ' + board.nodes.length + ' 张卡片和 ' + board.edges.length + ' 条连线都会删除。',
        okText: '删除白板',
        danger: true,
      });
      if (!ok) return;
      const oldId = board.id;
      const oldIndex = boards.findIndex(b => b.id === oldId);
      boards = boards.filter(b => b.id !== oldId);
      historyByBoard.delete(oldId);
      dropStoredView(oldId);
      dropStoredQuery(oldId);
      if (!boards.length) boards.push(blankBoard());
      // 删掉当前板后落到相邻的一张，而不是永远跳回第一张
      board = boards[Math.min(Math.max(oldIndex, 0), boards.length - 1)] || boards[0];
      activeId = board.id;
      selectedEdge = '';
      edgeTools.hidden = true;
      selectedIds.clear();
      cancelLink();
      ctx.ui.set({ whiteboardBoard: activeId });
      query = String(readQueryMap()[activeId] || '');
      searchInput.value = query;
      persistNow('whiteboard:board-delete');
      const stored = storedViewFor(activeId);
      view = stored || { x: 120, y: 80, scale: 1 };
      renderAll();
      if (!stored) {
        const id = activeId;
        requestAnimationFrame(() => {
          if (activeId === id) fitView();
        });
      }
    };

    // ---------- Obsidian Canvas 导入 / 导出 ----------
    const readTextFile = (file) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('文件读取失败'));
      reader.readAsText(file, 'utf-8');
    });

    const importSummary = (parsed) => {
      const { stats } = parsed;
      const extras = [];
      const groups = parsed.nodes.filter(n => n.kind === 'group').length;
      const cards = parsed.nodes.length - groups;
      if (stats.skippedFile) extras.push('跳过 ' + stats.skippedFile + ' 个文件节点');
      if (stats.skippedEmpty) extras.push('跳过 ' + stats.skippedEmpty + ' 张空卡');
      if (stats.skippedDuplicate) extras.push('跳过 ' + stats.skippedDuplicate + ' 张重复卡');
      if (stats.skippedOther) extras.push('跳过 ' + stats.skippedOther + ' 个其他节点');
      if (stats.skippedCapacity) extras.push('因容量上限跳过 ' + stats.skippedCapacity + ' 个节点');
      if (stats.skippedEdges) extras.push('跳过 ' + stats.skippedEdges + ' 条超出容量的连线');
      if (stats.truncatedTexts) extras.push(stats.truncatedTexts + ' 张超长卡截到 ' + NODE_TEXT_MAX + ' 字');
      return '将导入 ' + cards + ' 张卡片'
        + (groups ? '、' + groups + ' 个分组' : '')
        + '、' + parsed.edges.length + ' 条连线'
        + (extras.length ? '；' + extras.join('，') : '');
    };

    const askImportTarget = (summary, canNew) => new Promise((resolve) => {
      const mask = el('div', { class: 'wb-modal-mask' });
      const dlg = el('div', {
        class: 'wb-modal',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': '选择 Canvas 导入位置',
      });
      const close = (value) => {
        document.removeEventListener('keydown', onKey, true);
        mask.remove();
        if (closeImportMask === close) closeImportMask = null;
        resolve(value);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close('');
        }
      };
      const appendBtn = el('button', { class: 'btn btn-primary btn-sm', type: 'button', text: '追加到当前板' });
      const newBtn = el('button', {
        class: 'btn btn-ghost btn-sm',
        type: 'button',
        text: '新建白板导入',
        disabled: !canNew,
        title: canNew ? '文件里的卡片会放进一张新白板' : '白板数量已到上限，先删一张再新建',
      });
      const cancelBtn = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: '取消' });
      appendBtn.addEventListener('click', () => close('append'));
      newBtn.addEventListener('click', () => close('new'));
      cancelBtn.addEventListener('click', () => close(''));
      const summaryBox = el('p', { class: 'wb-modal-summary', text: summary });
      const note = el('p', {
        class: 'wb-modal-note',
        text: canNew
          ? '追加会保留现有卡片，只按当前板剩余容量导入；新建白板则从空白开始。'
          : '当前已有 ' + BOARDS_MAX + ' 张白板，只能追加到当前板。',
      });
      dlg.append(
        el('h3', { text: '导入 Obsidian Canvas' }),
        summaryBox,
        note,
        el('div', { class: 'wb-modal-actions' }, [cancelBtn, newBtn, appendBtn])
      );
      mask.append(dlg);
      mask.addEventListener('pointerdown', (e) => { if (e.target === mask) close(''); });
      document.addEventListener('keydown', onKey, true);
      document.body.append(mask);
      closeImportMask = close;
      appendBtn.focus();
    });

    const exportCanvas = () => {
      if (!board) return;
      if (!board.nodes.length) {
        toast('这张板还是空的，没有可以导出的卡片', 2200);
        return;
      }
      const data = buildCanvas(board);
      const json = JSON.stringify(data, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = el('a', {
        href: url,
        download: (board.title.replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 28) || '白板') + '.canvas',
      });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1200);
      toast('已导出 ' + data.nodes.length + ' 张卡片、' + data.edges.length + ' 条连线', 2400);
    };

    const importCanvasFile = async (file) => {
      if (!file || !board || disposed) return;
      if (!/\.canvas$/i.test(file.name || '') && !/json/i.test(file.type || '')) {
        toast('请选择 Obsidian 的 .canvas 文件');
        return;
      }

      let text = '';
      let previewParsed;
      try {
        text = await readTextFile(file);
        previewParsed = parseCanvas(text, { maxNodes: NODES_MAX, maxEdges: EDGES_MAX });
      } catch (err) {
        // 读文件期间页面可能已经切走；失败提示不要追到新页面。
        if (!disposed && root.isConnected) {
          toast('Canvas 导入失败：' + (err && err.message ? err.message : '文件无法解析'), 3200);
        }
        return;
      }

      // FileReader 是异步的：切页后再继续会往 body 上挂导入遮罩，必须在这里截断。
      if (disposed || !root.isConnected) return;

      if (!previewParsed.nodes.length) {
        toast('这个 Canvas 里没有可导入的文字卡片', 2600);
        return;
      }

      const canNew = boards.length < BOARDS_MAX;
      let mode = 'append';
      if (board.nodes.length) {
        const choice = await askImportTarget(importSummary(previewParsed), canNew);
        // 弹窗选择期间也可能切页；取消 / 卸载时同样不能再改数据。
        if (!choice || disposed || !root.isConnected) return;
        mode = choice;
      }

      let target = board;
      let before = snapshotBoard();
      if (mode === 'new') {
        if (!canNew) { toast('白板数量已到上限，先删一张再新建', 2400); return; }
        saveViewNow();
        saveQueryNow(board.id, query);
        const base = String(file.name || '').replace(/\.canvas$/i, '').replace(/\s+/g, ' ').trim().slice(0, 18);
        const b = blankBoard('导入 · ' + (base || 'Canvas'));
        boards.push(b);
        target = b;
        board = b;
        activeId = b.id;
        selectedEdge = '';
        edgeTools.hidden = true;
        selectedIds.clear();
        selectedAnchor = '';
        query = '';
        searchInput.value = '';
        view = { x: 120, y: 80, scale: 1 };
        ctx.ui.set({ whiteboardBoard: b.id });
        before = null;
      }

      if (target.nodes.length >= NODES_MAX) {
        toast('目标白板的卡片已经到上限了，先删几张再导入');
        return;
      }
      let parsed;
      try {
        parsed = parseCanvas(text, {
          maxNodes: NODES_MAX - target.nodes.length,
          maxEdges: EDGES_MAX - target.edges.length,
        });
      } catch (err) {
        toast('Canvas 导入失败：' + (err && err.message ? err.message : '文件无法解析'), 3200);
        return;
      }
      if (!parsed.nodes.length) {
        toast('当前板剩余容量不足，没有导入任何卡片', 2600);
        return;
      }

      const idMap = new Map();
      const nodesToAdd = parsed.nodes.map((node) => {
        const id = uid('n_');
        idMap.set(node.ref, id);
        return {
          id,
          kind: node.kind,
          x: node.x,
          y: node.y,
          w: node.w,
          h: node.h,
          text: node.text,
          done: false,
          doneAt: 0,
        };
      });
      const edgeKey = (from, to, fromSide, toSide) => from + '|' + (fromSide || '') + '>' + to + '|' + (toSide || '');
      const existingPairs = new Set(target.edges.map(edge => edgeKey(edge.from, edge.to, edge.fromSide, edge.toSide)));
      const edgesToAdd = [];
      for (const edge of parsed.edges) {
        const from = idMap.get(edge.fromRef);
        const to = idMap.get(edge.toRef);
        if (!from || !to || from === to) continue;
        const pair = edgeKey(from, to, edge.fromSide, edge.toSide);
        if (existingPairs.has(pair)) continue;
        existingPairs.add(pair);
        edgesToAdd.push({
          id: uid('e_'), from, to,
          fromSide: edge.fromSide || '',
          toSide: edge.toSide || '',
          color: edge.color || '',
          label: edge.label || '',
        });
      }

      target.nodes.push(...nodesToAdd);
      target.edges.push(...edgesToAdd);
      if (before) pushHistory(before);
      selectedEdge = '';
      cancelLink();
      persistNow('whiteboard:canvas-import');
      renderAll();
      const targetId = target.id;
      requestAnimationFrame(() => {
        if (activeId === targetId) fitView();
      });
      toast('已导入 ' + nodesToAdd.length + ' 张卡片、' + edgesToAdd.length + ' 条连线到「' + target.title + '」', 2800);
    };

    // ---------- 事件 ----------
    const paintGridBtn = () => {
      gridBtn.classList.toggle('is-on', gridOn);
      gridBtn.setAttribute('aria-pressed', gridOn ? 'true' : 'false');
      gridBtn.title = gridOn ? '网格吸附已开启（8px），点击关闭' : '网格吸附已关闭，点击开启（8px）';
    };
    paintGridBtn();
    gridBtn.addEventListener('click', () => {
      gridOn = !gridOn;
      ctx.ui.set({ whiteboardGrid: gridOn });
      paintGridBtn();
      toast(gridOn ? '网格吸附：开（8px）' : '网格吸附：关', 1500);
    });
    importBtn.addEventListener('click', () => importInput.click());
    exportBtn.addEventListener('click', exportCanvas);
    importInput.addEventListener('change', async () => {
      const file = importInput.files && importInput.files[0];
      importInput.value = '';
      if (file) await importCanvasFile(file);
    });

    searchInput.addEventListener('input', () => {
      query = searchInput.value.trim();
      applyFilter();
      scheduleQuerySave();
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const first = board && board.nodes.find(filterMatch);
        if (first) {
          centerNode(first);
          toast('已定位到匹配的卡片', 1600);
        } else {
          toast('没有匹配的卡片', 1600);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        searchInput.value = '';
        query = '';
        applyFilter();
        saveQueryNow();
        viewport.focus({ preventScroll: true });
      }
    });
    filterSelect.addEventListener('change', () => {
      kindFilter = filterSelect.value;
      ctx.ui.set({ whiteboardFilter: kindFilter });
      applyFilter();
    });
    undoBtn.addEventListener('click', undo);
    redoBtn.addEventListener('click', redo);

    newBoardBtn.addEventListener('click', newBoard);
    deleteBoardBtn.addEventListener('click', deleteBoard);
    addIdeaBtn.addEventListener('click', () => addNode('idea'));
    addStepBtn.addEventListener('click', () => addNode('step'));
    duplicateBtn.addEventListener('click', duplicateSelected);
    groupBtn.addEventListener('click', groupSelected);
    fitBtn.addEventListener('click', fitView);
    zoomOutBtn.addEventListener('click', () => {
      const rect = viewport.getBoundingClientRect();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1 / 1.18);
    });
    zoomInBtn.addEventListener('click', () => {
      const rect = viewport.getBoundingClientRect();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1.18);
    });

    empty.querySelectorAll('button')[0]?.addEventListener('click', () => addNode('step'));
    empty.querySelectorAll('button')[1]?.addEventListener('click', () => addNode('idea'));

    // 画布：左键拖空白 = 框选；右键 / 中键拖动 = 平移视角。
    // 卡片、连线、工具条自己会消费掉左键，不会误触框选。
    ctx.listen(viewport, 'contextmenu', (e) => {
      if (e.target.closest('textarea, input')) return;
      e.preventDefault();
    });

    ctx.listen(viewport, 'dblclick', (e) => {
      if (e.button !== 0 || connectFrom) return;
      if (e.target.closest('.wb-node, .wb-edge-hit, .wb-edge-label-group, .wb-edge-tools, .wb-node-tools, button, input, textarea')) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = viewport.getBoundingClientRect();
      const x = (e.clientX - rect.left - view.x) / view.scale;
      const y = (e.clientY - rect.top - view.y) / view.scale;
      addNodeAt('step', x - 120, y - 68);
    });

    ctx.listen(viewport, 'pointerdown', (e) => {
      if (e.button === 2 || e.button === 1) {
        if (e.target.closest('textarea, input')) return;
        e.preventDefault();
        try { viewport.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        pan = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, id: e.pointerId };
        viewport.classList.add('is-panning');
        viewport.focus({ preventScroll: true });
        return;
      }
      if (e.button !== 0) return;
      if (e.target.closest('.wb-node, .wb-edge-hit, .wb-edge-label-group, .wb-edge-tools, .wb-node-tools, button, input, textarea, .wb-empty')) return;
      if (connectFrom) {
        cancelLink();
        return;
      }
      clearEdgeSelection();
      const additive = e.shiftKey;
      if (!additive) {
        selectedIds.clear();
        selectedAnchor = '';
        paintSelection();
      }
      viewport.focus({ preventScroll: true });
      const rect = viewport.getBoundingClientRect();
      const elBox = el('div', { class: 'wb-marquee' });
      viewport.append(elBox);
      marquee = {
        id: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        rect,
        base: new Set(selectedIds),
        additive,
        moved: false,
        el: elBox,
      };
      try { viewport.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    });

    const clampBox = (value, min, max) => Math.max(min, Math.min(max, value));

    ctx.listen(viewport, 'pointermove', (e) => {
      if (pan && e.pointerId === pan.id) {
        view.x = pan.vx + e.clientX - pan.sx;
        view.y = pan.vy + e.clientY - pan.sy;
        applyView();
        return;
      }
      if (!marquee || e.pointerId !== marquee.id) return;
      const m = marquee;
      if (Math.abs(e.clientX - m.sx) > 3 || Math.abs(e.clientY - m.sy) > 3) m.moved = true;
      const x1 = clampBox(m.sx - m.rect.left, 0, m.rect.width);
      const y1 = clampBox(m.sy - m.rect.top, 0, m.rect.height);
      const x2 = clampBox(e.clientX - m.rect.left, 0, m.rect.width);
      const y2 = clampBox(e.clientY - m.rect.top, 0, m.rect.height);
      const left = Math.min(x1, x2);
      const top = Math.min(y1, y2);
      const w = Math.abs(x2 - x1);
      const h = Math.abs(y2 - y1);
      m.el.style.left = left + 'px';
      m.el.style.top = top + 'px';
      m.el.style.width = w + 'px';
      m.el.style.height = h + 'px';
      m.el.classList.toggle('is-on', m.moved);

      const picked = new Set(m.additive ? m.base : []);
      for (const n of board.nodes) {
        if (!filterMatch(n)) continue;
        const nx = view.x + n.x * view.scale;
        const ny = view.y + n.y * view.scale;
        const nw = n.w * view.scale;
        const nh = n.h * view.scale;
        if (nx < left + w && nx + nw > left && ny < top + h && ny + nh > top) picked.add(n.id);
      }
      selectedIds.clear();
      for (const id of picked) selectedIds.add(id);
      if (selectedIds.size !== 1) selectedAnchor = '';
      paintSelection();
    });

    const endPan = (e) => {
      if (!pan || (e && e.pointerId !== pan.id)) return;
      try { viewport.releasePointerCapture(pan.id); } catch (err) { /* 忽略 */ }
      pan = null;
      viewport.classList.remove('is-panning');
      scheduleViewSave();
    };

    const endMarquee = (e) => {
      if (!marquee || (e && e.pointerId !== marquee.id)) return;
      const m = marquee;
      marquee = null;
      try { viewport.releasePointerCapture(m.id); } catch (err) { /* 忽略 */ }
      m.el.remove();
      if (!m.moved) {
        if (!m.additive) {
          selectedIds.clear();
          selectedAnchor = '';
          paintSelection();
        }
      }
      viewport.classList.add('is-marquee-done');
      setTimeout(() => viewport.classList.remove('is-marquee-done'), 120);
    };

    ctx.listen(viewport, 'pointerup', (e) => {
      endPan(e);
      endMarquee(e);
    });
    ctx.listen(viewport, 'pointercancel', (e) => {
      endPan(e);
      endMarquee(e);
    });

    const isFileDrag = (e) => {
      const types = e.dataTransfer && e.dataTransfer.types;
      return !!types && Array.from(types).includes('Files');
    };
    ctx.listen(viewport, 'dragover', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      viewport.classList.add('is-dropping');
    });
    ctx.listen(viewport, 'dragleave', (e) => {
      if (e.relatedTarget && viewport.contains(e.relatedTarget)) return;
      viewport.classList.remove('is-dropping');
    });
    ctx.listen(viewport, 'drop', async (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      viewport.classList.remove('is-dropping');
      const file = Array.from(e.dataTransfer.files || [])[0];
      if (file) await importCanvasFile(file);
    });

    ctx.listen(viewport, 'wheel', (e) => {
      if (e.target.closest('.wb-text') || e.target.closest('.wb-md')) return; // 卡片内滚动内容，不拦截
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        zoomAt(e.clientX, e.clientY, Math.pow(1.0016, -e.deltaY));
      } else {
        view.x -= e.deltaX;
        view.y -= e.deltaY;
        applyView();
        scheduleViewSave();
      }
    }, { passive: false });

    ctx.listen(viewport, 'keydown', (e) => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
      if (document.activeElement && document.activeElement.closest
        && document.activeElement.closest('.wb-edge-tools') && e.key !== 'Escape') return;
      if (e.key === 'Escape') {
        const hadFocusAction = !!connectFrom || !!selectedEdge || selectedIds.size > 0;
        cancelLink();
        clearEdgeSelection();
        selectedIds.clear();
        selectedAnchor = '';
        paintSelection();
        // 系统全屏被 Esc 退出时 fullscreenchange 会收回布局；这里兜底
        // 全屏请求被拒绝、只剩专注布局的情况，但先让 Esc 处理连线 / 选中。
        if (!hadFocusAction && focusMode) exitFocus();
        return;
      }
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if (!selectedEdge) {
        if (selectedIds.size) {
          e.preventDefault();
          removeNodes(Array.from(selectedIds));
        }
        return;
      }
      const edge = board.edges.find(x => x.id === selectedEdge);
      if (!edge) return;
      e.preventDefault();
      removeEdge(edge);
    });

    // 撤销 / 重做 / 复制选中：只在非输入框里接管，避免抢走文字编辑的原生快捷键
    ctx.listen(document, 'keydown', (e) => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
      if (!root.isConnected || page.closest('.page-keepalive')) return;
      const key = String(e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'd') {
        e.preventDefault();
        duplicateSelected();
      }
    });

    // 窗口尺寸变化时按当前缩放重新应用视图，不重置用户已经调好的位置
    const onResize = () => {
      if (root.isConnected) applyView();
    };
    ctx.listen(window, 'resize', onResize);

    renderAll();
    if (needsFirstSave) {
      // 首次自动建板不要依赖 rAF：窗口被遮挡或隐藏时 rAF 可能长期不触发，
      // 会让 store 里短暂没有这张板，切页 / 备份时看起来像丢了数据。
      needsFirstSave = false;
      setTimeout(() => persistNow('whiteboard:init'), 0);
    }
    const mountBoardId = activeId;
    requestAnimationFrame(() => {
      // 隐藏窗口里 rAF 可能晚到；若用户已经切板，别再拿启动时那张板的视图覆盖
      if (activeId !== mountBoardId) return;
      if (storedView) applyView();
      else fitView();
    });

    return () => {
      if (disposed) return;
      if (closeImportMask) {
        closeImportMask('');
        closeImportMask = null;
      }
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      if (viewTimer) {
        clearTimeout(viewTimer);
        viewTimer = null;
      }
      if (edgeRaf) {
        cancelAnimationFrame(edgeRaf);
        edgeRaf = 0;
      }
      if (groupCountsRaf) {
        cancelAnimationFrame(groupCountsRaf);
        groupCountsRaf = 0;
      }
      // 切页 / 关闭插件前把 420ms 防抖窗口里的文字和视图落盘；先保存再置 disposed
      saveQueryNow(activeId, query);
      saveViewNow();
      persistNow('whiteboard:dispose');
      // 切页 / 关插件时不能把专注布局留在别页；系统全屏只在是我们发起时才退出。
      if (focusMode) {
        focusMode = false;
        document.body.classList.remove('wb-focus');
        if (fsOwned && document.fullscreenElement) {
          try { document.exitFullscreen().catch(() => {}); } catch (e) { /* 忽略 */ }
        }
      }
      fsOwned = false;
      disposed = true;
    };
  },
};
