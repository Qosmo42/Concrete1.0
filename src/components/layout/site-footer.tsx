import { siteConfig } from "@/config/site";

export function SiteFooter() {
  return (
    <footer className="border-t border-divider">
      <p className="mx-auto max-w-5xl px-6 py-6 text-sm text-text-secondary">
        {siteConfig.name}
      </p>
    </footer>
  );
}
