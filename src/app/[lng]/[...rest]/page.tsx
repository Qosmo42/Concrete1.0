import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getT } from "@/i18n/server";

// This page always throws, so there is nothing for Next.js to validate.
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("notFound.title") };
}

/** Shows the translated not-found page for URLs that match no other route. */
export default function UnmatchedPage() {
  notFound();
}
