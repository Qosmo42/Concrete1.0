// Hand-off between the header search and the Patient Leads page, which owns its own search box.
const KEY = 'wl-global-search';
export const GLOBAL_SEARCH_EVENT = 'wl:global-search';

export const setGlobalSearchPrefill = (term: string): void => {
  try { sessionStorage.setItem(KEY, term); } catch { /* storage unavailable: navigation still works */ }
  window.dispatchEvent(new CustomEvent(GLOBAL_SEARCH_EVENT, { detail: term }));
};

/** Reads and clears the pending prefill (one-shot). */
export const consumeGlobalSearchPrefill = (): string => {
  try {
    const v = sessionStorage.getItem(KEY) ?? '';
    sessionStorage.removeItem(KEY);
    return v;
  } catch { return ''; }
};
