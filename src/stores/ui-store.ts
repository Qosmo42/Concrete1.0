import { createStore } from "zustand/vanilla";

export type UiState = {
  isSidebarOpen: boolean;
};

export type UiActions = {
  openSidebar: () => void;
  closeSidebar: () => void;
};

export type UiStore = UiState & UiActions;

const defaultState: UiState = { isSidebarOpen: false };

/** A factory, not a global store, so server requests never share state. */
export function createUiStore(initialState: UiState = defaultState) {
  return createStore<UiStore>()((set) => ({
    ...initialState,
    openSidebar: () => set({ isSidebarOpen: true }),
    closeSidebar: () => set({ isSidebarOpen: false }),
  }));
}
