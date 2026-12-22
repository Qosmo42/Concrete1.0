<?php

return [
    'pic_approved' => env('HAI_PHASE2_PIC_APPROVED', false),
    'rewards_enabled' => env('HAI_PHASE2_REWARDS_ENABLED', false),
    'redemptions_enabled' => env('HAI_PHASE2_REDEMPTIONS_ENABLED', false),
    'vouchers_enabled' => env('HAI_PHASE2_VOUCHERS_ENABLED', false),
    'referrals_enabled' => env('HAI_PHASE2_REFERRALS_ENABLED', false),
    'notifications_enabled' => env('HAI_PHASE2_NOTIFICATIONS_ENABLED', true),
    'approval_required' => env('HAI_PHASE2_APPROVAL_REQUIRED', true),
    'claim_ttl_hours' => env('HAI_PHASE2_CLAIM_TTL_HOURS', 24),
    'refund_expired' => env('HAI_PHASE2_REFUND_EXPIRED', false),
    'refund_pending_expired' => env('HAI_PHASE2_REFUND_PENDING_EXPIRED', true),
    'allow_issued_reversal' => env('HAI_PHASE2_ALLOW_ISSUED_REVERSAL', false),
    'referral_hash_key' => env('HAI_PHASE2_REFERRAL_HASH_KEY'),
    'referral_bonus_cap' => env('HAI_PHASE2_REFERRAL_BONUS_CAP', 1000),
    'referral_invite_cap' => env('HAI_PHASE2_REFERRAL_INVITE_CAP', 1),
    'reminders_enabled' => env('HAI_PHASE2_REMINDERS_ENABLED', false),
    'checkin_reminder_hour' => env('HAI_PHASE2_CHECKIN_REMINDER_HOUR', 18),
    'mission_reminder_hours' => env('HAI_PHASE2_MISSION_REMINDER_HOURS', 24),
];
