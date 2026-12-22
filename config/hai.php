<?php

return [
    'registration' => [
        'program_id' => env('HAI_REGISTRATION_PROGRAM_ID'),
        'start_date' => env('HAI_REGISTRATION_START_DATE'),
        'end_date' => env('HAI_REGISTRATION_END_DATE'),
    ],
    'tracker_retention_days' => env('HAI_TRACKER_RETENTION_DAYS', 180),
    'referral_retention_days' => env('HAI_REFERRAL_RETENTION_DAYS', 180),
    'checkins_enabled' => env('HAI_LOCAL_DAY_CHECKINS_ENABLED', false),
    'point_adjustments_enabled' => env('HAI_OPERATIONAL_POINT_ADJUSTMENTS_ENABLED', false),
    'operational_mission_points_enabled' => env('HAI_OPERATIONAL_MISSION_POINTS_ENABLED', false),
    'mission_ranking_eligible' => env('HAI_MISSION_RANKING_ELIGIBLE'),
    'leaderboard' => [
        'tie_rule' => env('HAI_LEADERBOARD_TIE_RULE'),
        'limit' => env('HAI_LEADERBOARD_LIMIT'),
    ],
    'policies' => [
        'program_terms' => [
            'version' => env('HAI_PROGRAM_TERMS_VERSION'),
            'url' => env('HAI_PROGRAM_TERMS_URL'),
        ],
        'progress_data' => [
            'version' => env('HAI_PROGRESS_POLICY_VERSION'),
            'url' => env('HAI_PROGRESS_POLICY_URL'),
        ],
    ],
    'uploads' => [
        'progress' => [
            'max_kb' => env('HAI_PROGRESS_PHOTO_MAX_KB'),
            'mime_types' => env('HAI_PROGRESS_PHOTO_MIME_TYPES', ''),
        ],
        'submission' => [
            'max_kb' => 5120,
            'mime_types' => 'image/jpeg,image/png,image/webp',
        ],
    ],
];
