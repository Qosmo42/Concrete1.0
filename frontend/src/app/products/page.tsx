import type { Metadata } from "next";
import { CatalogView } from "@/components/catalog/catalog-view";
import { filtersFromParams } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Catalog — ShopAI",
  description: "Search and filter the ShopAI product catalog.",
};

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const initialFilters = filtersFromParams(await searchParams);
  return <CatalogView initialFilters={initialFilters} />;
}
