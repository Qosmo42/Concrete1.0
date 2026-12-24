/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Outlet, useLocation } from "react-router-dom";
import { cx } from "@openmodmail/ui";
import { usePreferences } from "../auth/usePreferences";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { LoadingBlock } from "../components/QueryState";
import { RealtimeSync } from "../realtime/RealtimeSync";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import styles from "./DashboardLayout.module.css";

const COLLAPSE_KEY = "om-sidebar-collapsed";
const PanelContext = createContext<HTMLElement | null>(null);

/**
 * Render content into the layout's optional right-hand contextual panel:
 *   <RightPanel>...</RightPanel>
 * The panel only takes space while something is rendered into it.
 */
export function RightPanel({ children }: { children: ReactNode }) {
  const el = useContext(PanelContext);
  useEffect(() => {
    el?.setAttribute("data-open", "true");
    return () => el?.removeAttribute("data-open");
  }, [el]);
  return el ? createPortal(children, el) : null;
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

export function DashboardLayout() {
  const { preferences, update } = usePreferences();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawer, setDrawer] = useState(false);
  const [panelEl, setPanelEl] = useState<HTMLElement | null>(null);
  const location = useLocation();

  // Adopt the account's saved preference when it differs from this device's cache.
  const serverCollapsed = preferences.sidebarCollapsed;
  useEffect(() => {
    if (serverCollapsed !== undefined) setCollapsed(serverCollapsed);
  }, [serverCollapsed]);

  const toggleCollapsed = useCallback(() => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
    void update({ sidebarCollapsed: next }).catch(() => undefined);
  }, [collapsed, update]);

  const closeDrawer = useCallback(() => setDrawer(false), []);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawer]);

  return (
    <PanelContext.Provider value={panelEl}>
      <RealtimeSync />
      <a href="#main" className="sr-only">
        Skip to content
      </a>
      <div className={cx(styles.shell, collapsed && styles.collapsed)}>
        <Sidebar
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          open={drawer}
          onClose={closeDrawer}
        />
        <div className={styles.column}>
          <Topbar onOpenMenu={() => setDrawer(true)} />
          <div className={styles.body}>
            <main id="main" className={styles.main} tabIndex={-1}>
              <ErrorBoundary resetKey={location.pathname}>
                <Suspense fallback={<LoadingBlock />}>
                  <Outlet />
                </Suspense>
              </ErrorBoundary>
            </main>
            <aside ref={setPanelEl} className={styles.panel} aria-label="Details" />
          </div>
        </div>
      </div>
    </PanelContext.Provider>
  );
}
