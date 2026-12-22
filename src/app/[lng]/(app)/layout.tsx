import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { TranslationsProvider } from "@/i18n/translations-provider";
import { QueryProvider } from "@/providers/query-provider";
import { UiStoreProvider } from "@/providers/ui-store-provider";

export const metadata: Metadata = {
  robots: { index: false },
};

/**
 * Client state lives here rather than in the root layout, so marketing pages
 * do not load it. This layout does not check who the visitor is: do that next
 * to the data, see "Authentication" in the README.
 */
export default function AppLayout({ children }: LayoutProps<"/[lng]">) {
  return (
    <TranslationsProvider namespaces={["dashboard"]}>
      <QueryProvider>
        <UiStoreProvider>
          <AppShell>{children}</AppShell>
        </UiStoreProvider>
      </QueryProvider>
    </TranslationsProvider>
  );
}
