import type { Metadata } from "next";
import { Shelf } from "@/components/shelf";
import { catalogue } from "@/lib/catalogue";
export const metadata: Metadata = { title: "The shelf", description: "Browse every product by step, concern and price." };
export default function Page() { return <Shelf products={catalogue} />; }
