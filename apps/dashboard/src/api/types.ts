/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type {
  AuthorType,
  DeliveryStatus,
  MessageSource,
  TicketPriority,
  TicketStatus,
} from "@openmodmail/shared";
import type { Permission } from "@openmodmail/permissions";

/** All timestamps arrive as ISO strings. */
export type ISODate = string;

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// ---- auth -------------------------------------------------------------------------------------
export type ThemePreference = "dark" | "light" | "system";

export interface UserPreferences {
  theme?: ThemePreference;
  sidebarCollapsed?: boolean;
  discordDm?: boolean;
  notifications?: Record<string, boolean>;
}

export interface SessionUser {
  id: string;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
  discordLinked: boolean;
  discordUsername: string | null;
  /** Optional hidden name customers see instead of the display name. */
  alias: string | null;
  preferences: UserPreferences;
}

export interface WorkspaceInfo {
  id: string;
  name: string;
  slug: string;
  settings?: unknown;
  branding?: unknown;
  ticketCounter?: number;
  createdAt?: ISODate;
}
export interface RoleRef {
  id: string;
  name: string;
  systemKey: string | null;
}

export interface Me {
  user: SessionUser;
  workspace: WorkspaceInfo | null;
  role: RoleRef | null;
  permissions: Permission[];
  csrfToken: string;
  sessionId: string;
}

export interface AuthConfig {
  registrationEnabled: boolean;
  discordEnabled: boolean;
  setupRequired: boolean;
}

export interface SessionInfo {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: ISODate;
  lastUsedAt: ISODate;
  current: boolean;
}

// ---- tickets ----------------------------------------------------------------------------------
export interface UserRef {
  id: string;
  displayName: string;
  avatarUrl: string | null;
}
export interface CustomerRef {
  id: string;
  username: string;
  discordId: string;
  avatarUrl: string | null;
}
export interface NamedRef {
  id: string;
  name: string;
}

export interface Ticket {
  id: string;
  number: number;
  workspaceId: string;
  customerId: string;
  categoryId: string | null;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeId: string | null;
  teamId: string | null;
  tags: string[];
  formData: Record<string, unknown>;
  guildId: string | null;
  discordChannelId: string | null;
  firstResponseAt: ISODate | null;
  closedAt: ISODate | null;
  lastMessageAt: ISODate;
  createdAt: ISODate;
  updatedAt: ISODate;
  customer: CustomerRef;
  assignee: UserRef | null;
  category: NamedRef | null;
  team: NamedRef | null;
}

export interface TicketListItem extends Ticket {
  lastMessage: { content: string; authorType: AuthorType; isInternal: boolean } | null;
  unread: boolean;
}

