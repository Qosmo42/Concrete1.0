import { Suspense } from "react";
import type { Metadata } from "next";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import { Tasks } from "@/features/tasks/components/tasks";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT("dashboard");
  return { title: t("tasks.title") };
}

export default async function TasksPage() {
  const { t } = await getT("dashboard");

  return (
    <div className="flex flex-col gap-4">
      <Typography variant="h4" component="h1">
        {t("tasks.title")}
      </Typography>
      <Typography className="text-text-secondary">
        {t("tasks.description")}
      </Typography>
      <Suspense fallback={<Skeleton variant="rounded" height={180} />}>
        <Tasks />
      </Suspense>
    </div>
  );
}
