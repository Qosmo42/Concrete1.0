import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { countries, countryBySlug } from "@/lib/countries";
import { StandaloneCountry } from "@/components/experience/country-details";
import { Navbar } from "@/components/sections/hero";
import { Footer } from "@/components/sections/footer";
import { ChristmasCursor } from "@/components/ui/christmas-cursor";

type Props = { params: Promise<{ slug: string }> };
export function generateStaticParams() { return countries.map(({ slug }) => ({ slug })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = countryBySlug.get((await params).slug);
  return c ? { title: `Christmas in ${c.name}`, description: c.description } : {};
}
export default async function CountryPage({ params }: Props) {
  const c = countryBySlug.get((await params).slug);
  if (!c) notFound();
  return <><Navbar home={false}/><main id="main-content" className="paper standalone"><div className="content-width"><Link className="story-link" href="/#explore"><ArrowLeft size={17}/> Back to the atlas</Link><StandaloneCountry country={c}/></div></main><Footer fullCredits={false}/><ChristmasCursor/></>;
}
