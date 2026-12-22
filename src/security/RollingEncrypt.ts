

export function encryptChunk(chunk: any, baseKey: number = 0, keyPrime: number = 0): void {
  if (!chunk || !chunk.code || chunk.code.length === 0) return;
  let key = baseKey || 0x1337BEEF;
  const prime = keyPrime || 1664525;
  for (let i = 0; i < chunk.code.length; i++) {
    const op = chunk.code[i];
    if (op >= 0) {
      chunk.code[i] = op ^ (key & 0xFF);
    }
    key = (key * prime + 1013904223) >>> 0;
  }
  if (chunk.protos) {
    for (const p of chunk.protos) {
      encryptChunk(p, baseKey, keyPrime);
    }
  }
}

export function getLuaDecryptSnippet(codeVar: string, baseKey: number, keyPrime: number): string {
  return `
  if not ${codeVar}[0] then
    local _rk = ${baseKey}
    for _ri = 1, #${codeVar} do
      local _op = ${codeVar}[_ri]
      if _op >= 0 then
        ${codeVar}[_ri] = bit32.bxor(_op, bit32.band(_rk, 0xFF))
      end
      _rk = bit32.band((_rk * ${keyPrime} + 1013904223), 0xFFFFFFFF)
    end
    ${codeVar}[0] = true
  end
`;
}
