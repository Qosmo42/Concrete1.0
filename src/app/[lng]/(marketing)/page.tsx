import type { Metadata } from "next";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Typography from "@mui/material/Typography";
import { localizePath, routes } from "@/config/routes";
import { siteConfig } from "@/config/site";
import { getLanguage, getT } from "@/i18n/server";
import { createPageMetadata } from "@/lib/metadata";

const features = ["design", "languages", "state"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const lng = await getLanguage();
  const { t } = await getT("home");
  const metadata = createPageMetadata({
    path: routes.home,
    lng,
    title: t("title"),
    description: t("description"),
  });

  return {
    ...metadata,
    title: { absolute: `${siteConfig.name} | ${t("title")}` },
  };
}

export default async function HomePage() {
  const lng = await getLanguage();
  const { t } = await getT("home");

  return (
    <div className="flex flex-col gap-16 md:gap-24">
      <section className="flex flex-col items-start gap-6">
        <Typography
          variant="h2"
          component="h1"
          className="max-w-3xl text-4xl font-semibold text-balance md:text-6xl"
        >
          {t("title")}
        </Typography>
        <Typography className="max-w-xl text-lg text-text-secondary">
          {t("description")}
        </Typography>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="contained"
            size="large"
            href={localizePath(routes.contact, lng)}
          >
            {t("primaryAction")}
          </Button>
          <Button size="large" href={localizePath(routes.dashboard, lng)}>
            {t("secondaryAction")}
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-6">
        <Typography variant="h5" component="h2">
          {t("featuresTitle")}
        </Typography>
        <div className="grid gap-4 md:grid-cols-3">
          {features.map((feature) => (
            <Card key={feature} variant="outlined">
              <CardContent className="flex flex-col gap-2">
                <Typography variant="h6" component="h3">
                  {t(`features.${feature}.title`)}
                </Typography>
                <Typography className="text-text-secondary">
                  {t(`features.${feature}.description`)}
                </Typography>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
