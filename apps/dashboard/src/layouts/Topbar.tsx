/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { HelpCircle, Menu as MenuIcon } from "lucide-react";
import { IconButton, Tooltip } from "@openmodmail/ui";
import { useAuth } from "../auth/context";
import { DOCS_URL } from "../components/Brand";
import { Breadcrumbs } from "./Breadcrumbs";
import { GlobalSearch } from "./GlobalSearch";
import { NotificationsMenu } from "./NotificationsMenu";
import { UserMenu } from "./UserMenu";
import styles from "./Topbar.module.css";

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { workspace, can } = useAuth();
  return (
    <header className={styles.topbar}>
      <span className={styles.menuBtn}>
        <IconButton label="Open menu" icon={<MenuIcon />} onClick={onOpenMenu} />
      </span>
      <div className={styles.context}>
        <span className={styles.workspace} title="Workspace">
          {workspace?.name ?? "Workspace"}
        </span>
        <span className={styles.slash} aria-hidden="true">
          /
        </span>
        <Breadcrumbs />
      </div>
      <div className={styles.spacer} />
      {can("tickets.read") && <GlobalSearch />}
      <div className={styles.actions}>
        <Tooltip content="Documentation" placement="bottom">
          <a
            href={DOCS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.helpLink}
            aria-label="Help and documentation (opens GitHub)"
          >
            <HelpCircle size={18} />
          </a>
        </Tooltip>
        <NotificationsMenu />
        <UserMenu />
      </div>
    </header>
  );
}
