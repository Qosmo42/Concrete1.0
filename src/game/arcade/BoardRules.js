// 五子棋、翻翻暗棋。房间与单机陪练共用走法，暗子只在翻开后同步。
const GOMOKU_N = 15;
const GOMOKU_DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

function checkGomokuWin(board, r, c) {
  const color = board[r * GOMOKU_N + c];
  if (!color) return null;
  for (const [dr, dc] of GOMOKU_DIRS) {
    const line = [[r, c]];
    for (let step = 1; step < 5; step++) {
      const nr = r + dr * step;
      const nc = c + dc * step;
      if (nr < 0 || nr >= GOMOKU_N || nc < 0 || nc >= GOMOKU_N) break;
      if (board[nr * GOMOKU_N + nc] !== color) break;
      line.push([nr, nc]);
    }
    for (let step = 1; step < 5; step++) {
      const nr = r - dr * step;
      const nc = c - dc * step;
      if (nr < 0 || nr >= GOMOKU_N || nc < 0 || nc >= GOMOKU_N) break;
      if (board[nr * GOMOKU_N + nc] !== color) break;
      line.push([nr, nc]);
    }
    if (line.length >= 5) return line;
  }
  return null;
}

function evaluateGomokuPoint(board, r, c, color) {
  let total = 0;
  let liveThrees = 0;
  let fours = 0;

  for (const [dr, dc] of GOMOKU_DIRS) {
    let count = 1;
    let openEnds = 0;
    let jumpSpace = 0;

    for (const sign of [1, -1]) {
      let nr = r + dr * sign;
      let nc = c + dc * sign;
      let blocked = false;
      let steps = 0;
      while (nr >= 0 && nr < GOMOKU_N && nc >= 0 && nc < GOMOKU_N && steps < 5) {
        const v = board[nr * GOMOKU_N + nc];
        if (v === color) {
          count++;
        } else if (v === 0) {
          openEnds++;
          // 检测跳一格的跳三/跳四棋型（如 XX_X）
          const jr = nr + dr * sign;
          const jc = nc + dc * sign;
          if (jr >= 0 && jr < GOMOKU_N && jc >= 0 && jc < GOMOKU_N && board[jr * GOMOKU_N + jc] === color) {
            jumpSpace++;
          }
          break;
        } else {
          blocked = true;
          break;
        }
        nr += dr * sign;
        nc += dc * sign;
        steps++;
      }
      if (blocked) {
        /* closed end */
      }
    }

    if (count >= 5) {
      total += 1_000_000;
    } else if (count === 4) {
      if (openEnds >= 2) {
        total += 120_000;
        fours += 2;
      } else if (openEnds === 1) {
        total += 18_000;
        fours += 1;
      }
    } else if (count === 3) {
      if (openEnds >= 2) {
        total += jumpSpace > 0 ? 14_000 : 8_200;
        liveThrees += 1;
      } else if (openEnds === 1) {
        total += jumpSpace > 0 ? 4_200 : 1_100;
      }
    } else if (count === 2) {
      if (openEnds >= 2) total += 620 + jumpSpace * 340;
      else if (openEnds === 1) total += 110;
    } else if (jumpSpace >= 1 && openEnds >= 1) {
      total += 220;
    }
  }

  // 双活三 / 冲四活三必杀交叉点加权
  if (fours >= 2) total += 85_000;
  else if (fours >= 1 && liveThrees >= 1) total += 65_000;
  else if (liveThrees >= 2) total += 42_000;

  return total;
}

