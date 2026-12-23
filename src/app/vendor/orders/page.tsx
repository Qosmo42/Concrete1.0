
import { Suspense } from "react";
import Image from "next/image";
import { Package, UserRound } from "lucide-react";

import { getVendorOrders } from "@/lib/vendor-orders";
import { formatPrice } from "@/lib/format";

import StatCard from "@/components/StatCard";
import PageSkeleton from "@/components/PageSkeleton";
import OrderStatusBadge from "@/components/OrderStatusBadge";
import VendorOrderActions from "@/components/VendorOrderActions";

export const metadata = {
  title: "Incoming Orders",
};

async function VendorOrdersContent() {
  const orders = await getVendorOrders();

  const reservedOrders = orders.filter(
    (order) => order.status === "RESERVED"
  ).length;

  const confirmedOrders = orders.filter(
    (order) => order.status === "CONFIRMED"
  ).length;

  const completedOrders = orders.filter(
    (order) => order.status === "COMPLETED"
  ).length;

  const cancelledOrders = orders.filter(
    (order) => order.status === "CANCELLED"
  ).length;

  const completedOrderValue = orders
    .filter(
      (order) => order.status === "COMPLETED"
    )
    .reduce(
      (total, order) =>
        total + order.vendorTotalCents,
      0
    );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">
          Incoming Orders
        </h1>

        <p className="mt-2 text-slate-600">
          Manage reservations and fulfil orders
          for your campus stores.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          title="Total Orders"
          value={orders.length}
          description="Orders containing your products"
        />

        <StatCard
          title="Pending Reservations"
          value={reservedOrders}
          description="Awaiting confirmation"
        />

        <StatCard
          title="Confirmed Orders"
          value={confirmedOrders}
          description="Awaiting fulfilment"
        />

        <StatCard
          title="Completed Orders"
          value={completedOrders}
          description="Successfully fulfilled"
        />

        <StatCard
          title="Cancelled Orders"
          value={cancelledOrders}
          description="Cancelled reservations"
        />

        <StatCard
          title="Completed Order Value"
          value={formatPrice(completedOrderValue)}
          description="Value of completed orders"
        />
      </div>

      {orders.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <Package
            size={52}
            className="mx-auto text-slate-300"
          />

          <h2 className="mt-4 text-xl font-semibold text-slate-900">
            No incoming orders
          </h2>

          <p className="mt-2 text-slate-500">
            Orders will appear here when buyers
            reserve your products.
          </p>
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
                  <p className="font-semibold text-slate-900">
                    Order #
                    {order.id
                      .slice(0, 8)
                      .toUpperCase()}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    {order.createdAt.toLocaleString(
                      "en-PK"
                    )}
                  </p>
                </div>

                <OrderStatusBadge
                  status={order.status}
                />
              </div>

              <div className="border-b border-slate-200 p-5">
                <div className="flex items-center gap-3">
                  <div className="rounded-full bg-slate-100 p-3">
                    <UserRound
                      size={22}
                      className="text-slate-500"
                    />
                  </div>

                  <div>
                    <p className="text-xs text-slate-500">
                      Buyer
                    </p>

                    <p className="font-medium text-slate-900">
                      {order.user.name}
                    </p>
                  </div>
                </div>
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

                        <p className="text-sm text-slate-600">
                          Unit price:{" "}
                          {formatPrice(
                            item.unitPriceCents
                          )}
                        </p>
                      </div>

                      <p className="font-semibold text-slate-900">
                        {formatPrice(
                          item.quantity *
                            item.unitPriceCents
                        )}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-4 border-t border-slate-200 p-5">
                <div>
                  <p className="text-xs text-slate-500">
                    Your Order Value
                  </p>

                  <p className="text-xl font-bold text-blue-600">
                    {formatPrice(
                      order.vendorTotalCents
                    )}
                  </p>
                </div>

                {order.canManage ? (
                  <VendorOrderActions
                    key={`${order.id}:${order.status}`}
                    orderId={order.id}
                    status={order.status}
                  />
                ) : (
                  <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
                    This order contains products from
                    multiple vendors. Individual vendors
                    cannot change its overall status.
                  </p>
                )}

                {order.status === "COMPLETED" && (
                  <p className="text-sm font-medium text-green-700">
                    This order has been fulfilled.
                  </p>
                )}

                {order.status === "CANCELLED" && (
                  <p className="text-sm font-medium text-red-600">
                    This order has been cancelled.
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default function VendorOrdersPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VendorOrdersContent />
    </Suspense>
  );
}
