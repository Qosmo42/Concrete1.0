"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CircleAlert, LogIn, PackageCheck, X } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { ApiError, api, getAccessToken } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { Product } from "@/types/api";

export interface CartNotice {
  id: number;
  kind: "success" | "error" | "auth";
  message: string;
}

const NOTICE_TIMEOUT_MS = 4500;

export function useAddToCart() {
  const { isAuthenticated } = useAuth();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<CartNotice | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const promptLogin = useCallback(() => {
    setNotice({
      id: Date.now(),
      kind: "auth",
      message: "Log in to add items to your cart.",
    });
  }, []);

  const addToCart = useCallback(
    async (product: Product, quantity = 1): Promise<boolean> => {
      // A stored token means the session may still be resolving; let the API decide.
      if (!isAuthenticated && !getAccessToken()) {
        promptLogin();
        return false;
      }

      setPendingId(product.id);
      try {
        await api.post("/cart/items", { productId: product.id, quantity });
        setNotice({
          id: Date.now(),
          kind: "success",
          message: `Added ${quantity} × ${product.title} to your cart.`,
        });
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          promptLogin();
        } else {
          setNotice({
            id: Date.now(),
            kind: "error",
            message:
              err instanceof Error ? err.message : "Could not add item to cart.",
          });
        }
        return false;
      } finally {
        setPendingId(null);
      }
    },
    [isAuthenticated, promptLogin]
  );

  return {
    addToCart,
    pendingId,
    notice,
    dismissNotice: () => setNotice(null),
  };
}

const NOTICE_ICON = {
  success: PackageCheck,
  error: CircleAlert,
  auth: LogIn,
} as const;

export function CartNoticeToast({
  notice,
  onDismiss,
}: {
  notice: CartNotice | null;
  onDismiss: () => void;
}) {
  const Icon = notice ? NOTICE_ICON[notice.kind] : null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-end sm:inset-x-auto sm:right-6"
    >
      {notice && Icon && (
        <div
          key={notice.id}
          className={cn(
            "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border bg-[var(--bg-surface)] p-4 text-sm shadow-sm",
            notice.kind === "success" && "border-[var(--accent-forest)]",
            notice.kind === "error" && "border-[var(--accent-danger)]",
            notice.kind === "auth" && "border-[var(--accent-primary)]"
          )}
        >
          <Icon
            aria-hidden="true"
            className={cn(
              "mt-0.5 h-4 w-4 shrink-0",
              notice.kind === "success" && "text-[var(--accent-forest)]",
              notice.kind === "error" && "text-[var(--accent-danger)]",
              notice.kind === "auth" && "text-[var(--accent-primary)]"
            )}
          />
          <div className="flex-1 space-y-1.5">
            <p className="text-[var(--ink-primary)]">{notice.message}</p>
            {notice.kind === "success" && (
              <Link
                href="/cart"
                className="font-medium text-[var(--accent-primary)] underline-offset-4 hover:underline"
              >
                View cart
              </Link>
            )}
            {notice.kind === "auth" && (
              <Link
                href="/login"
                className="font-medium text-[var(--accent-primary)] underline-offset-4 hover:underline"
              >
                Log in
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="cursor-pointer rounded-sm text-[var(--ink-secondary)] transition-colors duration-150 hover:text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
