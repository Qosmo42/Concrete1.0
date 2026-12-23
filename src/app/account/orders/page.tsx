
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { ShoppingBag, ArrowRight } from "lucide-react";

import { requireRole } from "@/lib/auth";
import { getBuyerOrders } from "@/lib/orders";
import { formatPrice } from "@/lib/format";

import StatCard from "@/components/StatCard";
import PageSkeleton from "@/components/PageSkeleton";
import OrderStatusBadge from "@/components/OrderStatusBadge";
import CancelOrderButton from "@/components/CancelOrderButton";

export const metadata = {
  title: "My Orders",
};

async function BuyerOrdersContent() {
  const user = await requireRole("BUYER");

  const orders = await getBuyerOrders(user.id);

  const activeOrders = orders.filter(
    (order) =>
      order.status === "RESERVED" ||
      order.status === "CONFIRMED"
  ).length;

  const completedOrders = orders.filter(
    (order) => order.status === "COMPLETED"
  ).length;

  const cancelledOrders = orders.filter(
    (order) => order.status === "CANCELLED"
  ).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">
          My Orders
        </h1>

        <p className="mt-2 text-slate-600">
          Track your reservations and manage your orders.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Orders"
          value={orders.length}
          description="All your orders"
        />

        <StatCard
          title="Active Orders"
          value={activeOrders}
          description="Reserved or confirmed"
        />

        <StatCard
          title="Completed"
          value={completedOrders}
          description="Successfully fulfilled"
        />

        <StatCard
          title="Cancelled"
          value={cancelledOrders}
          description="Cancelled reservations"
        />
      </div>

      {orders.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <ShoppingBag
            size={52}
            className="mx-auto text-slate-300"
          />

          <h2 className="mt-4 text-xl font-semibold">
            No orders yet
          </h2>

          <p className="mt-2 text-slate-500">
            Browse the marketplace to make your first
            reservation.
          </p>

          <Link
            href="/products"
            className="mt-6 inline-flex rounded-lg bg-blue-600 px-5 py-3 font-medium text-white hover:bg-blue-700"
          >
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => (
            <article
              key={order.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 p-5">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Order #{order.id.slice(0, 8).toUpperCase()}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    {order.createdAt.toLocaleDateString(
                      "en-PK",
                      {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      }
                    )}
                  </p>
                </div>

                <OrderStatusBadge status={order.status} />
              </div>

              <div className="divide-y divide-slate-100 px-5">
                {order.items.map((item) => {
                  const image = item.product.images[0];

                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center gap-4 py-5"
                    >
                      <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                        <Image
                          src={
                            image?.url ??
                            "/images/product-placeholder.svg"
                          }
                          alt={
                            image?.alt ||
                            item.product.title
                          }
                          fill
                          sizes="80px"
                          className="object-contain"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <h2 className="font-semibold text-slate-900">
                          {item.product.title}
                        </h2>

                        <p className="text-sm text-slate-500">
                          {item.product.vendor.name}
                        </p>

                        <p className="mt-1 text-sm text-slate-600">
                          Quantity: {item.quantity}
                        </p>
                      </div>

                      <p className="font-semibold text-slate-900">
                        {formatPrice(
                          item.unitPriceCents *
                            item.quantity
                        )}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-4 border-t border-slate-200 p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      Order Total
                    </p>

                    <p className="text-xl font-bold text-blue-600">
                      {formatPrice(order.totalCents)}
                    </p>
                  </div>

                  <Link
                    href={`/account/orders/${order.id}`}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    View Details
                    <ArrowRight size={16} />
                  </Link>
                </div>

                {order.status === "RESERVED" && (
                  <CancelOrderButton orderId={order.id} />
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default function BuyerOrdersPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BuyerOrdersContent />
    </Suspense>
  );
}
