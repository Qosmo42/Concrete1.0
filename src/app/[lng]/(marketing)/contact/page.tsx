import type { Metadata } from "next";
import Typography from "@mui/material/Typography";
import { routes } from "@/config/routes";
import { ContactForm } from "@/features/contact/components/contact-form";
import { getLanguage, getT } from "@/i18n/server";
import { TranslationsProvider } from "@/i18n/translations-provider";
import { createPageMetadata } from "@/lib/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const lng = await getLanguage();
  const { t } = await getT("contact");

  return createPageMetadata({
    path: routes.contact,
    lng,
    title: t("title"),
    description: t("description"),
  });
}

export default async function ContactPage() {
  const { t } = await getT("contact");

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <Typography variant="h3" component="h1">
        {t("title")}
      </Typography>
      <Typography className="text-text-secondary">
        {t("description")}
      </Typography>
      <TranslationsProvider namespaces={["contact"]}>
        <ContactForm />
      </TranslationsProvider>
    </div>
  );
}