export function pickGomokuAiMove(board, aiColor, humanColor) {
  let hasStone = false;
  const candidates = [];

  for (let r = 0; r < GOMOKU_N; r++) {
    for (let c = 0; c < GOMOKU_N; c++) {
      if (board[r * GOMOKU_N + c] !== 0) {
        hasStone = true;
        continue;
      }
      let near = false;
      for (let dr = -2; dr <= 2 && !near; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < GOMOKU_N && nc >= 0 && nc < GOMOKU_N && board[nr * GOMOKU_N + nc] !== 0) {
            near = true;
            break;
          }
        }
      }
      if (near) candidates.push([r, c]);
    }
  }

  if (!hasStone || candidates.length === 0) {
    return { r: 7, c: 7, defensive: false };
  }

  // 第 1 步：一步绝杀检测（优先连五）与一步必防（堵死对手连五）
  let mustBlock = null;
  const scored = [];
  for (const [r, c] of candidates) {
    const idx = r * GOMOKU_N + c;
    board[idx] = aiColor;
    const aiInstantWin = Boolean(checkGomokuWin(board, r, c));
    board[idx] = 0;
    if (aiInstantWin) {
      return { r, c, defensive: false };
    }

    board[idx] = humanColor;
    const humanInstantWin = Boolean(checkGomokuWin(board, r, c));
    board[idx] = 0;
    if (humanInstantWin && !mustBlock) {
      mustBlock = { r, c, defensive: true };
    }

    const atk = evaluateGomokuPoint(board, r, c, aiColor);
    const def = evaluateGomokuPoint(board, r, c, humanColor);
    const centerBias = (14 - (Math.abs(r - 7) + Math.abs(c - 7))) * 8;
    const baseScore = atk * 1.1 + def * 0.98 + centerBias;
    scored.push({ r, c, atk, def, centerBias, baseScore });
  }
  if (mustBlock) return mustBlock;

  // 第 2 步：对 Top-12 候选点执行 2-ply 战术前瞻（识破对手双活三/冲四活三陷阱，寻找己方必杀双威胁）
  scored.sort((a, b) => b.baseScore - a.baseScore);
  const topPool = scored.slice(0, Math.min(12, scored.length));
  const replyPool = scored.slice(0, Math.min(18, scored.length));

  let bestScore = -1e12;
  let best = { r: topPool[0].r, c: topPool[0].c, defensive: false };

  for (const cand of topPool) {
    const cIdx = cand.r * GOMOKU_N + cand.c;
    board[cIdx] = aiColor;

    // 评估若落此子，对手下一手最致命的反击分
    let maxOppReply = 0;
    let oppCanWin = false;
    for (const rep of replyPool) {
      if (rep.r === cand.r && rep.c === cand.c) continue;
      const rIdx = rep.r * GOMOKU_N + rep.c;
      if (board[rIdx] !== 0) continue;
      board[rIdx] = humanColor;
      if (checkGomokuWin(board, rep.r, rep.c)) {
        oppCanWin = true;
        maxOppReply = 1_200_000;
        board[rIdx] = 0;
        break;
      }
      board[rIdx] = 0;
      const oppThreat = evaluateGomokuPoint(board, rep.r, rep.c, humanColor);
      if (oppThreat > maxOppReply) maxOppReply = oppThreat;
    }

    // 同时检验己方下一手后续杀招潜力（冲四/活四/双活三形成压制）
    let bestFollowUp = 0;
    if (!oppCanWin) {
      for (let i = 0; i < Math.min(8, replyPool.length); i++) {
        const nxt = replyPool[i];
        if (nxt.r === cand.r && nxt.c === cand.c) continue;
        if (board[nxt.r * GOMOKU_N + nxt.c] !== 0) continue;
        const follow = evaluateGomokuPoint(board, nxt.r, nxt.c, aiColor);
        if (follow > bestFollowUp) bestFollowUp = follow;
      }
    }

    board[cIdx] = 0;

    // 2-ply 综合评分：强惩罚放任对手活四/双活三，鼓励造杀
    const tacticalScore =
      cand.atk * 1.12 +
      cand.def * 0.96 +
      bestFollowUp * 0.22 -
      maxOppReply * 0.82 +
      cand.centerBias +
      Math.random() * 8;

    if (tacticalScore > bestScore) {
      bestScore = tacticalScore;
      best = { r: cand.r, c: cand.c, defensive: cand.def >= 8000 && cand.def > cand.atk };
    }
  }
  return best;
}

