import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import JsonLd from "@/components/JsonLd";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import ProductReviews from "../../_components/ProductReviews";
import ReviewSkeleton from "../../_components/ReviewSkeleton";
import { getProductById } from "@/lib/products";
import { formatPrice } from "@/lib/format";
import WishlistControl from "@/components/WishlistControl";
import ReviewControl from "@/components/ReviewControl";
import PageSkeleton from "@/components/PageSkeleton";
import ReservationControl from "@/components/ReservationControl";

type Props = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: Props): Promise<Metadata> {
  const { id } = await params;

  const product = await getProductById(id);

  if (!product) {
    return {
      title: "Product Not Found",
      description:
        "The requested product could not be found on CampusMart.",
    };
  }

  const description =
    product.description?.trim() ||
    `Shop ${product.title} from ${product.vendor.name} on CampusMart. Discover affordable products from trusted campus vendors.`;

  return {
    title: product.title,
    description: description.slice(0, 160),
  };
}

async function ProductDetails({ params }: Props) {
  const { id } = await params;

  const product = await getProductById(id);

  if (!product) {
    notFound();
  }

  const image = product.images[0];

  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ??
    "http://localhost:3000"
  ).replace(/\/+$/, "");

  const productUrl = `${baseUrl}/products/${product.id}`;

  const imageUrl = new URL(
    image?.url || "/images/product-placeholder.svg",
    baseUrl
  ).toString();

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",

    name: product.title,
    description: product.description,
    image: imageUrl,
    sku: product.id,
    category: product.category.name,
    url: productUrl,

    offers: {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: "PKR",
      price: (product.priceCents / 100).toFixed(2),

      availability:
        product.stock > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",

      seller: {
        "@type": "Organization",
        name: product.vendor.name,
      },
    },
  };

  return (
    <div className="space-y-10">
      <JsonLd data={productJsonLd} />

      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 text-sm text-slate-500"
      >
        <Link href="/">Home</Link>

        <span>/</span>

        <Link href="/products">Products</Link>

        <span>/</span>

        <span className="text-slate-900">
          {product.title}
        </span>
      </nav>

      <section className="grid gap-10 lg:grid-cols-2">
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
          <Image
  src={
    image?.url ??
    "/images/product-placeholder.svg"
  }
  alt={image?.alt || product.title}
  fill
  preload
  sizes="(max-width: 1024px) 100vw, 50vw"
  className="object-cover"
/>
        </div>

        <div className="space-y-6">
          <Link
            href={`/categories/${product.category.path}`}
            className="text-sm font-semibold uppercase tracking-wide text-blue-600"
          >
            {product.category.name}
          </Link>

          <h1 className="text-4xl font-bold text-slate-900">
            {product.title}
          </h1>

          <p className="text-slate-600">
            Sold by{" "}
            <Link
              href={`/vendors/${product.vendor.slug}`}
              className="font-semibold text-blue-600 hover:underline"
            >
              {product.vendor.name}
            </Link>
          </p>

          <p className="text-3xl font-bold text-blue-700">
            {formatPrice(product.priceCents)}
          </p>

          <p className="leading-relaxed text-slate-600">
            {product.description}
          </p>

          <div className="space-y-4">
            <Suspense
              fallback={
                <div className="h-40 animate-pulse rounded-xl bg-slate-200" />
              }
            >
              <ReservationControl
                productId={product.id}
                initialStock={product.stock}
                priceCents={product.priceCents}
              />
            </Suspense>

            <Suspense
              fallback={
                <div className="h-12 w-44 animate-pulse rounded-lg bg-slate-200" />
              }
            >
              <WishlistControl productId={product.id} />
            </Suspense>
          </div>

          <Link
            href="/products"
            className="inline-block text-sm font-medium text-blue-600 hover:underline"
          >
            Back to Products
          </Link>
        </div>
      </section>

      <section className="space-y-4 border-t border-slate-200 pt-8">
        <h2 className="text-2xl font-bold text-slate-900">
          Customer Reviews
        </h2>

        <Suspense fallback={<ReviewSkeleton />}>
          <ProductReviews productId={product.id} />
        </Suspense>

        <Suspense
          fallback={
            <div className="h-32 animate-pulse rounded-xl bg-slate-200" />
          }
        >
          <ReviewControl productId={product.id} />
        </Suspense>
      </section>
    </div>
  );
}

export default function ProductPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProductDetails {...props} />
    </Suspense>
  );
}