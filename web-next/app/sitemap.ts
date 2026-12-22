import type { MetadataRoute } from "next";
import { SCENARIO_IDS, scenarioPath } from "@/lib/scenarios";
import { absoluteUrl } from "@/lib/site";

// Static export: evaluated once at build time into out/sitemap.xml.
export const dynamic = "force-static";

type ChangeFrequency = "weekly" | "monthly";

export default function sitemap(): MetadataRoute.Sitemap {
  const routes: Array<{ path: string; changeFrequency: ChangeFrequency; priority: number }> = [
    { path: "/", changeFrequency: "weekly", priority: 1 },
    { path: "/demo/", changeFrequency: "weekly", priority: 0.9 },
    { path: "/scenarios/", changeFrequency: "weekly", priority: 0.8 },
    { path: "/how-it-works/", changeFrequency: "monthly", priority: 0.7 },
    { path: "/honesty/", changeFrequency: "monthly", priority: 0.7 },
    ...SCENARIO_IDS.map((id) => ({
      path: scenarioPath(id),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];

  return routes.map((route) => ({
    url: absoluteUrl(route.path),
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
