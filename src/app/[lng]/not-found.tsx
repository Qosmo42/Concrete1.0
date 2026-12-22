import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { localizePath, routes } from "@/config/routes";
import { getLanguage, getT } from "@/i18n/server";

export default async function NotFound() {
  const lng = await getLanguage();
  const { t } = await getT();

  return (
    <main
      id="main"
      className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center"
    >
      <Typography variant="h4" component="h1">
        {t("notFound.title")}
      </Typography>
      <Typography>{t("notFound.description")}</Typography>
      <Button variant="contained" href={localizePath(routes.home, lng)}>
        {t("notFound.backHome")}
      </Button>
    </main>
  );
}
