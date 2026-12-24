/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Button, EmptyState, Spinner } from "@openmodmail/ui";
import { AlertCircle } from "lucide-react";
import { isApiError } from "../api/client";

export function errorMessage(e: unknown): string {
  if (isApiError(e)) return e.message;
  return e instanceof Error ? e.message : "Something went wrong";
}

export function LoadingBlock({ label = "Loading" }: { label?: string }) {
  return (
    <div style={{ display: "grid", placeItems: "center", padding: "var(--space-10)" }}>
      <Spinner size="lg" label={label} />
    </div>
  );
}

export function ErrorBlock({
  error,
  onRetry,
  title = "Couldn’t load this",
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <EmptyState
      tone="danger"
      icon={<AlertCircle size={20} />}
      title={title}
      description={errorMessage(error)}
      action={onRetry ? <Button onClick={onRetry}>Retry</Button> : undefined}
    />
  );
}
