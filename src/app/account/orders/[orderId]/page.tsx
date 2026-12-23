
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle, Package } from "lucide-react";
import OrderStatusBadge from "@/components/OrderStatusBadge";
import CancelOrderButton from "@/components/CancelOrderButton";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import PageSkeleton from "@/components/PageSkeleton";

export const metadata = {
  title: "Order Details",
};

type Props = {
  params: Promise<{
    orderId: string;
  }>;
};

async function OrderDetailsContent({
  params,
}: Props) {
  const user = await requireRole("BUYER");

  const { orderId } = await params;

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuidPattern.test(orderId)) {
    notFound();
  }

  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      userId: user.id,
    },
    include: {
      items: {
        include: {
          product: {
            select: {
              title: true,
              vendor: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!order) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <Link
        href="/account/orders"
        className="text-sm font-medium text-blue-600 hover:underline"
      >
        Back to My Orders
      </Link>

      {order.status === "RESERVED" && (
        <div className="rounded-xl border border-green-200 bg-green-50 p-6">
          <CheckCircle
            size={40}
            className="text-green-600"
          />

          <h1 className="mt-3 text-2xl font-bold text-green-800">
            Reservation Successful
          </h1>

          <p className="mt-2 text-green-700">
            Your products have been reserved.
          </p>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-xl font-bold text-slate-900">
          Order Details
        </h2>

        <div className="mt-4 space-y-2 text-sm text-slate-600">
          <p className="break-all">
            Order ID: {order.id}
          </p>

          <div className="flex items-center gap-2">
  <span>Status:</span>
  <OrderStatusBadge status={order.status} />
</div>

          <p>
            Created:{" "}
            {order.createdAt.toLocaleString("en-PK")}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="mb-4 text-xl font-bold text-slate-900">
          Reserved Products
        </h2>

        <div className="divide-y divide-slate-200">
          {order.items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center gap-4 py-4"
            >
              <Package
                size={32}
                className="text-slate-400"
              />

              <div className="flex-1">
                <p className="font-semibold">
                  {item.product.title}
                </p>

                <p className="text-sm text-slate-500">
                  {item.product.vendor.name}
                </p>

                <p className="text-sm text-slate-600">
                  Quantity: {item.quantity}
                </p>

                <p className="text-sm text-slate-600">
                  Unit price:{" "}
                  {formatPrice(item.unitPriceCents)}
                </p>
              </div>

              <p className="font-bold text-blue-600">
                {formatPrice(
                  item.quantity * item.unitPriceCents
                )}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex justify-between border-t border-slate-200 pt-4">
          <span className="font-semibold">
            Total Amount
          </span>

          <span className="text-2xl font-bold text-blue-600">
            {formatPrice(order.totalCents)}
          </span>
        </div>
      </div>

      <Link
        href="/products"
        className="inline-flex rounded-lg bg-blue-600 px-5 py-3 font-medium text-white hover:bg-blue-700"
      >
        Continue Shopping
        {order.status === "RESERVED" && (
  <div className="rounded-xl border border-slate-200 bg-white p-6">
    <h2 className="mb-2 text-lg font-semibold text-slate-900">
      Manage Reservation
    </h2>

    <p className="mb-4 text-sm text-slate-600">
      You can cancel your reservation before it is
      confirmed by the vendor.
    </p>

    <CancelOrderButton orderId={order.id} />
  </div>
)}

{order.status === "CANCELLED" && (
  <div className="rounded-xl border border-red-200 bg-red-50 p-5">
    <h2 className="font-semibold text-red-800">
      Order Cancelled
    </h2>

    <p className="mt-2 text-sm text-red-700">
      This reservation has been cancelled.
    </p>
  </div>
)}
      </Link>
    </div>
  );
}

export default function OrderDetailsPage({
  params,
}: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrderDetailsContent params={params} />
    </Suspense>
  );
}
