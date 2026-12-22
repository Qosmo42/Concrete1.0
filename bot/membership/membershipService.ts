import { UserMembership, MembershipTier } from './types.js';
import { MembershipRepository } from './membershipRepository.js';
import { CEO_IDS } from '../config.js';
import { logger } from '../utils/logger.js';

export class MembershipService {
    public static isCeo(userId: string): boolean {
        return CEO_IDS.has(userId);
    }

    public static hasAdminAccess(userId: string): boolean {
        if (this.isCeo(userId)) return true;
        const membership = this.getMembership(userId);
        return membership.membershipType === 'ADMIN';
    }

    public static getMembership(userId: string): UserMembership {
        const now = new Date();

        if (this.isCeo(userId)) {
            const existing = MembershipRepository.getMembership(userId);
            if (!existing || existing.membershipType !== 'ADMIN') {
                const ceoMembership: UserMembership = {
                    userId,
                    membershipType: 'ADMIN',
                    startDate: existing?.startDate ?? now.toISOString(),
                    expiresAt: null,
                    isLifetime: true,
                    givenBy: 'CEO_ROOT',
                    createdAt: existing?.createdAt ?? now.toISOString(),
                    updatedAt: now.toISOString(),
                    notificationState: {
                        notified3Days: false,
                        notified1Day: false,
                        notifiedExpired: false,
                    },
                };
                MembershipRepository.saveMembership(ceoMembership);
                return ceoMembership;
            }
            return existing;
        }

        const membership = MembershipRepository.getMembership(userId);

        if (!membership) {
            return {
                userId,
                membershipType: 'FREE',
                startDate: now.toISOString(),
                expiresAt: null,
                isLifetime: true,
                givenBy: 'SYSTEM',
                createdAt: now.toISOString(),
                updatedAt: now.toISOString(),
                notificationState: {
                    notified3Days: false,
                    notified1Day: false,
                    notifiedExpired: false,
                },
            };
        }

        if (!membership.isLifetime && membership.membershipType !== 'FREE' && membership.membershipType !== 'ADMIN' && membership.expiresAt) {
            const expTime = new Date(membership.expiresAt).getTime();
            if (expTime <= now.getTime()) {
                const prevTier = membership.membershipType;
                membership.membershipType = 'FREE';
                membership.updatedAt = now.toISOString();
                membership.isLifetime = true;
                membership.expiresAt = null;
                membership.notificationState.notifiedExpired = true;
                MembershipRepository.saveMembership(membership);

                MembershipRepository.addLog({
                    id: Math.random().toString(36).substring(2, 9),
                    timestamp: now.toISOString(),
                    action: 'MEMBERSHIP_EXPIRED',
                    userId,
                    previousTier: prevTier,
                    newTier: 'FREE',
                    details: 'Automatically downgraded to FREE due to expiration.',
                });
            }
        }

        return membership;
    }

    public static grantMembership(
        adminId: string,
        userId: string,
        tier: MembershipTier,
        days: number | 'LIFETIME'
    ): UserMembership {
        if (this.isCeo(userId)) {
            throw new Error('Founder (CEO) account permissions cannot be modified.');
        }

        if (tier === 'FREE') {
            throw new Error('FREE tier is assigned by default. Use cancel membership to downgrade a user to FREE.');
        }

        if (tier === 'ADMIN' && !this.isCeo(adminId)) {
            throw new Error('ADMIN permissions can only be granted by the Founder (CEO).');
        }

        const now = new Date();
        const prev = MembershipRepository.getMembership(userId);
        const isLifetime = days === 'LIFETIME' || days <= 0 || tier === 'ADMIN';
        const expiresAt = isLifetime
            ? null
            : new Date(now.getTime() + (days as number) * 24 * 60 * 60 * 1000).toISOString();

        const membership: UserMembership = {
            userId,
            membershipType: tier,
            startDate: now.toISOString(),
            expiresAt,
            isLifetime,
            givenBy: adminId,
            createdAt: prev?.createdAt ?? now.toISOString(),
            updatedAt: now.toISOString(),
            notificationState: {
                notified3Days: false,
                notified1Day: false,
                notifiedExpired: false,
            },
        };

        MembershipRepository.saveMembership(membership);

        MembershipRepository.addLog({
            id: Math.random().toString(36).substring(2, 9),
            timestamp: now.toISOString(),
            action: 'MEMBERSHIP_GRANTED',
            userId,
            adminId,
            previousTier: prev?.membershipType ?? 'FREE',
            newTier: tier,
            durationDays: isLifetime ? 'LIFETIME' : (days as number),
            expiresAt,
            details: `Granted ${tier} (${isLifetime ? 'Permanent' : `${days} days`}) by <@${adminId}>.`,
        });

        logger.success(`[Membership Granted] <@${userId}> -> ${tier} (${isLifetime ? 'Permanent' : `${days} days`}) - Admin: <@${adminId}>`);
        return membership;
    }

