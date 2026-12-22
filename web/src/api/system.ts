import type { PublicConfig } from "@/types/api";
import { requestApi } from "./client";

export const systemAPI = {
  getInfo: () => requestApi<PublicConfig>("/api/system/info"),
};
