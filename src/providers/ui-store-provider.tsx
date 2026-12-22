"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { createUiStore, type UiStore } from "@/stores/ui-store";

const UiStoreContext = createContext<ReturnType<typeof createUiStore> | null>(
  null,
);

export function UiStoreProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createUiStore());
  return <UiStoreContext value={store}>{children}</UiStoreContext>;
}

/** `const isOpen = useUiStore((state) => state.isSidebarOpen)` */
export function useUiStore<T>(selector: (state: UiStore) => T): T {
  const store = useContext(UiStoreContext);
  if (!store) throw new Error("useUiStore must be used within UiStoreProvider");
  return useStore(store, selector);
}
