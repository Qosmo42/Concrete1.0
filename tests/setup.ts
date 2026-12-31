/**
 * Vitest Global Test Setup — Spec-Compliant In-Memory Web Storage Shim
 *
 * Replaces Node 22+/26's experimental `globalThis.localStorage` accessor property
 * with a plain data property (`value`, `writable`, `configurable`) WITHOUT ever
 * reading the native getter, eliminating all `ExperimentalWarning: localStorage` noise
 * while preserving full Web Storage semantics for persistence tests.
 */

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length(): number {
      return store.size;
    },
    clear(): void {
      store.clear();
    },
    getItem(key: string): string | null {
      return store.has(String(key)) ? (store.get(String(key)) ?? null) : null;
    },
    key(index: number): string | null {
      if (index < 0 || index >= store.size) return null;
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string): void {
      store.delete(String(key));
    },
    setItem(key: string, value: string): void {
      store.set(String(key), String(value));
    },
  };
}

// Install strictly via descriptor check (NEVER evaluate `globalThis.localStorage` first!)
if (typeof window === 'undefined') {
  const existing = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  if (!existing || !('value' in existing)) {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      writable: true,
      configurable: true,
      enumerable: true,
    });
  }
}

// Register lazy studio runtime bridges synchronously for headless Vitest store tests
import '../src/core/learning';
import '../src/core/schematic';
