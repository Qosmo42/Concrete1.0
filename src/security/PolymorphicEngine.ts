
import type { BytecodeChunk } from "../vm/bytecode.js";

export function applyPolymorphism(chunk: BytecodeChunk, seed?: number): void {

  if (seed !== undefined) {
    const s = seed | 0;

    let state = s;
    const next = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0xffffffff;
    };

    const perm = Array.from({ length: 68 }, (_, i) => i);
    for (let i = perm.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }

    const encode = perm;
    const decode = new Array(68);
    for (let i = 0; i < 68; i++) decode[encode[i]] = i;

    const rewrite = (c: BytecodeChunk) => {
      c.code = c.code.map((op: number) => (op >= 0 && op < encode.length ? encode[op] : op));
      if (c.protos) c.protos.forEach(rewrite);
    };
    rewrite(chunk);
  } else {

  }
}
