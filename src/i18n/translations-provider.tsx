import type { ReactNode } from "react";
import type { CustomTypeOptions } from "i18next";
import { I18nProvider } from "next-i18next/client";
import { defaultLanguage, defaultNS, languages } from "./config";
import { getResources, getT } from "./server";

type Namespace = keyof CustomTypeOptions["resources"];

/**
 * Sends translations to the Client Components below it. `common` is always
 * included; list any other namespace they read with `useT()`.
 * Server Components do not need this, they call `getT()`.
 */
export async function TranslationsProvider({
  namespaces = [],
  children,
}: {
  namespaces?: Namespace[];
  children: ReactNode;
}) {
  const clientNamespaces: Namespace[] = [defaultNS, ...namespaces];
  const { i18n, lng } = await getT(clientNamespaces);

  return (
    <I18nProvider
      language={lng}
      fallbackLng={defaultLanguage}
      supportedLngs={[...languages]}
      defaultNS={defaultNS}
      resources={getResources(i18n, clientNamespaces, [lng, defaultLanguage])}
    >
      {children}
    </I18nProvider>
  );
}
