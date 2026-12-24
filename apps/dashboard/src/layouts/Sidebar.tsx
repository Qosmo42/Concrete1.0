/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { NavLink } from "react-router-dom";
import { ChevronsLeft, ChevronsRight, X } from "lucide-react";
import { IconButton, Tooltip, cx } from "@openmodmail/ui";
import { useAuth } from "../auth/context";
import { Brand, Credit } from "../components/Brand";
import { useMediaQuery } from "../lib/useMediaQuery";
import { visibleSections, type NavItem } from "./nav";
import styles from "./Sidebar.module.css";

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Mobile drawer state. */
  open: boolean;
  onClose: () => void;
}

function SidebarLink({
  item,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const Icon = item.icon;
  const link = (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) => cx(styles.link, isActive && styles.active)}
      onClick={onNavigate}
      aria-label={collapsed ? item.label : undefined}
    >
      <Icon size={18} aria-hidden="true" className={styles.icon} />
      {!collapsed && <span className={styles.label}>{item.label}</span>}
    </NavLink>
  );
  return (
    <li>
      {collapsed ? (
        <Tooltip content={item.label} placement="right">
          {link}
        </Tooltip>
      ) : (
        link
      )}
    </li>
  );
}

export function Sidebar({ collapsed, onToggleCollapsed, open, onClose }: SidebarProps) {
  const { permissions } = useAuth();
  const sections = visibleSections(permissions);
  // On mobile the drawer is always full width; "collapsed" only applies to desktop.
  const mobile = useMediaQuery("(max-width: 900px)");
  const compact = collapsed && !mobile;
  return (
    <>
      {open && <div className={styles.scrim} onClick={onClose} aria-hidden="true" />}
      <aside
        className={cx(styles.sidebar, compact && styles.collapsed, open && styles.open)}
        aria-label="Primary"
      >
        <div className={styles.head}>
          <Brand compact={compact} />
          <span className={styles.closeBtn}>
            <IconButton label="Close menu" size="sm" icon={<X />} onClick={onClose} />
          </span>
        </div>
        <nav className={styles.nav}>
          {sections.map((s) => (
            <div key={s.title} className={styles.section}>
              {compact ? (
                <div className={styles.divider} aria-hidden="true" />
              ) : (
                <h2 className={styles.sectionTitle}>{s.title}</h2>
              )}
              <ul role="list" className={styles.list}>
                {s.items.map((i) => (
                  <SidebarLink key={i.to} item={i} collapsed={compact} onNavigate={onClose} />
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className={styles.foot}>
          {compact ? (
            <Tooltip content="Based on OpenModmail" placement="right">
              <span>
                <Credit compact />
              </span>
            </Tooltip>
          ) : (
            <Credit />
          )}
          <span className={styles.collapseBtn}>
            <Tooltip content={collapsed ? "Expand sidebar" : "Collapse sidebar"} placement="right">
              <IconButton
                label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                size="sm"
                icon={collapsed ? <ChevronsRight /> : <ChevronsLeft />}
                onClick={onToggleCollapsed}
                aria-expanded={!collapsed}
              />
            </Tooltip>
          </span>
        </div>
      </aside>
    </>
  );
}
