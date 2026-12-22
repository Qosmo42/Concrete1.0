import { readStorage, removeStorage, writeStorage } from "./storage";

type EntryMode = "send" | "receive";

const ENTRY_MODE_KEY = "cast-entry-mode";

export function getEntryMode(): EntryMode | null {
  const raw = readStorage(ENTRY_MODE_KEY);
  return raw === "send" || raw === "receive" ? raw : null;
}

export function setEntryMode(mode: EntryMode): void {
  writeStorage(ENTRY_MODE_KEY, mode);
}

export function clearEntryMode(): void {
  removeStorage(ENTRY_MODE_KEY);
}
