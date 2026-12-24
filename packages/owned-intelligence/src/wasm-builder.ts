/**
 * Pure TypeScript WebAssembly Binary Section Inspector & Minimal Deterministic Integer Module Encoder.
 *
 * Inspects `.wasm` artifacts at the bytecode level (without executing untrusted code) to enforce
 * Owned Intelligence determinism invariants:
 *   1. Valid `\0asm` v1 binary header
 *   2. Strict ascending canonical section order
 *   3. Zero Import section entries (no host I/O, no WASI, no ambient clock/randomness)
 *   4. Zero Start section (no eager initialization side effects)
 *   5. Zero mutable Globals
 *
 * Also includes a minimal pure-TypeScript LEB128 + WebAssembly bytecode encoder for standalone
 * `i32` arithmetic expressions (`+`, `-`, `*`, integer constants, and parameters), so developers
 * can compile and inspect `.wasm` shipping/pricing rules offline with zero toolchains.
 *
 * Licensed under Apache-2.0.
 */

export const enum WasmSectionId {
  Custom = 0,
  Type = 1,
  Import = 2,
  Function = 3,
  Table = 4,
  Memory = 5,
  Global = 6,
  Export = 7,
  Start = 8,
  Element = 9,
  Code = 10,
  Data = 11,
  DataCount = 12,
}

export const enum WasmOpcode {
  End = 0x0b,
  LocalGet = 0x20,
  I32Const = 0x41,
  I32Add = 0x6a,
  I32Sub = 0x6b,
  I32Mul = 0x6c,
}

export const WASM_VALTYPE_I32 = 0x7f;
export const WASM_FUNCTYPE_TAG = 0x60;
export const WASM_EXPORT_KIND_FUNC = 0x00;

export interface WasmSectionSummary {
  readonly id: number;
  readonly name: string;
  readonly offset: number;
  readonly payloadLength: number;
  readonly customName?: string;
}

export interface WasmExportSummary {
  readonly name: string;
  readonly kind: 'func' | 'table' | 'memory' | 'global' | 'unknown';
  readonly index: number;
}

export interface WasmDeterminismReport {
  readonly ok: boolean;
  readonly byteLength: number;
  readonly sections: readonly WasmSectionSummary[];
  readonly exports: readonly WasmExportSummary[];
  readonly importCount: number;
  readonly mutableGlobalCount: number;
  readonly hasStartSection: boolean;
  readonly violations: readonly string[];
}

const SECTION_NAMES: Readonly<Record<number, string>> = {
  0: 'custom',
  1: 'type',
  2: 'import',
  3: 'function',
  4: 'table',
  5: 'memory',
  6: 'global',
  7: 'export',
  8: 'start',
  9: 'element',
  10: 'code',
  11: 'data',
  12: 'datacount',
};

export function encodeUnsignedLeb128(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff) {
    throw new RangeError(`Unsigned LEB128 value out of range: ${value}`);
  }
  const out: number[] = [];
  let remaining = value >>> 0;
  do {
    let byte = remaining & 0x7f;
    remaining >>>= 7;
    if (remaining !== 0) byte |= 0x80;
    out.push(byte);
  } while (remaining !== 0);
  return new Uint8Array(out);
}

export function encodeSignedLeb128(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) {
    throw new RangeError(`Signed 32-bit LEB128 value out of range: ${value}`);
  }
  const out: number[] = [];
  let current = value | 0;
  let more = true;
  while (more) {
    let byte = current & 0x7f;
    current >>= 7;
    const signBitSet = (byte & 0x40) !== 0;
    if ((current === 0 && !signBitSet) || (current === -1 && signBitSet)) {
      more = false;
    } else {
      byte |= 0x80;
    }
    out.push(byte);
  }
  return new Uint8Array(out);
}

