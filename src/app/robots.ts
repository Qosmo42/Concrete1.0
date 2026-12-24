import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: "https://ayox.my.id/sitemap.xml",
    host: "https://ayox.my.id"
  };
}
