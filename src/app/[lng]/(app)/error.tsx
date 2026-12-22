"use client";

import { useEffect } from "react";
import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { ErrorState } from "@/components/ui/error-state";

export default function AppErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const { reset } = useQueryErrorResetBoundary();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ErrorState
      onRetry={() => {
        // Let failed queries run again before rendering them.
        reset();
        retry();
      }}
    />
  );
}
