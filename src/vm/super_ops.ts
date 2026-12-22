

import type { BytecodeChunk } from "./bytecode.js";
import { Op } from "./bytecode.js";

export const SUPER_OP_MAP = new Map<string, number>([

  ["5,30", Op.SUPER_GGET_CALL]

]);

export function detectAndFuse(code: number[]): number[] {
  const result: number[] = [];
  let i = 0;
  while (i < code.length) {
    if (i + 3 < code.length && code[i] === 5 && code[i + 2] === 30) {

      result.push(Op.SUPER_GGET_CALL, code[i + 1], code[i + 3]);
      i += 4;
    } else {
      result.push(code[i]);
      i++;
    }
  }
  return result;
}
