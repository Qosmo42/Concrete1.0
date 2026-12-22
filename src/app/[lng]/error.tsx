"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/ui/error-state";

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    // Send the error to your monitoring service here.
    console.error(error);
  }, [error]);

  return <ErrorState onRetry={retry} />;
}
