"use client";

import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { useT } from "next-i18next/client";

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  const { t } = useT("common");

  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center"
    >
      <Typography variant="h5" component="h1">
        {t("error.title")}
      </Typography>
      <Typography>{t("error.description")}</Typography>
      <Button variant="contained" onClick={onRetry}>
        {t("error.retry")}
      </Button>
    </div>
  );
}
