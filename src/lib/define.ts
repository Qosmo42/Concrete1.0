import type { PromoConfig } from "./types";

/** Identity helper that types `promo.config.ts`. Pure: the Node CLI loads it without React. */
export const defineConfig = (config: PromoConfig): PromoConfig => config;
