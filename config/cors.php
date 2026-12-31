<?php

return [
    'paths' => ['api/*', 'sanctum/csrf-cookie'],

    'allowed_methods' => ['*'],

    'allowed_origins' => array_values(array_unique(array_filter([
        env('MARKETING_WEB_URL', 'https://bee2bix.vercel.app'),
        env('SHOP_PWA_URL'),
        'https://bee2bix.vercel.app',
        'http://127.0.0.1:3000',
        'http://localhost:3000',
    ]))),

    'allowed_origins_patterns' => [
        '#^http://localhost(:\d+)?$#',
        '#^http://127\.0\.0\.1(:\d+)?$#',
        '#^https://[a-z0-9-]*bee2bix[a-z0-9-]*\.vercel\.app$#i',
    ],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 0,

    'supports_credentials' => true,
];
