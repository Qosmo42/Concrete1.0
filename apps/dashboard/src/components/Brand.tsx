/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import styles from "./Brand.module.css";

export const REPO_URL = "https://github.com/Rathio12/OpenModmail";
export const DOCS_URL = `${REPO_URL}/tree/main/docs`;

export function Logo({ size = 28 }: { size?: number }) {
  return <img src="/logo.svg" alt="" width={size} height={size} className={styles.logo} />;
}

/** Brand mark + wordmark. `compact` hides the wordmark (collapsed sidebar). */
export function Brand({ compact = false, to = "/" }: { compact?: boolean; to?: string }) {
  return (
    <Link to={to} className={styles.brand} aria-label="OpenModmail home">
      <Logo />
      {!compact && <span className={styles.name}>OpenModmail</span>}
    </Link>
  );
}

/** The required attribution. Keep it visible on the sidebar and every auth page. */
export function Credit({ compact = false }: { compact?: boolean }) {
  return (
    <a
      className={styles.credit}
      href={REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Based on OpenModmail (opens GitHub)"
    >
      <ExternalLink size={13} aria-hidden="true" />
      {!compact && <span>Based on OpenModmail</span>}
    </a>
  );
}
