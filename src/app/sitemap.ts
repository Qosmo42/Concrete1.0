
import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";

import { prisma } from "@/lib/prisma";

export default async function sitemap():
  Promise<MetadataRoute.Sitemap> {
  "use cache";

  cacheLife("marketplace");

  cacheTag(
    "products",
    "vendors",
    "categories"
  );

  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ??
    "http://localhost:3000"
  ).replace(/\/+$/, "");

  const [products, vendors, categories] =
    await Promise.all([
      prisma.product.findMany({
        where: {
          status: "PUBLISHED",
          vendor: {
            status: "APPROVED",
          },
        },
        select: {
          id: true,
          updatedAt: true,
        },
      }),

      prisma.vendor.findMany({
        where: {
          status: "APPROVED",
        },
        select: {
          slug: true,
        },
      }),

      prisma.category.findMany({
        select: {
          path: true,
        },
      }),
    ]);

  const staticPages: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${baseUrl}/products`,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/vendors`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/help`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];

  const productPages: MetadataRoute.Sitemap =
    products.map((product) => ({
      url: `${baseUrl}/products/${product.id}`,
      lastModified: product.updatedAt,
      changeFrequency: "daily",
      priority: 0.8,
    }));

  const vendorPages: MetadataRoute.Sitemap =
    vendors.map((vendor) => ({
      url: `${baseUrl}/vendors/${vendor.slug}`,
      changeFrequency: "weekly",
      priority: 0.7,
    }));

  const categoryPages: MetadataRoute.Sitemap =
    categories.map((category) => ({
      url: `${baseUrl}/categories/${category.path}`,
      changeFrequency: "weekly",
      priority: 0.7,
    }));

  return [
    ...staticPages,
    ...productPages,
    ...vendorPages,
    ...categoryPages,
  ];
}
