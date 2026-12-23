
import { Suspense } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Store,
  BarChart3,
  ArrowRight,
} from "lucide-react";

import StatCard from "@/components/StatCard";
import PageSkeleton from "@/components/PageSkeleton";
import { getAdminDashboardData } from "@/lib/dashboard";

async function AdminDashboardContent() {
  const data = await getAdminDashboardData();

  return (
    <div className="space-y-8">
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 to-blue-800 p-8 text-white">
        <ShieldCheck
          size={32}
          className="mb-4 text-blue-200"
        />

        <p className="text-sm font-medium text-blue-200">
          ADMINISTRATION PANEL
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          Welcome, {data.user.name}!
        </h1>

        <p className="mt-2 text-slate-200">
          Monitor and manage the CampusMart
          marketplace.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          title="Total Users"
          value={data.totalUsers}
          description="Registered platform accounts"
        />

        <StatCard
          title="Total Buyers"
          value={data.totalBuyers}
          description="Registered buyer accounts"
        />

        <StatCard
          title="Total Vendors"
          value={data.totalVendors}
          description="Registered campus stores"
        />

        <StatCard
          title="Pending Approvals"
          value={data.pendingVendors}
          description="Vendors awaiting approval"
        />

        <StatCard
          title="Total Products"
          value={data.totalProducts}
          description="Marketplace product records"
        />

        <StatCard
          title="Total Orders"
          value={data.totalOrders}
          description="Marketplace order records"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <Store
            size={28}
            className="text-blue-600"
          />

          <h2 className="mt-4 text-xl font-semibold">
            Vendor Management
          </h2>

          <p className="mt-2 text-slate-600">
            Review vendor applications and manage
            marketplace stores.
          </p>

          {data.pendingVendors > 0 && (
            <p className="mt-3 font-medium text-amber-700">
              {data.pendingVendors} vendor applications
              awaiting approval.
            </p>
          )}

          <Link
            href="/admin/vendors"
            className="mt-5 inline-flex items-center gap-2 font-medium text-blue-600 hover:underline"
          >
            Manage vendors
            <ArrowRight size={16} />
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <BarChart3
            size={28}
            className="text-blue-600"
          />

          <h2 className="mt-4 text-xl font-semibold">
            Marketplace Reports
          </h2>

          <p className="mt-2 text-slate-600">
            Review marketplace activity and
            performance.
          </p>

          <Link
            href="/admin/reports"
            className="mt-5 inline-flex items-center gap-2 font-medium text-blue-600 hover:underline"
          >
            View reports
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminDashboardContent />
    </Suspense>
  );
}