export interface TicketFilters {
  status?: TicketStatus[];
  priority?: TicketPriority;
  /** user id | "me" | "unassigned" */
  assignee?: string;
  teamId?: string;
  categoryId?: string;
  customerId?: string;
  tag?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface TicketPatch {
  priority?: TicketPriority;
  status?: TicketStatus;
  subject?: string;
  tags?: string[];
  categoryId?: string | null;
}

export interface Attachment {
  id: string;
  messageId: string;
  filename: string;
  url: string;
  contentType: string | null;
  size: number | null;
}
export interface AttachmentInput {
  filename: string;
  url: string;
  contentType?: string | null;
  size?: number | null;
}

export interface Message {
  id: string;
  ticketId: string;
  authorType: AuthorType;
  authorUserId: string | null;
  authorCustomerId: string | null;
  authorApiKeyId: string | null;
  authorName: string | null;
  /** The name the customer saw (hidden alias or real name). Null on older messages. */
  publicName: string | null;
  content: string;
  source: MessageSource;
  isInternal: boolean;
  deliveryStatus: DeliveryStatus;
  deliveryAttempts: number;
  lastError: string | null;
  createdAt: ISODate;
  attachments: Attachment[];
  authorUser: UserRef | null;
  authorCustomer: { id: string; username: string; avatarUrl: string | null } | null;
}

export interface TicketEvent {
  id: string;
  ticketId: string;
  actorType: string;
  actorId: string | null;
  type: string;
  data: Record<string, unknown>;
  createdAt: ISODate;
}

export interface UploadResult {
  filename: string;
  url: string;
  contentType: string;
  size: number;
}

// ---- customers / staff ------------------------------------------------------------------------
export interface Customer {
  id: string;
  workspaceId: string;
  discordId: string;
  username: string;
  avatarUrl: string | null;
  notes: string;
  blocked: boolean;
  createdAt: ISODate;
}
export interface CustomerListItem extends Customer {
  _count: { tickets: number };
}
export interface CustomerDetail extends Customer {
  tickets: Array<Pick<Ticket, "id" | "number" | "subject" | "status" | "priority" | "createdAt">>;
}

export interface StaffMember {
  id: string;
  userId: string;
  roleId: string;
  teamId: string | null;
  createdAt: ISODate;
  user: {
    id: string;
    displayName: string;
    email: string | null;
    avatarUrl: string | null;
    discordId: string | null;
    discordUsername: string | null;
    alias: string | null;
    lastSeenAt: ISODate | null;
    isActive: boolean;
  };
  role: { id: string; name: string; systemKey: string | null; permissions: string[] };
  team: NamedRef | null;
  openTickets: number;
}

export interface Team {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  _count: { memberships: number; tickets: number };
}
export interface Role {
  id: string;
  workspaceId: string;
  name: string;
  systemKey: string | null;
  permissions: string[];
  createdAt: ISODate;
  _count: { memberships: number };
}
export interface RolesResponse {
  roles: Role[];
  allPermissions: Permission[];
}
export interface CategoryFormField {
  key: string;
  label: string;
  required: boolean;
}
export interface Category {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  formFields: CategoryFormField[];
}

// ---- analytics / audit / notifications --------------------------------------------------------
export interface OverviewActivity {
  id: string;
  ticketId: string;
  actorType: string;
  actorId: string | null;
  type: string;
  data: Record<string, unknown>;
  createdAt: ISODate;
  ticket: { id: string; number: number; subject: string };
}
export interface Overview {
  open: number;
  pending: number;
  waitingForUser: number;
  resolved: number;
  closed: number;
  unassigned: number;
  avgFirstResponseMs: number | null;
  recentActivity: OverviewActivity[];
  staffActivity: Array<{ userId: string | null; name: string; messages: number }>;
}
export interface DaySeries {
  day: string;
  value: number;
}
export interface Trends {
  days: number;
  created: DaySeries[];
  closed: DaySeries[];
  responseMs: DaySeries[];
  resolutionMs: DaySeries[];
  workload: Array<{ name: string; open: number }>;
  categories: Array<{ name: string; count: number }>;
}
export interface AuditEntry {
  id: string;
  workspaceId: string;
  actorType: string;
  actorId: string | null;
  action: string;
  target: string | null;
  data: Record<string, unknown>;
  createdAt: ISODate;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  data: { ticketId?: string } & Record<string, unknown>;
  readAt: ISODate | null;
  createdAt: ISODate;
}

// ---- integrations / settings ------------------------------------------------------------------
export interface ApiKeyInfo {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  lastUsedAt: ISODate | null;
  createdAt: ISODate;
}
export interface CreatedApiKey extends Omit<ApiKeyInfo, "lastUsedAt"> {
  key: string;
}
export interface WebhookInfo {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  createdAt: ISODate;
}
export interface CreatedWebhook extends WebhookInfo {
  secret: string;
}
export interface WebhookDelivery {
  id: string;
  event: string;
  status: string;
  attempts: number;
  responseCode: number | null;
  lastError: string | null;
  createdAt: ISODate;
}
export interface IntegrationStatus {
  type: string;
  status: string;
  lastError: string | null;
  updatedAt: ISODate;
}
export interface GuildLink {
  id: string;
  guildId: string;
  guildName: string | null;
  ticketCategoryId: string | null;
  /** Discord role id -> OpenModmail role id */
  roleMappings: Record<string, string>;
}
export interface IntegrationsResponse {
  integrations: IntegrationStatus[];
  guilds: GuildLink[];
  apiKeys: number;
  webhooks: number;
  discordConfigured: boolean;
}
export interface WorkspaceSettings {
  id: string;
  name: string;
  slug: string;
  settings: {
    autoCloseDays?: number;
    retentionDays?: number;
    welcomeMessage?: string;
    closeMessage?: string;
    botStatus?: {
      state: "online" | "idle" | "dnd" | "invisible";
      activity: "custom" | "playing" | "watching" | "listening" | "competing";
      text: string;
    };
  };
  branding: {
    name?: string;
    accentColor?: string;
    logoUrl?: string | null;
    bannerUrl?: string | null;
  };
}

// ---- realtime ---------------------------------------------------------------------------------
export interface RealtimeEvent {
  type: string;
  ticketId?: string;
  data: Record<string, unknown>;
}
export interface PresenceEntry {
  userId: string;
  name: string;
}
