/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@openmodmail/ui";
import { MessageCircle } from "lucide-react";
import { DISCORD_LOGIN_URL, getAuthConfig } from "../../api/auth";
import { qk } from "../../api/queryKeys";
import { errorMessage } from "../../components/QueryState";
import { safeNext } from "../../auth/redirect";
import styles from "./auth.module.css";

export function useAuthConfig() {
  return useQuery({ queryKey: qk.config, queryFn: getAuthConfig, staleTime: 60_000, retry: 1 });
}

/** Post-login destination from ?next= (validated). */
export function useNextPath(): string {
  const [params] = useSearchParams();
  return safeNext(params.get("next"));
}

export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <div className={styles.error} role="alert">
      {errorMessage(error)}
    </div>
  );
}

export function DiscordButton({ label = "Continue with Discord" }: { label?: string }) {
  return (
    <Button
      variant="secondary"
      fullWidth
      size="lg"
      leftIcon={<MessageCircle size={16} />}
      onClick={() => window.location.assign(DISCORD_LOGIN_URL)}
    >
      {label}
    </Button>
  );
}

export function Divider({ children }: { children: string }) {
  return (
    <div className={styles.divider}>
      <span>{children}</span>
    </div>
  );
}

export function AuthLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className="link">
      {children}
    </Link>
  );
}
