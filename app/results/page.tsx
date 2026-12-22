import type { Metadata } from "next";
import { Results } from "@/components/results";
export const metadata: Metadata = { title: "My routine" };
export default function Page() { return <Results />; }
