import { prisma } from './prisma';

export async function logAudit(params: {
  userId?: number;
  action: string;
  entityType: string;
  entityId?: number;
  details?: unknown;
  ipAddress?: string;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        details: params.details ? JSON.stringify(params.details) : null,
        ipAddress: params.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error('Audit log error:', err);
  }
}
