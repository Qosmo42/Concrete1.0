import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getInitialData } from "@/api/client";
import { systemAPI } from "@/api/system";
import type { PublicConfig } from "@/types/api";

const WebsiteContext = createContext<PublicConfig | null>(null);

export function WebsiteProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<PublicConfig>(() => getInitialData().config);

  useEffect(() => {
    let active = true;
    void systemAPI
      .getInfo()
      .then((next) => {
        if (active && next) setConfig(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return <WebsiteContext.Provider value={config}>{children}</WebsiteContext.Provider>;
}

export function useWebsite(): PublicConfig {
  const ctx = useContext(WebsiteContext);
  if (!ctx) throw new Error("WebsiteProvider 尚未初始化");
  return ctx;
}
