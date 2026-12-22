import { Client } from 'discord.js';
import { MembershipRepository } from './membershipRepository.js';
import { MembershipNotifier } from './membershipNotifier.js';
import { logger } from '../utils/logger.js';

let schedulerTimer: NodeJS.Timeout | null = null;
const CHECK_INTERVAL_MS = 60 * 1000;

export function startMembershipScheduler(client: Client): void {
    if (schedulerTimer) {
        clearInterval(schedulerTimer);
    }

    logger.info('[Scheduler] Membership duration and notification monitor started.');

    checkMemberships(client).catch(err => {
        logger.error('[Scheduler] Error during membership check:', err);
    });

    schedulerTimer = setInterval(() => {
        checkMemberships(client).catch(err => {
            logger.error('[Scheduler] Periodic check error:', err);
        });
    }, CHECK_INTERVAL_MS);
}

export function stopMembershipScheduler(): void {
    if (schedulerTimer) {
        clearInterval(schedulerTimer);
        schedulerTimer = null;
        logger.info('[Scheduler] Membership duration monitor stopped.');
    }
}

export async function checkMemberships(client: Client): Promise<void> {
    const all = MembershipRepository.getAllMemberships();
    const now = Date.now();

    for (const membership of all) {
        if (membership.isLifetime || membership.membershipType === 'FREE' || !membership.expiresAt) {
            continue;
        }

        const expTime = new Date(membership.expiresAt).getTime();
        const diffMs = expTime - now;

        if (diffMs <= 0) {
            const prevTier = membership.membershipType;

            if (!membership.notificationState.notifiedExpired) {
                await MembershipNotifier.sendExpiredNotification(client, membership.userId, prevTier);
                membership.notificationState.notifiedExpired = true;
            }

            membership.membershipType = 'FREE';
            membership.isLifetime = true;
            membership.expiresAt = null;
            membership.updatedAt = new Date().toISOString();

            MembershipRepository.saveMembership(membership);

            MembershipRepository.addLog({
                id: Math.random().toString(36).substring(2, 9),
                timestamp: new Date().toISOString(),
                action: 'MEMBERSHIP_EXPIRED',
                userId: membership.userId,
                previousTier: prevTier,
                newTier: 'FREE',
                details: 'Automatically downgraded to FREE due to expiration.',
            });

            logger.warn(`[Scheduler] <@${membership.userId}>'s ${prevTier} membership expired, downgraded to FREE.`);
            continue;
        }

        const daysRemaining = diffMs / (1000 * 60 * 60 * 24);

        if (daysRemaining <= 1.0) {
            if (!membership.notificationState.notified1Day) {
                await MembershipNotifier.send1DayReminder(client, membership);
                membership.notificationState.notified1Day = true;
                membership.notificationState.notified3Days = true;
                membership.updatedAt = new Date().toISOString();
                MembershipRepository.saveMembership(membership);
            }
            continue;
        }

        if (daysRemaining <= 3.0) {
            if (!membership.notificationState.notified3Days) {
                await MembershipNotifier.send3DaysReminder(client, membership);
                membership.notificationState.notified3Days = true;
                membership.updatedAt = new Date().toISOString();
                MembershipRepository.saveMembership(membership);
            }
        }
    }
}
