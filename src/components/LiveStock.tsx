
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle,
  AlertCircle,
  Package,
  LoaderCircle,
} from "lucide-react";

import ReservationForm from "@/components/ReservationForm";

type Props = {
  productId: string;
  initialStock: number;
  priceCents: number;
  viewerRole: "GUEST" | "BUYER" | "VENDOR" | "ADMIN";
};

export default function LiveStock({
  productId,
  initialStock,
  priceCents,
  viewerRole,
}: Props) {
  const [stock, setStock] = useState(initialStock);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState(false);
  const [lastChecked, setLastChecked] = useState<
    string | null
  >(null);

  useEffect(() => {
    let active = true;

    let timer: ReturnType<typeof setTimeout>;

    const controller = new AbortController();

    async function checkStock() {
      try {
        const response = await fetch(
          `/api/products/${productId}/stock`,
          {
            cache: "no-store",
            signal: controller.signal,
          }
        );

        if (!response.ok) {
          throw new Error("Stock check failed.");
        }

        const data = await response.json();

        if (
          !Number.isInteger(data.stock) ||
          data.stock < 0
        ) {
          throw new Error("Invalid stock response.");
        }

        if (active) {
          setStock(data.stock);
          setError(false);
          setLastChecked(
            new Date().toLocaleTimeString()
          );
        }
      } catch {
        if (active && !controller.signal.aborted) {
          setError(true);
        }
      } finally {
        if (active) {
          setChecking(false);

          timer = setTimeout(checkStock, 10000);
        }
      }
    }

    void checkStock();

    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [productId]);

  return (
    <div className="space-y-4">
      <div
        aria-live="polite"
        className={`rounded-lg border p-4 ${
          error
            ? "border-amber-200 bg-amber-50"
            : stock > 0
              ? "border-green-200 bg-green-50"
              : "border-red-200 bg-red-50"
        }`}
      >
        <div className="flex items-center gap-2">
          {checking ? (
            <LoaderCircle
              size={20}
              className="animate-spin text-slate-500"
            />
          ) : error ? (
            <AlertCircle
              size={20}
              className="text-amber-600"
            />
          ) : stock > 0 ? (
            <CheckCircle
              size={20}
              className="text-green-600"
            />
          ) : (
            <Package
              size={20}
              className="text-red-600"
            />
          )}

          <span className="font-medium text-slate-800">
            {checking
              ? "Checking availability..."
              : error
                ? "Unable to verify live stock"
                : stock > 0
                  ? `${stock} units in stock`
                  : "Out of stock"}
          </span>
        </div>

        {lastChecked && (
          <p className="mt-2 text-xs text-slate-500">
            Last checked: {lastChecked}
          </p>
        )}

        <p className="mt-1 text-xs text-slate-500">
          Availability updates every 10 seconds.
        </p>
      </div>

      {!checking && !error && (
        <>
          {viewerRole === "BUYER" && (
            <ReservationForm
              productId={productId}
              priceCents={priceCents}
              stock={stock}
            />
          )}

          {viewerRole === "GUEST" && stock > 0 && (
            <Link
              href={`/login?next=${encodeURIComponent(
                `/products/${productId}`
              )}`}
              className="block rounded-lg bg-blue-600 px-5 py-3 text-center font-semibold text-white hover:bg-blue-700"
            >
              Login to Reserve
            </Link>
          )}

          {(viewerRole === "VENDOR" ||
            viewerRole === "ADMIN") && (
            <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600">
              Reservations are available to buyer accounts.
            </p>
          )}
        </>
      )}
    </div>
  );
}
