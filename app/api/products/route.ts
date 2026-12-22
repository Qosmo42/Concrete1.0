import { NextResponse } from "next/server";
import { catalogue } from "@/lib/catalogue";
export const dynamic = "force-static";
export const GET = () => NextResponse.json({ count: catalogue.length, products: catalogue });
