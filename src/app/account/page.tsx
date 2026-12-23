
import { Suspense } from "react";
import Link from "next/link";
import {
  ShoppingBag,
  Heart,
  ArrowRight,
} from "lucide-react";

import StatCard from "@/components/StatCard";
import PageSkeleton from "@/components/PageSkeleton";
import { getBuyerDashboardData } from "@/lib/dashboard";

async function BuyerDashboardContent() {
  const data = await getBuyerDashboardData();

  return (
    <div className="space-y-8">
      <div className="rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-600 p-8 text-white">
        <p className="text-sm font-medium text-blue-100">
          BUYER DASHBOARD
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          Welcome back, {data.user.name}!
        </h1>

        <p className="mt-2 text-blue-100">
          Manage your orders, reservations and
          favourite products.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          title="Total Orders"
          value={data.totalOrders}
          description="Your marketplace orders"
        />

        <StatCard
          title="Wishlist Items"
          value={data.wishlistCount}
          description="Your saved products"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <ShoppingBag
            size={28}
            className="text-blue-600"
          />

          <h2 className="mt-4 text-xl font-semibold">
            My Orders
          </h2>

          <p className="mt-2 text-slate-600">
            View your purchases and reservation
            history.
          </p>

          <Link
            href="/account/orders"
            className="mt-5 inline-flex items-center gap-2 font-medium text-blue-600 hover:underline"
          >
            View orders
            <ArrowRight size={16} />
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <Heart
            size={28}
            className="text-rose-500"
          />

          <h2 className="mt-4 text-xl font-semibold">
            My Wishlist
          </h2>

          <p className="mt-2 text-slate-600">
            Find all your favourite marketplace
            products.
          </p>

          <Link
            href="/account/wishlist"
            className="mt-5 inline-flex items-center gap-2 font-medium text-blue-600 hover:underline"
          >
            View wishlist
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>

      <div className="rounded-xl border border-blue-200 bg-blue-50 p-6">
        <h2 className="text-xl font-semibold text-blue-900">
          Discover something new
        </h2>

        <p className="mt-2 text-blue-700">
          Explore products from campus vendors.
        </p>

        <Link
          href="/products"
          className="mt-4 inline-flex rounded-lg bg-blue-600 px-5 py-3 font-medium text-white hover:bg-blue-700"
        >
          Browse Marketplace
        </Link>
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BuyerDashboardContent />
    </Suspense>
  );
}