const DC_ROWS = 4;
const DC_COLS = 8;
const DC_PIECE_SPECS = Object.freeze([
  { type: 'K', rank: 6, redLabel: '帅', blackLabel: '将', count: 1, val: 95 },
  { type: 'A', rank: 5, redLabel: '仕', blackLabel: '士', count: 2, val: 62 },
  { type: 'E', rank: 4, redLabel: '相', blackLabel: '象', count: 2, val: 45 },
  { type: 'R', rank: 3, redLabel: '俥', blackLabel: '车', count: 2, val: 38 },
  { type: 'H', rank: 2, redLabel: '傌', blackLabel: '马', count: 2, val: 28 },
  { type: 'C', rank: 1, redLabel: '炮', blackLabel: '炮', count: 2, val: 58 },
  { type: 'P', rank: 0, redLabel: '兵', blackLabel: '卒', count: 5, val: 22 },
]);

function createDarkChessDeck(rng) {
  const deck = [];
  let uid = 0;
  for (const side of ['red', 'black']) {
    for (const spec of DC_PIECE_SPECS) {
      for (let i = 0; i < spec.count; i++) {
        deck.push({
          uid: uid++,
          side,
          type: spec.type,
          rank: spec.rank,
          val: spec.val,
          label: side === 'red' ? spec.redLabel : spec.blackLabel,
          revealed: false,
        });
      }
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function canDarkChessCapture(attacker, defender) {
  if (!attacker || !defender || !attacker.revealed || !defender.revealed) return false;
  if (attacker.side === defender.side) return false;
  if (attacker.type === 'C') return true; // 炮翻山打任何明子
  if (attacker.rank === 0 && defender.rank === 6) return true; // 卒吃将 / 兵吃帅
  if (attacker.rank === 6 && defender.rank === 0) return false; // 将不能吃卒
  return attacker.rank >= defender.rank;
}

export function getDarkChessLegalTargets(cells, fromIdx) {
  const piece = cells[fromIdx];
  if (!piece || !piece.revealed) return [];
  const r = Math.floor(fromIdx / DC_COLS);
  const c = fromIdx % DC_COLS;
  const targets = [];
  const ortho = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  // 普通邻格移动与吃子（炮也可邻格走空位）
  for (const [dr, dc] of ortho) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= DC_ROWS || nc < 0 || nc >= DC_COLS) continue;
    const dst = nr * DC_COLS + nc;
    const occ = cells[dst];
    if (!occ) {
      targets.push(dst);
    } else if (piece.type !== 'C' && canDarkChessCapture(piece, occ)) {
      targets.push(dst);
    }
  }

  // 炮翻山打隔子（中间严格隔 1 颗任意棋子，明暗均可，目标须为敌方明子）
  if (piece.type === 'C') {
    for (const [dr, dc] of ortho) {
      let nr = r + dr;
      let nc = c + dc;
      let screenSeen = false;
      while (nr >= 0 && nr < DC_ROWS && nc >= 0 && nc < DC_COLS) {
        const dst = nr * DC_COLS + nc;
        const occ = cells[dst];
        if (occ) {
          if (!screenSeen) {
            screenSeen = true;
          } else {
            if (occ.revealed && occ.side !== piece.side) {
              targets.push(dst);
            }
            break;
          }
        }
        nr += dr;
        nc += dc;
      }
    }
  }
  return targets;
}

function getAllDarkChessMoves(cells, side) {
  const moves = [];
  for (let i = 0; i < cells.length; i++) {
    const p = cells[i];
    if (!p) continue;
    if (!p.revealed) {
      moves.push({ action: 'flip', from: i, to: null });
    } else if (!side || p.side === side) {
      const tgts = getDarkChessLegalTargets(cells, i);
      for (const to of tgts) {
        moves.push({ action: 'move', from: i, to });
      }
    }
  }
  return moves;
}

/**
 * 暗棋全向威胁检测（含邻格常规吃子 + 敌方明「炮」隔任意 1 枚棋子翻山狙杀检测）
 */
export function isSquareThreatenedInDarkChess(cells, targetIdx, victimPiece) {
  if (!victimPiece || !victimPiece.revealed) return false;
  const r = Math.floor(targetIdx / DC_COLS);
  const c = targetIdx % DC_COLS;
  const ortho = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  // 1) 邻格非炮敌子直接吃杀
  for (const [dr, dc] of ortho) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= DC_ROWS || nc < 0 || nc >= DC_COLS) continue;
    const nb = cells[nr * DC_COLS + nc];
    if (nb && nb.revealed && nb.side !== victimPiece.side && nb.type !== 'C' && canDarkChessCapture(nb, victimPiece)) {
      return true;
    }
  }

  // 2) 四方向射线扫描：检测敌方明炮是否隔恰好 1 枚炮架（明/暗子皆可）瞄准本格
  for (const [dr, dc] of ortho) {
    let nr = r + dr;
    let nc = c + dc;
    let screenSeen = false;
    while (nr >= 0 && nr < DC_ROWS && nc >= 0 && nc < DC_COLS) {
      const occ = cells[nr * DC_COLS + nc];
      if (occ) {
        if (!screenSeen) {
          screenSeen = true;
        } else {
          if (occ.revealed && occ.side !== victimPiece.side && occ.type === 'C') {
            return true;
          }
          break;
        }
      }
      nr += dr;
      nc += dc;
    }
  }
  return false;
}

