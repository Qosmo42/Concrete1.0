import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/documentation")({
  head: () => ({ meta: [
    { title: "Documentation — afhub" },
    { name: "description", content: "Documentation de la plateforme afhub." },
    { property: "og:title", content: "Documentation — afhub" },
    { property: "og:description", content: "Documentation de la plateforme afhub." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  beforeLoad: () => {
    throw redirect({ to: "/" });
  },
});
