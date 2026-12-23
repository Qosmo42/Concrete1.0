"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Loader2, RotateCcw } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import { formatPrice } from "@/lib/catalog";
import {
  formatDate,
  nextOrderStatus,
  ORDER_STATUS_FLOW,
  shortId,
  statusLabel,
} from "@/lib/dashboard";
import { cn } from "@/lib/utils";
import type { Order, OrderStatus } from "@/types/api";

type StatusFilter = OrderStatus | "ALL";

const STATUS_VARIANT: Record<OrderStatus, NonNullable<BadgeProps["variant"]>> = {
  PENDING: "warning",
  CONFIRMED: "secondary",
  SHIPPED: "default",
  DELIVERED: "success",
};

export function OrdersPanel() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await api.get<Order[]>("/orders");
      setOrders(res);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Could not load orders.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const base: Record<StatusFilter, number> = {
      ALL: orders?.length ?? 0,
      PENDING: 0,
      CONFIRMED: 0,
      SHIPPED: 0,
      DELIVERED: 0,
    };
    orders?.forEach((o) => {
      base[o.status] += 1;
    });
    return base;
  }, [orders]);

  const visible = useMemo(
    () => (orders ?? []).filter((o) => filter === "ALL" || o.status === filter),
    [orders, filter]
  );

  async function advance(order: Order) {
    const next = nextOrderStatus(order.status);
    if (!next) return;
    setBusyId(order.id);
    try {
      const updated = await api.patch<Order>(`/orders/${order.id}/status`, { status: next });
      setOrders((prev) => prev?.map((o) => (o.id === order.id ? { ...o, ...updated } : o)) ?? prev);
      setNotice({ tone: "ok", text: `Order ${shortId(order.id)} marked ${statusLabel(next)}.` });
    } catch (err) {
      setNotice({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not update the order status.",
      });
    } finally {
      setBusyId(null);
    }
  }

  const filters: StatusFilter[] = ["ALL", ...ORDER_STATUS_FLOW];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="Filter orders by status" className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]",
                filter === f
                  ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
              )}
            >
              {f === "ALL" ? "All" : statusLabel(f)}
              <span className="ml-1.5 font-mono tabular-nums opacity-70">{counts[f]}</span>
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} aria-label="Refresh orders">
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <div aria-live="polite">
        {notice && (
          <p
            className={
              notice.tone === "ok"
                ? "rounded-md border border-[var(--accent-forest)] bg-[var(--accent-forest-soft)] px-3 py-2 text-sm text-[var(--accent-forest)]"
                : "rounded-md border border-[var(--accent-danger)] bg-[var(--accent-danger-soft)] px-3 py-2 text-sm text-[var(--accent-danger)]"
            }
          >
            {notice.text}
          </p>
        )}
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <caption className="sr-only">Customer orders</caption>
            <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs uppercase tracking-wide text-[var(--ink-secondary)]">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Order</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Customer</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Items</th>
                <th scope="col" className="px-4 py-2.5 font-medium text-right">Total</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                <th scope="col" className="px-4 py-2.5 font-medium text-right">Fulfillment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {isLoading &&
                !orders &&
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={`sk-${i}`}>
                    {Array.from({ length: 6 }).map((__, j) => (
                      <td key={j} className="px-4 py-3">
                        <Skeleton className="h-4 w-24" />
                      </td>
                    ))}
                  </tr>
                ))}

              {!isLoading && loadError && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center">
                    <p className="text-sm text-[var(--accent-danger)]">{loadError}</p>
                    <Button variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
                      Try again
                    </Button>
                  </td>
                </tr>
              )}

              {!isLoading && !loadError && visible.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-[var(--ink-secondary)]">
                    {filter === "ALL" ? "No orders yet." : `No ${statusLabel(filter).toLowerCase()} orders.`}
                  </td>
                </tr>
              )}

              {visible.map((order) => {
                const next = nextOrderStatus(order.status);
                const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
                return (
                  <tr key={order.id} className="align-top transition-colors duration-150 hover:bg-[var(--bg-canvas)]">
                    <td className="px-4 py-3">
                      <div className="font-mono font-medium text-[var(--ink-primary)]">#{shortId(order.id)}</div>
                      <div className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                        {formatDate(order.createdAt)} ·{" "}
                        <span className="font-mono">{order.paymentRef}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-[var(--ink-primary)]">{order.user?.name ?? order.shippingName}</div>
                      <div className="text-xs text-[var(--ink-secondary)]">
                        {order.shippingCity} {order.shippingPostalCode}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-secondary)]">
                      <span className="font-mono tabular-nums text-[var(--ink-primary)]">{itemCount}</span>{" "}
                      {itemCount === 1 ? "item" : "items"}
                      <div className="max-w-[220px] truncate text-xs">
                        {order.items.map((i) => i.product?.title).filter(Boolean).join(", ")}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatPrice(order.totalAmount)}</td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_VARIANT[order.status]}>{statusLabel(order.status)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {next ? (
                        <Button
                          size="sm"
                          variant={order.status === "PENDING" ? "default" : "outline"}
                          disabled={busyId === order.id}
                          onClick={() => void advance(order)}
                        >
                          {busyId === order.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          Mark {statusLabel(next)}
                        </Button>
                      ) : (
                        <span className="text-xs text-[var(--ink-secondary)]">Complete</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