function evaluateDarkChessCounterRisk(cells, aiSide) {
  const oppSide = aiSide === 'red' ? 'black' : 'red';
  let worstLoss = 0;
  for (let i = 0; i < cells.length; i++) {
    const p = cells[i];
    if (!p || !p.revealed || p.side !== oppSide) continue;
    const tgts = getDarkChessLegalTargets(cells, i);
    for (let t = 0; t < tgts.length; t++) {
      const victim = cells[tgts[t]];
      if (victim && victim.revealed && victim.side === aiSide) {
        const threatVal = victim.val + (p.rank === 0 && victim.rank === 6 ? 45 : 0);
        if (threatVal > worstLoss) worstLoss = threatVal;
      }
    }
  }
  return worstLoss;
}

export function pickDarkChessAiMove(cells, aiSide) {
  const moves = getAllDarkChessMoves(cells, aiSide);
  if (moves.length === 0) return null;

  const baseCounterRisk = aiSide ? evaluateDarkChessCounterRisk(cells, aiSide) : 0;
  let bestScore = -1e9;
  let best = moves[0];

  for (const m of moves) {
    let score = Math.random() * 5;
    if (m.action === 'move') {
      const piece = cells[m.from];
      const target = cells[m.to];
      const wasThreatened = isSquareThreatenedInDarkChess(cells, m.from, piece);

      // 2-ply 轻模拟：执行该步后检查对手最高价值立即反杀（含炮翻山狙杀与己方移动露炮架）
      const sim = cells.slice();
      sim[m.to] = piece;
      sim[m.from] = null;

      const landedThreatened = isSquareThreatenedInDarkChess(sim, m.to, piece);
      const nextCounterRisk = aiSide ? evaluateDarkChessCounterRisk(sim, aiSide) : 0;

      if (target) {
        score += 135 + target.val * 2.4;
        if (piece.rank === 0 && target.rank === 6) score += 170; // 卒吃将必吃
        if (piece.type === 'C' && target.val >= 45) score += 32; // 炮隔山打大子加分
      } else {
        // 躲避邻格或炮翻山追杀
        if (wasThreatened && !landedThreatened) {
          score += piece.val * 2.1 + 35;
        }
        // 主动抢占炮架或逼近可吃敌子
        const nextTgts = getDarkChessLegalTargets(sim, m.to);
        let bestNextCapture = 0;
        for (const nt of nextTgts) {
          const nv = sim[nt];
          if (nv && nv.revealed && nv.side !== piece.side && nv.val > bestNextCapture) {
            bestNextCapture = nv.val;
          }
        }
        score += bestNextCapture * 0.45;
      }

      if (landedThreatened) {
        score -= piece.val * 2.15;
      }
      // 2-ply 整体阵型风险变化（防止挪子给对手送炮架吃掉自家帅/车）
      const riskDelta = nextCounterRisk - baseCounterRisk;
      if (riskDelta > 0) {
        score -= riskDelta * 1.45;
      } else if (riskDelta < 0) {
        score += Math.abs(riskDelta) * 0.85;
      }
    } else {
      // 翻子基础分：优先翻开离敌方大子稍远的安全暗子，但若我方有重子正在挨打则优先逃生/吃子
      score += 44 - baseCounterRisk * 0.45;
    }
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

export function newBoard(kind, random = Math.random) {
  if (kind !== 'gomoku' && kind !== 'darkchess') throw new TypeError('棋种无效');
  const five = kind === 'gomoku';
  return { kind, cells: five ? Array(225).fill(0) : createDarkChessDeck(random),
    sides: five ? ['black', 'white'] : [null, null], captures: [[], []],
    turn: 0, ply: 0, quiet: 0, last: null, line: [], end: null };
}

export function visibleBoard(game) {
  return game.kind === 'gomoku' ? game : {
    ...game, cells: game.cells.map(p => p && !p.revealed ? { revealed:false } : p),
  };
}

export function computerPlay(g) {
  if (g.end) return null;
  if (g.kind === 'gomoku') {
    const m = pickGomokuAiMove(g.cells, g.turn + 1, 2 - g.turn);
    return m && { action:'place', to:m.r * 15 + m.c };
  }
  return pickDarkChessAiMove(visibleBoard(g).cells, g.sides[g.turn]);
}

export function movePiece(g, move) {
  if (g.end || !move) return false;
  const { action, from, to } = move;
  const { cells: c, turn: t } = g;
  const index = i => Number.isInteger(i) && i >= 0 && i < c.length;
  if (g.kind === 'gomoku') {
    if (action !== 'place' || !index(to) || c[to]) return false;
    c[to] = t + 1;
    g.last = { action, to };
    const line = checkGomokuWin(c, Math.floor(to / 15), to % 15);
    if (line) {
      g.line = line.map(([row, col]) => row * 15 + col);
      g.end = { winner:t, reason:'五子连珠' };
    } else if (g.ply === 224) g.end = { winner:null, reason:'棋盘已满' };
  } else {
    if (!index(from)) return false;
    const p = c[from];
    if (!p) return false;
    if (action === 'flip' && !p.revealed) {
      p.revealed = true;
      if (!g.sides[t]) {
        g.sides[t] = p.side;
        g.sides[1 - t] = p.side === 'red' ? 'black' : 'red';
      }
      g.last = { action, to:from, label:p.label };
      g.quiet = 0;
    } else if (action === 'move' && p.revealed && p.side === g.sides[t] &&
               index(to) && getDarkChessLegalTargets(c, from).includes(to)) {
      const taken = c[to]?.label;
      if (taken) g.captures[t].push(taken);
      g.quiet = taken ? 0 : g.quiet + 1;
      c[to] = p;
      c[from] = null;
      g.last = { action, from, to, label:p.label, taken };
    } else return false;
    if (!getAllDarkChessMoves(c, g.sides[1 - t]).length) g.end = { winner:t, reason:'对方无棋可走' };
    else if (g.quiet >= 60) g.end = { winner:null, reason:'连续 60 手无吃子或翻子' };
  }
  g.ply++;
  g.turn = 1 - t;
  return true;
}
