
import Link from "next/link";
import { Suspense } from "react";

import {
  ShoppingBag,
  Store,
  Package,
  ArrowRight,
  BookOpen,
  Laptop,
  Pencil,
  Shirt,
  LayoutGrid,
  ShieldCheck,
  GraduationCap,
} from "lucide-react";

import { getHomeData } from "@/lib/home";
import PageSkeleton from "@/components/PageSkeleton";

import DatabaseProductCard from
  "../(shop)/_components/DatabaseProductCard";

const categoryIcons = {
  books: BookOpen,
  electronics: Laptop,
  stationery: Pencil,
  clothing: Shirt,
};

async function HomeContent() {
  const {
    featuredProducts,
    productCount,
    categories,
    vendorCount,
  } = await getHomeData();

  return (
    <div>
      <section className="bg-gradient-to-br from-blue-800 via-blue-700 to-indigo-700 text-white">
        <div className="mx-auto max-w-7xl px-6 py-20 md:py-28">
          <div className="max-w-3xl space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-medium">
              <GraduationCap size={18} />
              Built for University Students
            </span>

            <h1 className="text-4xl font-bold leading-tight md:text-6xl">
              Your Campus.
              <br />
              Your Marketplace.
            </h1>

            <p className="max-w-2xl text-lg leading-relaxed text-blue-100">
              Discover affordable textbooks,
              electronics, stationery and everyday
              essentials from trusted campus vendors.
            </p>

            <div className="flex flex-wrap gap-4">
              <Link
                href="/products"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-4 font-semibold text-blue-700 hover:bg-blue-50"
              >
                <ShoppingBag size={20} />
                Explore Products
              </Link>

              <Link
                href="/vendors"
                className="inline-flex items-center gap-2 rounded-xl border border-white/40 px-6 py-4 font-semibold hover:bg-white/10"
              >
                Browse Vendors
                <ArrowRight size={18} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl gap-6 px-6 py-10 sm:grid-cols-3">
          <div className="flex items-center gap-4">
            <Package
              size={36}
              className="text-blue-600"
            />

            <div>
              <p className="text-3xl font-bold text-slate-900">
                {productCount.toLocaleString()}
              </p>
              <p className="text-sm text-slate-500">
                Available Products
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <Store
              size={36}
              className="text-blue-600"
            />

            <div>
              <p className="text-3xl font-bold text-slate-900">
                {vendorCount}
              </p>
              <p className="text-sm text-slate-500">
                Approved Vendors
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <ShieldCheck
              size={36}
              className="text-blue-600"
            />

            <div>
              <p className="text-xl font-bold text-slate-900">
                Campus Focused
              </p>
              <p className="text-sm text-slate-500">
                Designed for Students
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-16">
        <h2 className="text-3xl font-bold text-slate-900">
          Shop by Category
        </h2>

        <p className="mt-2 text-slate-600">
          Find everything you need for campus life.
        </p>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((category) => {
            const Icon =
              categoryIcons[
                category.slug as keyof typeof categoryIcons
              ] ?? LayoutGrid;

            return (
              <Link
                key={category.id}
                href={`/categories/${category.path}`}
                className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-blue-500 hover:shadow-md"
              >
                <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Icon size={28} />
                </div>

                <h3 className="text-lg font-semibold text-slate-900">
                  {category.name}
                </h3>

                <span className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-blue-600">
                  Explore Category
                  <ArrowRight size={16} />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="bg-slate-50">
        <div className="mx-auto max-w-7xl px-6 py-16">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-3xl font-bold text-slate-900">
                Featured Products
              </h2>

              <p className="mt-2 text-slate-600">
                Discover the latest additions to CampusMart.
              </p>
            </div>

            <Link
              href="/products"
              className="inline-flex items-center gap-2 font-semibold text-blue-600 hover:underline"
            >
              View All Products
              <ArrowRight size={18} />
            </Link>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {featuredProducts.map((product) => (
              <DatabaseProductCard
                key={product.id}
                product={product}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-16">
        <div className="rounded-3xl bg-blue-700 p-8 text-center text-white md:p-14">
          <h2 className="text-3xl font-bold">
            Become a CampusMart Vendor
          </h2>

          <p className="mx-auto mt-4 max-w-xl text-blue-100">
            Reach university students and grow
            your business through our campus marketplace.
          </p>

          <Link
            href="/register"
            className="mt-6 inline-block rounded-xl bg-white px-6 py-3 font-semibold text-blue-700"
          >
            Get Started
          </Link>
        </div>
      </section>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}
