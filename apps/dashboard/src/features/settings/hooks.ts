/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useQuery } from "@tanstack/react-query";
import {
  getIntegrations,
  getSettings,
  listApiKeys,
  listCategories,
  listWebhooks,
} from "../../api/admin";
import { qk } from "../../api/queryKeys";

export const useSettings = () => useQuery({ queryKey: qk.settings, queryFn: getSettings });
export const useCategories = () => useQuery({ queryKey: qk.categories, queryFn: listCategories });
export const useIntegrations = () =>
  useQuery({ queryKey: qk.integrations, queryFn: getIntegrations });
export const useApiKeys = () => useQuery({ queryKey: qk.apiKeys, queryFn: listApiKeys });
export const useWebhooks = () => useQuery({ queryKey: qk.webhooks, queryFn: listWebhooks });
