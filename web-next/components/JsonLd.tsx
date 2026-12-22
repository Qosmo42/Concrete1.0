import { jsonLdString } from "@/lib/seo";

/** Renders one JSON-LD block. Pass a single schema object per block. */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(data) }} />;
}
