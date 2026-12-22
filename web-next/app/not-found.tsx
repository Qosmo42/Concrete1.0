import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { SCENARIO_SUMMARIES, scenarioPath } from "@/lib/scenarios";
import { websiteJsonLd } from "@/lib/seo";
import { SITE_DEFAULT_DESCRIPTION } from "@/lib/site";

export const metadata: Metadata = {
  title: "Page not found",
  description: "That page is not part of Fog Mode. Jump back to the interactive demo or pick one of the five scenarios.",
  alternates: { canonical: "/404/" },
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <main className="page-main" id="main">
      <JsonLd data={websiteJsonLd(SITE_DEFAULT_DESCRIPTION)} />
      <section className="card page-card" aria-labelledby="notfound-title">
        <p className="eyebrow">404</p>
        <h1 id="notfound-title" className="page-title">
          Page not found
        </h1>
        <p className="page-lead">
          That page is not part of Fog Mode. Open the interactive demo, or pick one of the five scenarios to read what
          happens and why.
        </p>
        <div className="cta-row">
          <Link className="primary-button" href="/demo/">
            Open the demo
          </Link>
          <Link className="secondary-button" href="/">
            Back to home
          </Link>
        </div>
        <ul className="link-list" aria-label="Scenarios">
          {SCENARIO_SUMMARIES.map((scenario) => (
            <li key={scenario.id}>
              <Link href={scenarioPath(scenario.id)}>{scenario.title}</Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
