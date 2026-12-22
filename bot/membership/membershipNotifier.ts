import { Client, EmbedBuilder } from 'discord.js';
import { UserMembership, MembershipTier } from './types.js';
import { MembershipRepository } from './membershipRepository.js';
import { logger } from '../utils/logger.js';
import { VERSION } from '../config.js';
import { ICONS } from '../utils/icons.js';

export function formatDateUTC(isoString: string): string {
    const d = new Date(isoString);
    return d.toLocaleDateString('en-US', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    });
}

export class MembershipNotifier {
    public static async send3DaysReminder(client: Client, membership: UserMembership): Promise<boolean> {
        const tier = membership.membershipType;
        const expStr = membership.expiresAt ? formatDateUTC(membership.expiresAt) : 'Not specified';

        const embed = new EmbedBuilder()
            .setColor(0xFEE75C)
            .setAuthor({ name: 'AegisVM Membership Reminder', iconURL: ICONS.warning })
            .setDescription(
                `Your **[${tier}]** membership will expire in **3 days**.\n\n` +
                `**Expiration Date:**\n\`${expStr}\`\n\n` +
                `Please contact an administrator to renew your plan.`
            )
            .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
            .setTimestamp();

        return this.sendDm(client, membership.userId, embed, 'NOTIFICATION_3_DAYS_SENT', tier);
    }

    public static async send1DayReminder(client: Client, membership: UserMembership): Promise<boolean> {
        const tier = membership.membershipType;
        const expStr = membership.expiresAt ? formatDateUTC(membership.expiresAt) : 'Not specified';

        const embed = new EmbedBuilder()
            .setColor(0xED4245)
            .setAuthor({ name: 'AegisVM Membership Expiration Warning', iconURL: ICONS.warning })
            .setDescription(
                `Your **[${tier}]** membership will expire in **1 day**.\n\n` +
                `**Expiration Date:**\n\`${expStr}\`\n\n` +
                `Please contact an administrator to renew your plan.`
            )
            .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
            .setTimestamp();

        return this.sendDm(client, membership.userId, embed, 'NOTIFICATION_1_DAY_SENT', tier);
    }

    public static async sendExpiredNotification(
        client: Client,
        userId: string,
        previousTier: MembershipTier
    ): Promise<boolean> {
        const embed = new EmbedBuilder()
            .setColor(0xED4245)
            .setAuthor({ name: 'AegisVM Membership Expired', iconURL: ICONS.error })
            .setDescription(
                `Your **${previousTier}** membership has expired.\n\n` +
                `Your account has been switched to standard **FREE** tier.\n\n` +
                `To access advanced protection features again, please contact an AegisVM administrator.`
            )
            .setFooter({ text: `AegisVM v${VERSION}`, iconURL: ICONS.shield })
            .setTimestamp();

        return this.sendDm(client, userId, embed, 'NOTIFICATION_EXPIRED_SENT', previousTier);
    }

    private static async sendDm(
        client: Client,
        userId: string,
        embed: EmbedBuilder,
        action: any,
        tier: MembershipTier
    ): Promise<boolean> {
        try {
            const user = await client.users.fetch(userId);
            if (!user) throw new Error('User not found');
            await user.send({ embeds: [embed] });

            MembershipRepository.addLog({
                id: Math.random().toString(36).substring(2, 9),
                timestamp: new Date().toISOString(),
                action,
                userId,
                newTier: tier,
                details: 'DM successfully sent.',
            });

            logger.info(`[DM] Notification sent to <@${userId}> (${action}).`);
            return true;
        } catch (e: any) {
            MembershipRepository.addLog({
                id: Math.random().toString(36).substring(2, 9),
                timestamp: new Date().toISOString(),
                action: 'NOTIFICATION_DM_FAILED',
                userId,
                newTier: tier,
                details: `Failed to send DM: ${e?.message ?? 'Unknown error'}`,
            });

            logger.warn(`[DM Error] Could not send DM to <@${userId}>: ${e?.message}`);
            return false;
        }
    }
}
