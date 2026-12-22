import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import originalHtml from "../../public/index.original.html?raw";
import metaPixelScript from "../../public/js/meta-pixel.js?raw";
import withdrawalBridgeScript from "../../public/js/withdrawal-bridge.js?raw";
import backgroundAsset from "../assets/subway-background.png.asset.json";

// Served straight from the server so the visitor's phone gets the imported page in
// the first response, instead of waiting for React to load, fetch it and rewrite the document.
const homeHtml = originalHtml
  .replace('src="js/index-Br27RYmI.js"', 'src="/js/index-resources.js"')
  .replace(/(src|href)="(images|js|css|fonts)\//g, '$1="/$2/')
  .replace('href="/images/christmas-hero.webp" as="image"', `href="${backgroundAsset.url}" as="image"`)
  .replace("</head>", () => `<script>${metaPixelScript}</script><script>${withdrawalBridgeScript}</script></head>`);

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Subway Surfers — Edição de Natal" },
      { name: "description", content: "Neve, luzes e prémios numa edição especial de Natal." },
      { property: "og:title", content: "Subway Surfers — Edição de Natal" },
      { property: "og:description", content: "Neve, luzes e prémios numa edição especial de Natal." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  server: {
    handlers: {
      GET: async () =>
        new Response(homeHtml, {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=0, must-revalidate",
          },
        }),
    },
  },
  component: Index,
});

// IMPORTANT: Replace this placeholder. See ./README.md for routing conventions.
function Index() {
  useEffect(() => {
    let cancelled = false;
    // The exported app owns the entire document and expects the original / URL.
    // Keep its HTML and compiled scripts untouched instead of rebuilding them.
    void fetch("/index.original.html")
      .then((response) => {
        if (!response.ok) throw new Error("Não foi possível carregar o projeto importado.");
        return response.text();
      })
      .then((html) => {
        if (cancelled) return;
        document.open();
        document.write(homeHtml);
        document.close();
      })
      .catch((error: unknown) => {
        console.error(error);
      });
    return () => { cancelled = true; };
  }, []);
  return null;
}
