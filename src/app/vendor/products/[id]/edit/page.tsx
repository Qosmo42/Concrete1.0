
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import ProductImageManager from "@/components/ProductImageManager";
import EditProductForm from "@/components/EditProductForm";
import PageSkeleton from "@/components/PageSkeleton";

import {
  getVendorProductForEdit,
  getProductFormData,
} from "@/lib/vendor-products";

type Props = {
  params: Promise<{
    id: string;
  }>;
};

async function EditProductContent({
  params,
}: Props) {
  const { id } = await params;

  const [product, formData] = await Promise.all([
    getVendorProductForEdit(id),
    getProductFormData(),
  ]);

  if (!product) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        href="/vendor/products"
        className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:underline"
      >
        <ArrowLeft size={16} />
        Back to My Products
      </Link>

      <div>
        <h1 className="text-3xl font-bold text-slate-900">
          Edit Product
        </h1>

        <p className="mt-2 text-slate-600">
          Update information for {product.title}.
        </p>
      </div>

      <EditProductForm
        product={{
          id: product.id,
          title: product.title,
          description: product.description,
          categoryId: product.categoryId,
          priceCents: product.priceCents,
          updatedAt: product.updatedAt.toISOString(),
          stock: product.stock,
          status: product.status,
          vendor: {
            name: product.vendor.name,
          },
        }}
        categories={formData.categories}
      />

<ProductImageManager
  productId={product.id}
  images={product.images.map((image) => ({
    id: image.id,
    url: image.url,
    alt: image.alt,
    position: image.position,
  }))}
/>

    </div>
  );
}

export default function EditProductPage({
  params,
}: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditProductContent params={params} />
    </Suspense>
  );
}
