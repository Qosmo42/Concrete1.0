
import { Suspense } from "react";
import Link from "next/link";
import {
  Plus,
  Package,
  ClipboardList,
  Clock,
  Store,
} from "lucide-react";

import StatCard from "@/components/StatCard";
import PageSkeleton from "@/components/PageSkeleton";
import { getVendorDashboardData } from "@/lib/dashboard";

async function VendorDashboardContent() {
  const data = await getVendorDashboardData();

  const hasApprovedVendor = data.vendors.some(
    (vendor) => vendor.status === "APPROVED"
  );

  const hasPendingVendor = data.vendors.some(
    (vendor) => vendor.status === "PENDING"
  );

  return (
    <div className="space-y-8">
      <div className="rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-600 p-8 text-white">
        <p className="text-sm font-medium text-blue-100">
          VENDOR DASHBOARD
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          Welcome, {data.user.name}!
        </h1>

        <p className="mt-2 text-blue-100">
          Manage your campus stores and products.
        </p>
      </div>

      {hasPendingVendor && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5">
          <Clock
            size={24}
            className="mt-1 shrink-0 text-amber-600"
          />

          <div>
            <h2 className="font-semibold text-amber-900">
              Vendor approval pending
            </h2>

            <p className="mt-1 text-sm text-amber-800">
              Your pending store will become
              publicly visible after administrator
              approval.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="My Stores"
          value={data.vendors.length}
          description="Registered vendor profiles"
        />

        <StatCard
          title="Total Products"
          value={data.totalProducts}
          description="Products in your inventory"
        />

        <StatCard
          title="Published Products"
          value={data.publishedProducts}
          description="Products marked as published"
        />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-xl font-semibold">
          My Stores
        </h2>

        <div className="mt-4 space-y-4">
          {data.vendors.length === 0 && (
            <p className="text-slate-500">
              No vendor profiles found.
            </p>
          )}

          {data.vendors.map((vendor) => (
            <div
              key={vendor.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4"
            >
              <div className="flex items-center gap-3">
                <Store className="text-blue-600" />

                <div>
                  <h3 className="font-semibold">
                    {vendor.name}
                  </h3>

                  <p className="text-sm text-slate-500">
                    {vendor.slug}
                  </p>
                </div>
              </div>

              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  vendor.status === "APPROVED"
                    ? "bg-green-100 text-green-700"
                    : vendor.status === "PENDING"
                      ? "bg-amber-100 text-amber-700"
                      : "bg-slate-100 text-slate-700"
                }`}
              >
                {vendor.status}
              </span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <Package
            size={28}
            className="text-blue-600"
          />

          <h2 className="mt-4 text-xl font-semibold">
            Product Management
          </h2>

          <p className="mt-2 text-slate-600">
            Manage your product catalogue and
            inventory.
          </p>

          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/vendor/products"
              className="rounded-lg border border-blue-600 px-4 py-2 font-medium text-blue-600 hover:bg-blue-50"
            >
              My Products
            </Link>

            {hasApprovedVendor && (
              <Link
                href="/vendor/products/new"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
              >
                <Plus size={16} />
                Add Product
              </Link>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <ClipboardList
            size={28}
            className="text-blue-600"
          />

          <h2 className="mt-4 text-xl font-semibold">
            Incoming Orders
          </h2>

          <p className="mt-2 text-slate-600">
            View and manage customer reservations.
          </p>

          <Link
            href="/vendor/orders"
            className="mt-5 inline-block font-medium text-blue-600 hover:underline"
          >
            View orders
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function VendorDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VendorDashboardContent />
    </Suspense>
  );
}
