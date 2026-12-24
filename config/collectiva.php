<?php

return [
    'retention' => [
        'execution_enabled' => (bool) env('RETENTION_EXECUTION_ENABLED', false),
    ],
    'logo_max_kb' => (int) env('PARTNER_LOGO_MAX_KB', 2048),
    'logo_max_dimension' => (int) env('PARTNER_LOGO_MAX_DIMENSION', 3000),

    // Key approved gallery entries by event slug. See docs/GRAPHIC_ASSETS.md.
    'galleries' => [],

    'contact_persons' => [],

    'public_admin_contacts' => [
        ['name' => 'Ade Galih Budiyanti', 'phone' => '+62 882-2377-8024', 'whatsapp' => '6288223778024'],
        ['name' => 'Kartika Pricilla', 'phone' => '0815-2254-9734', 'whatsapp' => '6281522549734'],
    ],

    // Production synchronization is disabled until NETISH target identity and
    // an operator-owned, target-specific permit are configured separately.
    'production_sync' => [
        'enabled' => (bool) env('PRODUCTION_SYNC_ENABLED', false),
        'host' => env('PRODUCTION_SYNC_HOST'),
        'port' => env('PRODUCTION_SYNC_PORT'),
        'database' => env('PRODUCTION_SYNC_DATABASE'),
        'role' => env('PRODUCTION_SYNC_ROLE'),
        'server_address' => env('PRODUCTION_SYNC_SERVER_ADDRESS'),
        'release_revision' => env('PRODUCTION_SYNC_RELEASE_REVISION'),
        'restore_database' => env('PRODUCTION_SYNC_RESTORE_DATABASE'),
        'runtime_uid' => env('PRODUCTION_SYNC_RUNTIME_UID'),
        'permit_sha256' => env('PRODUCTION_SYNC_PERMIT_SHA256'),
    ],

    // Editions whose owner-approved capacity policy is explicitly unlimited
    // (Phase 9.2.1). The administrator form cannot silently store a finite
    // quota for these editions. Changing this list is a reviewed,
    // operator-approved configuration change, not an in-app edit. See
    // docs/REGISTRATION_DATA_DICTIONARY.md and docs/BUSINESS_RULES.md.
    'unlimited_capacity_editions' => [2027],
];
