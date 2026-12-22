

const OPCODES_1ARG = new Set([
  4, 5, 6, 7, 8, 30, 31, 32, 33, 34, 35, 37, 38, 40, 41, 42, 43,
  44, 45, 47, 49, 50, 52, 54, 55, 65, 67
]);
const OPCODES_2ARG = new Set([39, 53, 60, 61, 66]);
const OPCODES_3ARG = new Set([56, 57, 58, 59, 62, 63]);

export function injectPredicates(code: number[]): number[] {
  let result = [...code];
  let i = 0;

  const indexMap: Record<number, number> = {};
  let currentOffset = 0;

  const insertions: { pos: number; bytes: (offset: number) => number[] }[] = [];

  while (i < result.length) {
    const op = result[i];
    indexMap[i] = i + currentOffset;

    if (Math.random() < 0.08) {
      const patternType = Math.floor(Math.random() * 3);
      const pos = i;
      if (patternType === 0) {

        insertions.push({ pos, bytes: (off) => [3, 33, pos + off + 5, 0, 0] });
        currentOffset += 5;
      } else if (patternType === 1) {

        insertions.push({ pos, bytes: (off) => [2, 33, pos + off + 3] });
        currentOffset += 3;
      } else {

        insertions.push({ pos, bytes: (off) => [36, 34, 1] });
        currentOffset += 3;
      }
    }

    i++;
    const ac = OPCODES_3ARG.has(op) ? 3 : OPCODES_2ARG.has(op) ? 2 : OPCODES_1ARG.has(op) ? 1 : 0;
    for (let arg = 0; arg < ac; arg++) {
      indexMap[i] = i + currentOffset;
      i++;
    }
  }

  indexMap[result.length] = result.length + currentOffset;

  let newCode: number[] = [];
  i = 0;
  let insertIdx = 0;
  while (i < result.length) {
    if (insertIdx < insertions.length && insertions[insertIdx].pos === i) {

      const off = newCode.length - i;
      newCode.push(...insertions[insertIdx].bytes(off));
      insertIdx++;
    }
    const op = result[i];
    newCode.push(op);
    i++;
    const ac = OPCODES_3ARG.has(op) ? 3 : OPCODES_2ARG.has(op) ? 2 : OPCODES_1ARG.has(op) ? 1 : 0;
    for (let arg = 0; arg < ac; arg++) {
      newCode.push(result[i]);
      i++;
    }
  }

  let j = 0;
  while (j < newCode.length) {
    const op = newCode[j];
    j++;
    if (op === 32 || op === 33 || op === 42 || op === 43) {

      const oldTarget = newCode[j];

      if (indexMap[oldTarget] !== undefined) {
        newCode[j] = indexMap[oldTarget];
      }
      j++;
    } else if (op === 53) {

      j++;
      const oldTarget = newCode[j];
      if (indexMap[oldTarget] !== undefined) {
        newCode[j] = indexMap[oldTarget];
      }
      j++;
    } else {
      const ac = OPCODES_3ARG.has(op) ? 3 : OPCODES_2ARG.has(op) ? 2 : OPCODES_1ARG.has(op) ? 1 : 0;
      j += ac;
    }
  }

  return newCode;
}
