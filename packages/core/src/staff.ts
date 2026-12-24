/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { prisma } from "@openmodmail/database";
import { isPermission } from "@openmodmail/permissions";
import { type Actor, authorize } from "./actor";
import { audit } from "./audit";
import { AppError, notFound } from "./errors";

export async function listStaff(actor: Actor) {
  authorize(actor, "staff.read");
  const members = await prisma.membership.findMany({
    where: { workspaceId: actor.workspaceId },
    include: {
      user: {
        select: {
          id: true,
          displayName: true,
          email: true,
          avatarUrl: true,
          discordId: true,
          discordUsername: true,
          alias: true,
          lastSeenAt: true,
          isActive: true,
        },
      },
      role: { select: { id: true, name: true, systemKey: true, permissions: true } },
      team: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  const open = await prisma.ticket.groupBy({
    by: ["assigneeId"],
    where: { workspaceId: actor.workspaceId, status: { not: "CLOSED" }, assigneeId: { not: null } },
    _count: true,
  });
  const counts = new Map(open.map((o) => [o.assigneeId, o._count]));
  return members.map((m) => ({ ...m, openTickets: counts.get(m.userId) ?? 0 }));
}

function assertOutranks(actor: Actor, target: readonly string[]): void {
  if (actor.kind === "system") return;
  if (target.some((p) => !actor.permissions.includes(p)))
    throw new AppError("forbidden", "You cannot manage a role more powerful than your own");
}

async function ownerCount(workspaceId: string) {
  return prisma.membership.count({ where: { workspaceId, role: { systemKey: "OWNER" } } });
}

export async function setMemberRole(actor: Actor, userId: string, roleId: string) {
  authorize(actor, "staff.manage");
  const [m, role] = await Promise.all([
    prisma.membership.findFirst({
      where: { userId, workspaceId: actor.workspaceId },
      include: { role: true },
    }),
    prisma.role.findFirst({ where: { id: roleId, workspaceId: actor.workspaceId } }),
  ]);
  if (!m) throw notFound("Staff member");
  if (!role) throw notFound("Role");
  // You may only change members whose role is no more powerful than yours, and only grant roles
  // no more powerful than yours. Admins hold roles.manage but not tickets.delete, so owners stay out of reach.
  assertOutranks(actor, m.role.permissions);
  assertOutranks(actor, role.permissions);
  if (
    m.role.systemKey === "OWNER" &&
    role.systemKey !== "OWNER" &&
    (await ownerCount(actor.workspaceId)) <= 1
  )
    throw new AppError("conflict", "Workspace must keep at least one owner");
  await prisma.membership.update({ where: { id: m.id }, data: { roleId } });
  await audit(actor, "staff.role_changed", userId, { roleId });
}

export async function setMemberTeam(actor: Actor, userId: string, teamId: string | null) {
  authorize(actor, "staff.manage");
  if (
    teamId &&
    !(await prisma.team.findFirst({ where: { id: teamId, workspaceId: actor.workspaceId } }))
  )
    throw notFound("Team");
  const res = await prisma.membership.updateMany({
    where: { userId, workspaceId: actor.workspaceId },
    data: { teamId },
  });
  if (res.count === 0) throw notFound("Staff member");
}

export async function removeMember(actor: Actor, userId: string) {
  authorize(actor, "staff.manage");
  const m = await prisma.membership.findFirst({
    where: { userId, workspaceId: actor.workspaceId },
    include: { role: true },
  });
  if (!m) throw notFound("Staff member");
  assertOutranks(actor, m.role.permissions);
  if (m.role.systemKey === "OWNER" && (await ownerCount(actor.workspaceId)) <= 1)
    throw new AppError("conflict", "Cannot remove the last owner");
  await prisma.membership.delete({ where: { id: m.id } });
  await prisma.ticket.updateMany({
    where: { workspaceId: actor.workspaceId, assigneeId: userId },
    data: { assigneeId: null },
  });
  await audit(actor, "staff.removed", userId);
}

export async function listRoles(actor: Actor) {
  authorize(actor, "staff.read");
  return prisma.role.findMany({
    where: { workspaceId: actor.workspaceId },
    include: { _count: { select: { memberships: true } } },
    orderBy: { createdAt: "asc" },
  });
}

function cleanPermissions(actor: Actor, perms: string[]): string[] {
  const valid = [...new Set(perms)];
  if (valid.some((p) => !isPermission(p))) throw new AppError("bad_request", "Unknown permission");
  // Cannot grant what you do not have.
  if (actor.kind !== "system" && valid.some((p) => !actor.permissions.includes(p)))
    throw new AppError("forbidden", "You cannot grant permissions you do not hold");
  return valid;
}

export async function createRole(actor: Actor, input: { name: string; permissions: string[] }) {
  authorize(actor, "roles.manage");
  const role = await prisma.role.create({
    data: {
      workspaceId: actor.workspaceId,
      name: input.name.trim().slice(0, 40),
      permissions: cleanPermissions(actor, input.permissions),
    },
  });
  await audit(actor, "role.created", role.id, { name: role.name });
  return role;
}

export async function updateRole(
  actor: Actor,
  id: string,
  input: { name?: string; permissions?: string[] },
) {
  authorize(actor, "roles.manage");
  const role = await prisma.role.findFirst({ where: { id, workspaceId: actor.workspaceId } });
  if (!role) throw notFound("Role");
  if (role.systemKey) throw new AppError("conflict", "Built-in roles cannot be edited");
  const updated = await prisma.role.update({
    where: { id },
    data: {
      ...(input.name ? { name: input.name.trim().slice(0, 40) } : {}),
      ...(input.permissions ? { permissions: cleanPermissions(actor, input.permissions) } : {}),
    },
  });
  await audit(actor, "role.updated", id);
  return updated;
}

export async function deleteRole(actor: Actor, id: string) {
  authorize(actor, "roles.manage");
  const role = await prisma.role.findFirst({
    where: { id, workspaceId: actor.workspaceId },
    include: { _count: { select: { memberships: true } } },
  });
  if (!role) throw notFound("Role");
  if (role.systemKey) throw new AppError("conflict", "Built-in roles cannot be deleted");
  if (role._count.memberships > 0)
    throw new AppError("conflict", "Role is still assigned to staff");
  await prisma.role.delete({ where: { id } });
  await audit(actor, "role.deleted", id);
}

export const listTeams = async (actor: Actor) => {
  authorize(actor, "staff.read");
  return prisma.team.findMany({
    where: { workspaceId: actor.workspaceId },
    include: { _count: { select: { memberships: true, tickets: true } } },
  });
};
export async function createTeam(actor: Actor, input: { name: string; description?: string }) {
  authorize(actor, "staff.manage");
  return prisma.team.create({
    data: {
      workspaceId: actor.workspaceId,
      name: input.name.trim().slice(0, 40),
      description: input.description,
    },
  });
}
export async function deleteTeam(actor: Actor, id: string) {
  authorize(actor, "staff.manage");
  const res = await prisma.team.deleteMany({ where: { id, workspaceId: actor.workspaceId } });
  if (res.count === 0) throw notFound("Team");
}
