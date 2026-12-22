import Button from "@mui/material/Button";
import Link from "next/link";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { localizePath, routes } from "@/config/routes";
import { siteConfig } from "@/config/site";
import { getLanguage, getT } from "@/i18n/server";

const links = [
  { path: routes.contact, label: "nav.contact" },
  { path: routes.dashboard, label: "nav.dashboard" },
] as const;

export async function SiteHeader() {
  const lng = await getLanguage();
  const { t } = await getT();

  return (
    <header className="border-b border-divider">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-6 py-3">
        <Link
          href={localizePath(routes.home, lng)}
          className="mr-auto font-semibold"
        >
          {siteConfig.name}
        </Link>
        <nav aria-label={t("nav.main")} className="flex">
          {links.map(({ path, label }) => (
            <Button key={path} color="inherit" href={localizePath(path, lng)}>
              {t(label)}
            </Button>
          ))}
        </nav>
        <div className="flex items-center">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
