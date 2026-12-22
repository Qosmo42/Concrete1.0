// Vault records in one JSON file. Every save is atomic: write a temporary file, then rename.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export function openStore(file) {
  const vaults = new Map(file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).map((v) => [v.id, v]) : []);
  return {
    get: (id) => vaults.get(id),
    all: () => [...vaults.values()],
    put(vault) {
      const next = new Map(vaults).set(vault.id, vault);
      if (file) {
        writeFileSync(`${file}.tmp`, JSON.stringify([...next.values()]), { mode: 0o600 });
        renameSync(`${file}.tmp`, file);
      }
      vaults.set(vault.id, vault); // only after the disk write worked
    },
  };
}
