import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';

type Color = 'w' | 'b';
type Kind = 'p' | 'r' | 'n' | 'b' | 'q' | 'k';
interface Piece {
  type: Kind;
  color: Color;
  moved: boolean;
}

@Component({
  selector: 'app-root',
  imports: [CommonModule],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './app.css',
})
export class App {
  board: (Piece | null)[] = [];
  turn: Color = 'w';
  selected: number | null = null;
  legal: number[] = [];
  ep: number | null = null;
  history: string[] = [];
  end = '';
  flipped = false;
  squares = Array.from({ length: 64 }, (_, i) => i);
  constructor() {
    this.reset();
  }
  reset(): void {
    const back: Kind[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
    this.board = Array(64).fill(null);
    for (let x = 0; x < 8; x++) {
      this.board[x] = { type: back[x], color: 'b', moved: false };
      this.board[8 + x] = { type: 'p', color: 'b', moved: false };
      this.board[48 + x] = { type: 'p', color: 'w', moved: false };
      this.board[56 + x] = { type: back[x], color: 'w', moved: false };
    }
    this.turn = 'w';
    this.selected = null;
    this.legal = [];
    this.ep = null;
    this.history = [];
    this.end = '';
  }
  other(c: Color): Color {
    return c === 'w' ? 'b' : 'w';
  }
  get shown(): number[] {
    return this.flipped ? [...this.squares].reverse() : this.squares;
  }
  square(i: number): string {
    return 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8));
  }
  glyph(p: Piece | null): string {
    if (!p) return '';
    const w = { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' };
    const b = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
    return (p.color === 'w' ? w : b)[p.type];
  }
  raw(b: (Piece | null)[], i: number, attacks = false): number[] {
    const p = b[i];
    if (!p) return [];
    const x = i % 8,
      y = Math.floor(i / 8),
      result: number[] = [];
    const inside = (a: number, z: number) => a >= 0 && a < 8 && z >= 0 && z < 8;
    const add = (a: number, z: number): boolean => {
      if (!inside(a, z)) return false;
      const j = z * 8 + a,
        t = b[j];
      if (!t) {
        result.push(j);
        return true;
      }
      if (t.color !== p.color && (attacks || t.type !== 'k')) result.push(j);
      return false;
    };
    if (p.type === 'p') {
      const d = p.color === 'w' ? -1 : 1;
      if (attacks) {
        for (const a of [x - 1, x + 1]) if (inside(a, y + d)) result.push((y + d) * 8 + a);
        return result;
      }
      if (inside(x, y + d) && !b[(y + d) * 8 + x]) {
        result.push((y + d) * 8 + x);
        if (!p.moved && !b[(y + 2 * d) * 8 + x]) result.push((y + 2 * d) * 8 + x);
      }
      for (const a of [x - 1, x + 1])
        if (inside(a, y + d)) {
          const j = (y + d) * 8 + a,
            t = b[j];
          if ((t && t.color !== p.color && t.type !== 'k') || j === this.ep) result.push(j);
        }
      return result;
    }
    if (p.type === 'n') {
      for (const [a, z] of [
        [1, 2],
        [2, 1],
        [-1, 2],
        [-2, 1],
        [1, -2],
        [2, -1],
        [-1, -2],
        [-2, -1],
      ])
        add(x + a, y + z);
      return result;
    }
    if (p.type === 'k') {
      for (let a = -1; a <= 1; a++) for (let z = -1; z <= 1; z++) if (a || z) add(x + a, y + z);
      if (!attacks && !p.moved && !this.check(b, p.color)) {
        for (const side of [-1, 1]) {
          const rx = side < 0 ? 0 : 7,
            rook = b[y * 8 + rx];
          let clear = true;
          for (let a = x + side; a !== rx; a += side) if (b[y * 8 + a]) clear = false;
          if (
            rook &&
            rook.type === 'r' &&
            rook.color === p.color &&
            !rook.moved &&
            clear &&
            !this.attacked(b, y * 8 + x + side, this.other(p.color)) &&
            !this.attacked(b, y * 8 + x + 2 * side, this.other(p.color))
          )
            result.push(y * 8 + x + 2 * side);
        }
      }
      return result;
    }
    const dirs: number[][] = [];
    if (p.type === 'b' || p.type === 'q') dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
    if (p.type === 'r' || p.type === 'q') dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    for (const [dx, dy] of dirs) {
      let a = x + dx,
        z = y + dy;
      while (inside(a, z)) {
        if (!add(a, z)) break;
        a += dx;
        z += dy;
      }
    }
    return result;
  }
  attacked(b: (Piece | null)[], square: number, by: Color): boolean {
    return b.some((p, i) => p?.color === by && this.raw(b, i, true).includes(square));
  }
  check(b: (Piece | null)[], c: Color): boolean {
    const king = b.findIndex((p) => p?.color === c && p.type === 'k');
    return king < 0 || this.attacked(b, king, this.other(c));
  }
  apply(b: (Piece | null)[], from: number, to: number): (Piece | null)[] {
    const next = b.map((p) => (p ? { ...p } : null));
    const p = next[from]!;
    if (p.type === 'p' && from % 8 !== to % 8 && !next[to])
      next[to + (p.color === 'w' ? 8 : -8)] = null;
    if (p.type === 'k' && Math.abs(to - from) === 2) {
      const rookFrom = Math.floor(from / 8) * 8 + (to > from ? 7 : 0);
      const rookTo = to > from ? to - 1 : to + 1;
      const rook = next[rookFrom];
      next[rookTo] = rook;
      next[rookFrom] = null;
      if (rook) rook.moved = true;
    }
    next[from] = null;
    p.moved = true;
    if (p.type === 'p' && (to < 8 || to >= 56)) p.type = 'q';
    next[to] = p;
    return next;
  }
  legalFrom(b: (Piece | null)[], i: number): number[] {
    const p = b[i];
    return p ? this.raw(b, i).filter((to) => !this.check(this.apply(b, i, to), p.color)) : [];
  }
  get status(): string {
    return (
      this.end ||
      (this.turn === 'w' ? 'White' : 'Black') +
        (this.check(this.board, this.turn) ? ' is in check' : ' to move')
    );
  }
  play(i: number): void {
    if (this.end) return;
    if (this.selected !== null && this.legal.includes(i)) {
      this.movePiece(this.selected, i);
      return;
    }
    const p = this.board[i];
    this.selected = p?.color === this.turn ? i : null;
    this.legal = this.selected === null ? [] : this.legalFrom(this.board, i);
  }
  movePiece(from: number, to: number): void {
    const p = this.board[from]!;
    const capture = !!this.board[to] || (p.type === 'p' && from % 8 !== to % 8);
    this.board = this.apply(this.board, from, to);
    this.ep = p.type === 'p' && Math.abs(to - from) === 16 ? (to + from) / 2 : null;
    this.history.push(this.square(from) + (capture ? ' x ' : ' - ') + this.square(to));
    this.turn = this.other(this.turn);
    this.selected = null;
    this.legal = [];
    const canMove = this.board.some(
      (piece, j) => piece?.color === this.turn && this.legalFrom(this.board, j).length > 0,
    );
    if (!canMove)
      this.end = this.check(this.board, this.turn)
        ? (this.turn === 'w' ? 'Black' : 'White') + ' wins by checkmate'
        : 'Stalemate';
  }
}
