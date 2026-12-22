import { Suspense } from "react";
import type { Metadata } from "next";
import Button from "@mui/material/Button";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import { localizePath, routes } from "@/config/routes";
import { OpenTaskCount } from "@/features/tasks/components/open-task-count";
import { getLanguage, getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT("dashboard");
  return { title: t("overview.title") };
}

export default async function DashboardPage() {
  const lng = await getLanguage();
  const { t } = await getT("dashboard");

  return (
    <div className="flex flex-col items-start gap-4">
      <Typography variant="h4" component="h1">
        {t("overview.title")}
      </Typography>
      <Typography className="text-text-secondary">
        {t("overview.description")}
      </Typography>
      {/* Everything else is prerendered, only the count streams in. */}
      <Typography variant="h6" component="p">
        <Suspense fallback={<Skeleton component="span" width={140} />}>
          <OpenTaskCount />
        </Suspense>
      </Typography>
      <Button variant="outlined" href={localizePath(routes.tasks, lng)}>
        {t("overview.viewTasks")}
      </Button>
    </div>
  );
}
