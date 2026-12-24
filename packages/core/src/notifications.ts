/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { prisma, type Prisma } from "@openmodmail/database";
import { emitEvent } from "./events";

export interface NotificationInput {
  type: string;
  title: string;
  body?: string;
  data?: Prisma.InputJsonObject;
  dedupeKey: string;
}

/**
 * Create notifications for users. The (userId, dedupeKey) unique constraint guarantees a user is
 * never notified twice for the same thing, even if the triggering event is processed twice.
 * Users may disable a notification type in preferences.notifications.<type> = false.
 */
export async function notifyUsers(workspaceId: string, userIds: string[], n: NotificationInput) {
  if (userIds.length === 0) return;
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(userIds)] }, isActive: true },
    select: { id: true, discordId: true, preferences: true },
  });
  const wanted = users.filter((u) => {
    const prefs = (u.preferences as { notifications?: Record<string, boolean> }) ?? {};
    return prefs.notifications?.[n.type] !== false;
  });
  const created: string[] = [];
  for (const u of wanted) {
    const res = await prisma.notification.createMany({
      data: [
        {
          userId: u.id,
          type: n.type,
          title: n.title,
          body: n.body ?? "",
          data: n.data ?? {},
          dedupeKey: n.dedupeKey,
        },
      ],
      skipDuplicates: true,
    });
    if (res.count > 0) created.push(u.id);
  }
  if (created.length === 0) return;
  const discordIds = wanted
    .filter((u) => created.includes(u.id) && u.discordId)
    .filter((u) => ((u.preferences as { discordDm?: boolean }) ?? {}).discordDm === true)
    .map((u) => u.discordId as string);
  await emitEvent({
    type: "notification.created",
    workspaceId,
    data: { userIds: created, title: n.title, body: n.body ?? "", discordIds },
  });
}

export async function usersWithPermission(workspaceId: string, permission: string) {
  const members = await prisma.membership.findMany({
    where: { workspaceId, role: { permissions: { has: permission } } },
    select: { userId: true },
  });
  return members.map((m) => m.userId);
}

export const listNotifications = (userId: string, limit = 30) =>
  prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: limit });

export const markNotificationsRead = (userId: string) =>
  prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
