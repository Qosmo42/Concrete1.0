export type MembershipTier = 'FREE' | 'BASIC' | 'PRO' | 'PREMIUM' | 'ADMIN';

export interface NotificationState {
    notified3Days: boolean;
    notified1Day: boolean;
    notifiedExpired: boolean;
}

export interface UserMembership {
    userId: string;
    membershipType: MembershipTier;
    startDate: string;
    expiresAt: string | null;
    isLifetime: boolean;
    givenBy: string;
    createdAt: string;
    updatedAt: string;
    notificationState: NotificationState;
}

export interface TierPermissions {
    ast: boolean;
    polymorphicSeed: boolean;
    watermark: boolean;
    nameObfuscation: boolean;
    controlFlow: boolean;
    stringEncryption: boolean;
    stackVm: boolean;
    registerVm: boolean;
    maxNesting: number;
    antiTamper: boolean;
    antiDebug: boolean;
    opaquePredicates: boolean;
    vmLevels: ('debug' | 'normal' | 'max')[];
}

export interface MembershipLogEntry {
    id: string;
    timestamp: string;
    action:
        | 'MEMBERSHIP_GRANTED'
        | 'MEMBERSHIP_CHANGED'
        | 'MEMBERSHIP_EXTENDED'
        | 'MEMBERSHIP_CANCELLED'
        | 'MEMBERSHIP_EXPIRED'
        | 'DOWNGRADED_TO_FREE'
        | 'NOTIFICATION_3_DAYS_SENT'
        | 'NOTIFICATION_1_DAY_SENT'
        | 'NOTIFICATION_EXPIRED_SENT'
        | 'NOTIFICATION_DM_FAILED';
    userId: string;
    adminId?: string;
    previousTier?: MembershipTier;
    newTier?: MembershipTier;
    durationDays?: number | 'LIFETIME' | 'CUSTOM';
    expiresAt?: string | null;
    details?: string;
}
