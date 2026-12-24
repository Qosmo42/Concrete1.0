module.exports = {
    // Bot & Server Identity
    clientId: "YOUR_BOT_CLIENT_ID",
    guildId: "YOUR_DISCORD_GUILD_ID",

    // Feature 1: Member Verification
    verifyChannelId: "YOUR_VERIFY_CHANNEL_ID",
    verifyMessageId: "YOUR_VERIFY_MESSAGE_ID", // Legacy reaction fallback (optional)
    verifyEmoji: "✅",
    memberRoleId: "YOUR_VERIFIED_MEMBER_ROLE_ID",

    // Language Roles (unlocks ID / EN chat categories)
    idRoleId: "YOUR_INDONESIAN_ROLE_ID",
    enRoleId: "YOUR_ENGLISH_ROLE_ID",

    // Feature 2 & 3: Welcome & Leave
    welcomeChannelId: "YOUR_WELCOME_CHANNEL_ID",
    leaveChannelId: "YOUR_LEAVE_CHANNEL_ID",

    // Feature 4: Member Counter Voice Channel
    counterChannelId: "YOUR_COUNTER_VOICE_CHANNEL_ID",
    counterPrefix: "👥 Total Member: ",

    // Feature 5: Ticket System
    ticketCategoryId: "YOUR_TICKET_CATEGORY_ID", // Leave empty ('') if no category
    ticketLogChannelId: "YOUR_TICKET_LOG_CHANNEL_ID",
    ticketMediaLogChannelId: "YOUR_TICKET_MEDIA_LOG_CHANNEL_ID",
    ticketAuditLogChannelId: "YOUR_TICKET_AUDIT_LOG_CHANNEL_ID", // Auditor-only force-delete alerts
    ticketBackupChatChannelId: "YOUR_TICKET_BACKUP_CHAT_CHANNEL_ID", // Auto-backup every N messages (backupBatchSize)
    ticketBackupMediaChannelId: "YOUR_TICKET_BACKUP_MEDIA_CHANNEL_ID", // Real-time media mirror
    staffRoleId: "YOUR_STAFF_ROLE_ID",

    // Technical & System Defaults
    timezone: "Asia/Makassar", // IANA timezone for log timestamps
    backupBatchSize: 10, // Messages per ticket auto-backup batch
    maxTranscriptMessages: 1000, // Max messages fetched when closing a ticket
    maxFileBytes: 8 * 1024 * 1024, // Max attachment size to archive/forward (8 MB)
};