export function decodeUnsignedLeb128(
  bytes: Uint8Array,
  startOffset: number,
): { readonly value: number; readonly nextOffset: number } {
  let result = 0;
  let shift = 0;
  let offset = startOffset;
  for (let count = 0; count < 5; count += 1) {
    const byte = bytes[offset];
    if (byte === undefined) {
      throw new Error(`Unexpected EOF while reading u32 LEB128 at offset ${offset}`);
    }
    offset += 1;
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value: result >>> 0, nextOffset: offset };
    }
    shift += 7;
  }
  throw new Error(`u32 LEB128 exceeds 5 bytes at offset ${startOffset}`);
}

function decodeUtf8Name(
  bytes: Uint8Array,
  startOffset: number,
): { readonly text: string; readonly nextOffset: number } {
  const lenInfo = decodeUnsignedLeb128(bytes, startOffset);
  const end = lenInfo.nextOffset + lenInfo.value;
  if (end > bytes.byteLength) {
    throw new Error(`UTF-8 name length exceeds buffer at offset ${startOffset}`);
  }
  const slice = bytes.subarray(lenInfo.nextOffset, end);
  return {
    text: new TextDecoder('utf-8', { fatal: true }).decode(slice),
    nextOffset: end,
  };
}

export function inspectWasmDeterminism(bytes: Uint8Array): WasmDeterminismReport {
  const violations: string[] = [];
  const sections: WasmSectionSummary[] = [];
  const exports: WasmExportSummary[] = [];
  let importCount = 0;
  let mutableGlobalCount = 0;
  let hasStartSection = false;

  if (
    bytes.byteLength < 8 ||
    bytes[0] !== 0x00 ||
    bytes[1] !== 0x61 ||
    bytes[2] !== 0x73 ||
    bytes[3] !== 0x6d ||
    bytes[4] !== 0x01 ||
    bytes[5] !== 0x00 ||
    bytes[6] !== 0x00 ||
    bytes[7] !== 0x00
  ) {
    return {
      ok: false,
      byteLength: bytes.byteLength,
      sections: [],
      exports: [],
      importCount: 0,
      mutableGlobalCount: 0,
      hasStartSection: false,
      violations: ['Missing valid WebAssembly v1 binary header (\\0asm\\x01\\x00\\x00\\x00)'],
    };
  }

  let cursor = 8;
  let lastNonCustomId = 0;

  while (cursor < bytes.byteLength) {
    const sectionId = bytes[cursor];
    if (sectionId === undefined) break;
    const sectionOffset = cursor;
    cursor += 1;

    let sizeInfo: { readonly value: number; readonly nextOffset: number };
    try {
      sizeInfo = decodeUnsignedLeb128(bytes, cursor);
    } catch (err) {
      violations.push(err instanceof Error ? err.message : String(err));
      break;
    }

    const payloadStart = sizeInfo.nextOffset;
    const payloadEnd = payloadStart + sizeInfo.value;
    if (payloadEnd > bytes.byteLength) {
      violations.push(`Section ${sectionId} at offset ${sectionOffset} overflows binary length`);
      break;
    }

    const sectionName = SECTION_NAMES[sectionId] ?? `unknown(${sectionId})`;
    if (sectionId !== WasmSectionId.Custom) {
      if (sectionId <= lastNonCustomId) {
        violations.push(`Out-of-order or duplicate section "${sectionName}" at offset ${sectionOffset}`);
      }
      lastNonCustomId = sectionId;
    }

    let customName: string | undefined;
    try {
      if (sectionId === WasmSectionId.Custom) {
        customName = decodeUtf8Name(bytes, payloadStart).text;
      } else if (sectionId === WasmSectionId.Import) {
        const countInfo = decodeUnsignedLeb128(bytes, payloadStart);
        importCount += countInfo.value;
        if (countInfo.value > 0) {
          violations.push(`Import section declares ${countInfo.value} host import(s); 0 allowed`);
        }
      } else if (sectionId === WasmSectionId.Start) {
        hasStartSection = true;
        violations.push('Start section is prohibited in pure Owned Intelligence modules');
      } else if (sectionId === WasmSectionId.Global) {
        const countInfo = decodeUnsignedLeb128(bytes, payloadStart);
        let gCursor = countInfo.nextOffset;
        for (let g = 0; g < countInfo.value; g += 1) {
          // global_type = valtype (1 byte) + mutability (1 byte)
          const mutability = bytes[gCursor + 1];
          if (mutability === 0x01) {
            mutableGlobalCount += 1;
          }
          gCursor += 2;
          // Skip constant initializer expression up to 0x0b (end)
          while (gCursor < payloadEnd && bytes[gCursor] !== WasmOpcode.End) {
            gCursor += 1;
          }
          gCursor += 1;
        }
        if (mutableGlobalCount > 0) {
          violations.push(`Global section declares ${mutableGlobalCount} mutable global(s); 0 allowed`);
        }
      } else if (sectionId === WasmSectionId.Export) {
        const countInfo = decodeUnsignedLeb128(bytes, payloadStart);
        let eCursor = countInfo.nextOffset;
        for (let e = 0; e < countInfo.value; e += 1) {
          const nameInfo = decodeUtf8Name(bytes, eCursor);
          const kindByte = bytes[nameInfo.nextOffset];
          const idxInfo = decodeUnsignedLeb128(bytes, nameInfo.nextOffset + 1);
          eCursor = idxInfo.nextOffset;
          const kind: WasmExportSummary['kind'] =
            kindByte === 0x00
              ? 'func'
              : kindByte === 0x01
                ? 'table'
                : kindByte === 0x02
                  ? 'memory'
                  : kindByte === 0x03
                    ? 'global'
                    : 'unknown';
          exports.push({ name: nameInfo.text, kind, index: idxInfo.value });
        }
      }
    } catch (err) {
      violations.push(
        `Failed decoding section "${sectionName}": ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    sections.push({
      id: sectionId,
      name: sectionName,
      offset: sectionOffset,
      payloadLength: sizeInfo.value,
      ...(customName !== undefined ? { customName } : {}),
    });

    cursor = payloadEnd;
  }

  if (!exports.some((e) => e.kind === 'func')) {
    violations.push('Module does not export any pure function');
  }

  return {
    ok: violations.length === 0,
    byteLength: bytes.byteLength,
    sections,
    exports,
    importCount,
    mutableGlobalCount,
    hasStartSection,
    violations,
  };
}

type ExprAst =
  | { readonly kind: 'const'; readonly value: number }
  | { readonly kind: 'param'; readonly index: number }
  | { readonly kind: 'binop'; readonly op: '+' | '-' | '*'; readonly left: ExprAst; readonly right: ExprAst };

function parseExpressionToAst(expression: string, params: readonly string[]): ExprAst {
  const tokens: string[] = [];
  let i = 0;
  while (i < expression.length) {
    const ch = expression[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '(' || ch === ')') {
      tokens.push(ch);
      i += 1;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let end = i + 1;
      while (end < expression.length && /[0-9]/.test(expression[end] ?? '')) end += 1;
      tokens.push(expression.slice(i, end));
      i = end;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let end = i + 1;
      while (end < expression.length && /[A-Za-z0-9_]/.test(expression[end] ?? '')) end += 1;
      tokens.push(expression.slice(i, end));
      i = end;
      continue;
    }
    throw new Error(`Unsupported character "${ch}" in Wasm compiler input`);
  }

  let pos = 0;
  const peek = (): string | undefined => tokens[pos];
  const next = (): string => {
    const tok = tokens[pos];
    if (tok === undefined) throw new Error('Unexpected end of expression');
    pos += 1;
    return tok;
  };

  const parseAdd = (): ExprAst => {
    let left = parseMul();
    while (peek() === '+' || peek() === '-') {
      const op = next() as '+' | '-';
      left = { kind: 'binop', op, left, right: parseMul() };
    }
    return left;
  };

  const parseMul = (): ExprAst => {
    let left = parseUnary();
    while (peek() === '*') {
      next();
      left = { kind: 'binop', op: '*', left, right: parseUnary() };
    }
    return left;
  };

  const parseUnary = (): ExprAst => {
    if (peek() === '-') {
      next();
      return { kind: 'binop', op: '-', left: { kind: 'const', value: 0 }, right: parseUnary() };
    }
    return parsePrimary();
  };

  const parsePrimary = (): ExprAst => {
    const tok = next();
    if (tok === '(') {
      const inner = parseAdd();
      if (next() !== ')') throw new Error('Expected ")"');
      return inner;
    }
    if (/^[0-9]+$/.test(tok)) {
      return { kind: 'const', value: Number(tok) };
    }
    const idx = params.indexOf(tok);
    if (idx === -1) throw new Error(`Unknown parameter "${tok}"`);
    return { kind: 'param', index: idx };
  };

  const root = parseAdd();
  if (pos !== tokens.length) throw new Error('Unexpected trailing token in expression');
  return root;
}

function emitInstructions(node: ExprAst, out: number[]): void {
  if (node.kind === 'const') {
    out.push(WasmOpcode.I32Const, ...encodeSignedLeb128(node.value));
    return;
  }
  if (node.kind === 'param') {
    out.push(WasmOpcode.LocalGet, ...encodeUnsignedLeb128(node.index));
    return;
  }
  emitInstructions(node.left, out);
  emitInstructions(node.right, out);
  out.push(
    node.op === '+'
      ? WasmOpcode.I32Add
      : node.op === '-'
        ? WasmOpcode.I32Sub
        : WasmOpcode.I32Mul,
  );
}

function buildSection(id: WasmSectionId, payload: readonly number[]): number[] {
  return [id, ...encodeUnsignedLeb128(payload.length), ...payload];
}

/**
 * Compiles a pure integer arithmetic expression (`export function fn(x: number): number`)
 * directly into a minimal, deterministic, zero-import WebAssembly binary.
 */
export function encodePureIntegerWasm(
  fnName: string,
  params: readonly string[],
  expression: string,
): Uint8Array {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(fnName)) {
    throw new Error(`Invalid WebAssembly export identifier "${fnName}"`);
  }
  if (params.length === 0 || params.length > 8) {
    throw new Error('WebAssembly integer encoder requires 1..8 parameters');
  }

  const ast = parseExpressionToAst(expression, params);
  const instructions: number[] = [];
  emitInstructions(ast, instructions);
  instructions.push(WasmOpcode.End);

  const paramTypes = params.map(() => WASM_VALTYPE_I32);
  const typePayload = [
    ...encodeUnsignedLeb128(1),
    WASM_FUNCTYPE_TAG,
    ...encodeUnsignedLeb128(paramTypes.length),
    ...paramTypes,
    ...encodeUnsignedLeb128(1),
    WASM_VALTYPE_I32,
  ];

  const funcPayload = [...encodeUnsignedLeb128(1), ...encodeUnsignedLeb128(0)];

  const nameBytes = new TextEncoder().encode(fnName);
  const exportPayload = [
    ...encodeUnsignedLeb128(1),
    ...encodeUnsignedLeb128(nameBytes.byteLength),
    ...nameBytes,
    WASM_EXPORT_KIND_FUNC,
    ...encodeUnsignedLeb128(0),
  ];

  // Function body = 0 local declarations + instructions
  const funcBody = [0x00, ...instructions];
  const codePayload = [
    ...encodeUnsignedLeb128(1),
    ...encodeUnsignedLeb128(funcBody.length),
    ...funcBody,
  ];

  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...buildSection(WasmSectionId.Type, typePayload),
    ...buildSection(WasmSectionId.Function, funcPayload),
    ...buildSection(WasmSectionId.Export, exportPayload),
    ...buildSection(WasmSectionId.Code, codePayload),
  ]);
}
