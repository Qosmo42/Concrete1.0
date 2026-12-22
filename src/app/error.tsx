"use client";

import { ErrorFallback } from "./_components/error-fallback";

export default function Error({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <ErrorFallback
      error={error}
      retry={retry}
      title="Terjadi Kesalahan"
      description="Maaf, terjadi kesalahan saat memproses halaman ini. Silakan coba lagi atau kembali ke beranda."
      logLabel="[Route Error Boundary]:"
    />
  );
}
