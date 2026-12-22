import type { Metadata } from "next";
import { Quiz } from "@/components/quiz";
export const metadata: Metadata = { title: "Discover my skin" };
export default function Page() { return <Quiz />; }
