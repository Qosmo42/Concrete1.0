
import { Suspense } from "react";
import Link from "next/link";

import {
  Store,
  Clock,
  ShieldCheck,
  Package,
  ExternalLink,
} from "lucide-react";

import StatCard from "@/components/StatCard";
import PageSkeleton from "@/components/PageSkeleton";
import ApproveVendorButton from "@/components/ApproveVendorButton";

import { getAdminVendors } from "@/lib/admin";

async function VendorManagementContent() {
  const vendors = await getAdminVendors();

  const pendingVendors = vendors.filter(
    (vendor) => vendor.status === "PENDING"
  );

  const approvedVendors = vendors.filter(
    (vendor) => vendor.status === "APPROVED"
  );

  const sortedVendors = [...vendors].sort(
    (a, b) =>
      Number(b.status === "PENDING") -
      Number(a.status === "PENDING")
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">
          Vendor Management
        </h1>

        <p className="mt-2 text-slate-600">
          Review vendor applications and manage
          marketplace stores.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Vendors"
          value={vendors.length}
          description="Registered campus stores"
        />

        <StatCard
          title="Pending Approvals"
          value={pendingVendors.length}
          description="Awaiting administrator review"
        />

        <StatCard
          title="Approved Vendors"
          value={approvedVendors.length}
          description="Approved marketplace stores"
        />
      </div>

      {pendingVendors.length > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5">
          <Clock
            size={24}
            className="shrink-0 text-amber-600"
          />

          <p className="font-medium text-amber-900">
            {pendingVendors.length} vendor
            application(s) awaiting approval.
          </p>
        </div>
      )}

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-900">
          All Vendors
        </h2>

        {vendors.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
            No vendors found.
          </div>
        )}

        {sortedVendors.map((vendor) => (
          <article
            key={vendor.id}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div className="flex min-w-0 flex-1 items-start gap-4">
                <div className="rounded-xl bg-blue-50 p-3 text-blue-600">
                  <Store size={26} />
                </div>

                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-slate-900">
                    {vendor.name}
                  </h3>

                  <p className="mt-1 text-sm text-slate-600">
                    Owner: {vendor.owner.name}
                  </p>

                  <p className="break-all text-sm text-slate-500">
                    {vendor.owner.email}
                  </p>

                  {vendor.description && (
                    <p className="mt-3 text-sm text-slate-600">
                      {vendor.description}
                    </p>
                  )}

                  <div className="mt-4 flex items-center gap-2 text-sm text-slate-500">
                    <Package size={16} />

                    {vendor._count.products} products
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-start gap-3 sm:items-end">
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

                {vendor.status === "PENDING" && (
                  <ApproveVendorButton
                    vendorId={vendor.id}
                  />
                )}

                {vendor.status === "APPROVED" && (
                  <>
                    <div className="flex items-center gap-1 text-sm text-green-700">
                      <ShieldCheck size={16} />
                      Approved store
                    </div>

                    <Link
                      href={`/vendors/${vendor.slug}`}
                      className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:underline"
                    >
                      View Store
                      <ExternalLink size={14} />
                    </Link>
                  </>
                )}
              </div>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}

export default function AdminVendorsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VendorManagementContent />
    </Suspense>
  );
}
