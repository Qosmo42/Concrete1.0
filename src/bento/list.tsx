'use client';

import { Copy } from 'lucide-react';

import { DoKey } from '@/site/controls';

import { Board } from './board';
import { BOARDS } from './boards';
import { boardCode } from './code';

/** These get the full width. The rest go two in a row. */
const WIDE = ['shapes', 'rims', 'in-use'];

/** Runs in the browser because the boards take their lights from the component, which is a browser file. */
export function BentoList() {
  return (
    <div className="bento-list">
      {BOARDS.map((board) => (
        <section key={board.id} id={board.id} data-wide={WIDE.includes(board.id) || undefined}>
          <Board board={board} />
          <div className="bento-foot">
            <h2>{board.name}</h2>
            <DoKey
              small
              icon={<Copy aria-hidden />}
              act={() => navigator.clipboard.writeText(boardCode(board))}
              done="Copied"
              failed="The browser blocked the copy"
            >
              Copy React
            </DoKey>
          </div>
        </section>
      ))}
    </div>
  );
}