    public static changeMembership(
        adminId: string,
        userId: string,
        newTier: MembershipTier,
        days?: number | 'LIFETIME'
    ): UserMembership {
        if (this.isCeo(userId)) {
            throw new Error('Founder (CEO) account permissions cannot be modified.');
        }

        const current = this.getMembership(userId);
        const prevTier = current.membershipType;

        if (prevTier === 'ADMIN' && !this.isCeo(adminId)) {
            throw new Error('ADMIN role can only be modified by the Founder (CEO).');
        }

        if (newTier === 'ADMIN' && !this.isCeo(adminId)) {
            throw new Error('ADMIN permissions can only be granted by the Founder (CEO).');
        }

        const now = new Date();
        let isLifetime = current.isLifetime || newTier === 'ADMIN';
        let expiresAt = current.expiresAt;

        if (newTier === 'ADMIN') {
            isLifetime = true;
            expiresAt = null;
        } else if (days !== undefined) {
            isLifetime = days === 'LIFETIME' || days <= 0;
            expiresAt = isLifetime
                ? null
                : new Date(now.getTime() + (days as number) * 24 * 60 * 60 * 1000).toISOString();
        } else if (!isLifetime && (!expiresAt || new Date(expiresAt).getTime() <= now.getTime())) {
            isLifetime = false;
            expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
        }

        const updated: UserMembership = {
            ...current,
            membershipType: newTier,
            expiresAt,
            isLifetime,
            givenBy: adminId,
            updatedAt: now.toISOString(),
            notificationState: {
                notified3Days: false,
                notified1Day: false,
                notifiedExpired: false,
            },
        };

        MembershipRepository.saveMembership(updated);

        MembershipRepository.addLog({
            id: Math.random().toString(36).substring(2, 9),
            timestamp: now.toISOString(),
            action: 'MEMBERSHIP_CHANGED',
            userId,
            adminId,
            previousTier: prevTier,
            newTier,
            durationDays: isLifetime ? 'LIFETIME' : undefined,
            expiresAt,
            details: `Plan changed from ${prevTier} to ${newTier}.`,
        });

        logger.success(`[Membership Changed] <@${userId}>: ${prevTier} -> ${newTier}`);
        return updated;
    }

    public static extendMembership(
        adminId: string,
        userId: string,
        days: number
    ): UserMembership {
        if (this.isCeo(userId) || this.getMembership(userId).membershipType === 'ADMIN') {
            throw new Error('Permanent administrator memberships cannot be extended.');
        }

        const now = new Date();
        const current = this.getMembership(userId);

        if (current.isLifetime && current.membershipType !== 'FREE') {
            return current;
        }

        let baseTime = now.getTime();
        if (current.expiresAt) {
            const exp = new Date(current.expiresAt).getTime();
            if (exp > baseTime) {
                baseTime = exp;
            }
        }

        const newExpiresAt = new Date(baseTime + days * 24 * 60 * 60 * 1000).toISOString();
        const diffMs = new Date(newExpiresAt).getTime() - now.getTime();
        const remainingDays = diffMs / (1000 * 60 * 60 * 24);

        const updated: UserMembership = {
            ...current,
            isLifetime: false,
            expiresAt: newExpiresAt,
            givenBy: adminId,
            updatedAt: now.toISOString(),
            notificationState: {
                notified3Days: remainingDays <= 3 ? current.notificationState.notified3Days : false,
                notified1Day: remainingDays <= 1 ? current.notificationState.notified1Day : false,
                notifiedExpired: false,
            },
        };

        MembershipRepository.saveMembership(updated);

        MembershipRepository.addLog({
            id: Math.random().toString(36).substring(2, 9),
            timestamp: now.toISOString(),
            action: 'MEMBERSHIP_EXTENDED',
            userId,
            adminId,
            newTier: current.membershipType,
            durationDays: days,
            expiresAt: newExpiresAt,
            details: `Membership extended by ${days} days. New expiration: ${newExpiresAt}`,
        });

        logger.success(`[Membership Extended] <@${userId}> +${days} days. New Expiration: ${newExpiresAt}`);
        return updated;
    }

    public static cancelMembership(adminId: string, userId: string): UserMembership {
        if (this.isCeo(userId)) {
            throw new Error('Founder (CEO) membership cannot be cancelled.');
        }

        const current = this.getMembership(userId);
        const prevTier = current.membershipType;

        if (prevTier === 'ADMIN' && !this.isCeo(adminId)) {
            throw new Error('ADMIN permissions can only be revoked by the Founder (CEO).');
        }

        const now = new Date();
        const updated: UserMembership = {
            ...current,
            membershipType: 'FREE',
            isLifetime: true,
            expiresAt: null,
            givenBy: adminId,
            updatedAt: now.toISOString(),
            notificationState: {
                notified3Days: false,
                notified1Day: false,
                notifiedExpired: false,
            },
        };

        MembershipRepository.saveMembership(updated);

        MembershipRepository.addLog({
            id: Math.random().toString(36).substring(2, 9),
            timestamp: now.toISOString(),
            action: 'MEMBERSHIP_CANCELLED',
            userId,
            adminId,
            previousTier: prevTier,
            newTier: 'FREE',
            details: `Membership cancelled by <@${adminId}> (downgraded to FREE).`,
        });

        logger.warn(`[Membership Cancelled] <@${userId}> (${prevTier} -> FREE). Admin: <@${adminId}>`);
        return updated;
    }

    public static listMemberships(page: number = 1, perPage: number = 10): {
        items: UserMembership[];
        total: number;
        totalPages: number;
        currentPage: number;
    } {
        const all = MembershipRepository.getAllMemberships().filter(m => m.membershipType !== 'FREE');
        all.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

        const total = all.length;
        const totalPages = Math.max(1, Math.ceil(total / perPage));
        const currentPage = Math.min(Math.max(1, page), totalPages);
        const start = (currentPage - 1) * perPage;
        const items = all.slice(start, start + perPage);

        return { items, total, totalPages, currentPage };
    }
}
