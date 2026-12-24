/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { api } from "./client";
import type {
  ApiKeyInfo,
  AppNotification,
  AuditEntry,
  Category,
  CreatedApiKey,
  CreatedWebhook,
  Customer,
  CustomerDetail,
  CustomerListItem,
  IntegrationsResponse,
  Overview,
  Paginated,
  RolesResponse,
  Role,
  StaffMember,
  Team,
  Trends,
  WebhookDelivery,
  WebhookInfo,
  WorkspaceSettings,
} from "./types";

const enc = encodeURIComponent;

// customers
export const listCustomers = (q: { q?: string; page?: number; pageSize?: number } = {}) =>
  api<Paginated<CustomerListItem>>("/customers", { query: q });
export const getCustomer = (id: string) => api<CustomerDetail>(`/customers/${enc(id)}`);
export const updateCustomer = (id: string, patch: { notes?: string; blocked?: boolean }) =>
  api<CustomerDetail>(`/customers/${enc(id)}`, { method: "PATCH", body: patch });

// staff, teams, roles
export const listStaff = () => api<StaffMember[]>("/staff");
export const addStaff = (b: {
  email: string;
  displayName?: string;
  password?: string;
  roleId: string;
}) => api<{ id: string }>("/staff", { method: "POST", body: b });
export const updateStaff = (userId: string, b: { roleId?: string; teamId?: string | null }) =>
  api<{ ok: true }>(`/staff/${enc(userId)}`, { method: "PATCH", body: b });
export const removeStaff = (userId: string) =>
  api<{ ok: true }>(`/staff/${enc(userId)}`, { method: "DELETE" });
export const listTeams = () => api<Team[]>("/teams");
export const createTeam = (b: { name: string; description?: string }) =>
  api<Team>("/teams", { method: "POST", body: b });
export const deleteTeam = (id: string) =>
  api<{ ok: true }>(`/teams/${enc(id)}`, { method: "DELETE" });
export const listRoles = () => api<RolesResponse>("/roles");
export const createRole = (b: { name: string; permissions: string[] }) =>
  api<Role>("/roles", { method: "POST", body: b });
export const updateRole = (id: string, b: { name?: string; permissions?: string[] }) =>
  api<Role>(`/roles/${enc(id)}`, { method: "PATCH", body: b });
export const deleteRole = (id: string) =>
  api<{ ok: true }>(`/roles/${enc(id)}`, { method: "DELETE" });

// categories
export const listCategories = () => api<Category[]>("/categories");
export interface CategoryInput {
  name: string;
  description?: string;
  formFields?: Category["formFields"];
}
export const createCategory = (b: CategoryInput) =>
  api<Category>("/categories", { method: "POST", body: b });
export const updateCategory = (id: string, b: Partial<CategoryInput>) =>
  api<{ ok: true }>(`/categories/${enc(id)}`, { method: "PATCH", body: b });
export const deleteCategory = (id: string) =>
  api<{ ok: true }>(`/categories/${enc(id)}`, { method: "DELETE" });

// analytics, audit
export const getOverview = () => api<Overview>("/analytics/overview");
export const getTrends = (days = 30) => api<Trends>("/analytics/trends", { query: { days } });
export const listAudit = (q: { page?: number; pageSize?: number } = {}) =>
  api<Paginated<AuditEntry>>("/audit", { query: q });

// notifications
export const listNotifications = () => api<AppNotification[]>("/notifications");
export const markNotificationsRead = () =>
  api<{ ok: true }>("/notifications/read", { method: "POST" });

// integrations
export const listApiKeys = () => api<ApiKeyInfo[]>("/api-keys");
export const createApiKey = (b: { name: string; scopes: string[] }) =>
  api<CreatedApiKey>("/api-keys", { method: "POST", body: b });
export const revokeApiKey = (id: string) =>
  api<{ ok: true }>(`/api-keys/${enc(id)}`, { method: "DELETE" });
export const listWebhooks = () => api<{ webhooks: WebhookInfo[]; events: string[] }>("/webhooks");
export const createWebhook = (b: { url: string; events: string[] }) =>
  api<CreatedWebhook>("/webhooks", { method: "POST", body: b });
export const updateWebhook = (
  id: string,
  b: { url?: string; events?: string[]; active?: boolean },
) => api<{ ok: true }>(`/webhooks/${enc(id)}`, { method: "PATCH", body: b });
export const deleteWebhook = (id: string) =>
  api<{ ok: true }>(`/webhooks/${enc(id)}`, { method: "DELETE" });
export const listWebhookDeliveries = (id: string) =>
  api<WebhookDelivery[]>(`/webhooks/${enc(id)}/deliveries`);

export const getIntegrations = () => api<IntegrationsResponse>("/integrations");
export const updateGuild = (
  id: string,
  b: { ticketCategoryId?: string | null; roleMappings?: Record<string, string> },
) => api<{ ok: true }>(`/guilds/${enc(id)}`, { method: "PATCH", body: b });

// settings
export const getSettings = () => api<WorkspaceSettings>("/settings");
export const updateSettings = (b: {
  name?: string;
  settings?: WorkspaceSettings["settings"];
  branding?: WorkspaceSettings["branding"];
}) => api<WorkspaceSettings>("/settings", { method: "PATCH", body: b });

export type { Customer };
