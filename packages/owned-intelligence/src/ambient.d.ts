/**
 * Minimal ambient declarations for zero-dependency `tsc --noEmit` verification
 * (`node:crypto`, `node:perf_hooks`, `Buffer`, `TextEncoder`, `TextDecoder`, and `WebAssembly`)
 * without requiring `npm install`.
 * Licensed under Apache-2.0.
 */

interface Buffer extends Uint8Array {
  toString(encoding?: 'utf8' | 'base64' | 'hex' | 'latin1'): string;
}

declare var Buffer: {
  from(input: string, encoding?: 'utf8' | 'base64' | 'hex' | 'latin1'): Buffer;
  from(input: ArrayBuffer | Uint8Array | readonly number[]): Buffer;
};

declare class TextEncoder {
  encode(input?: string): Uint8Array;
}

declare class TextDecoder {
  constructor(label?: string, options?: { readonly fatal?: boolean });
  decode(input?: ArrayBuffer | ArrayBufferView): string;
}

declare namespace WebAssembly {
  interface Module {}
  interface Instance {
    readonly exports: Readonly<Record<string, unknown>>;
  }
  interface WebAssemblyInstantiatedSource {
    readonly instance: Instance;
    readonly module: Module;
  }
  interface ModuleImportDescriptor {
    readonly module: string;
    readonly name: string;
    readonly kind: string;
  }
  const Module: {
    new (bytes: ArrayBuffer | ArrayBufferView): Module;
    imports(moduleObject: Module): ModuleImportDescriptor[];
  };
  function instantiate(
    bytes: ArrayBuffer | ArrayBufferView,
    importObject?: Record<string, Record<string, unknown>>,
  ): Promise<WebAssemblyInstantiatedSource>;
}

declare module 'node:crypto' {
  export interface Hash {
    update(data: string | Uint8Array): this;
    digest(encoding: 'hex' | 'base64'): string;
  }
  export interface KeyObject {
    readonly asymmetricKeyType?: string;
  }
  export function createHash(algorithm: 'sha256' | string): Hash;
  export function randomBytes(size: number): Buffer;
  export function createPublicKey(
    key:
      | string
      | {
          readonly key: Uint8Array;
          readonly format: 'der';
          readonly type: 'spki';
        },
  ): KeyObject;
  export function createPrivateKey(
    key:
      | string
      | {
          readonly key: Uint8Array;
          readonly format: 'der';
          readonly type: 'pkcs8';
        },
  ): KeyObject;
  export function sign(
    algorithm: null | undefined,
    data: Uint8Array,
    key: KeyObject,
  ): Buffer;
  export function verify(
    algorithm: null | undefined,
    data: Uint8Array,
    key: KeyObject,
    signature: Uint8Array,
  ): boolean;
}

declare module 'node:perf_hooks' {
  export const performance: {
    now(): number;
  };
}
