<?php

declare(strict_types=1);
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redis;

require '/var/www/html/vendor/autoload.php';

$app = require '/var/www/html/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

$trustedProxies = config('app.trusted_proxies');
$dedicatedProxy = $trustedProxies === ['127.0.0.1'];
$production = $app->environment('production');

$checks = [
    'recognized runtime profile' => $production,
    'debug disabled' => config('app.debug') === false,
    'HTTPS origin' => str_starts_with((string) config('app.url'), 'https://'),
    'application key' => is_string(config('app.key')) && config('app.key') !== '',
    'PostgreSQL default' => config('database.default') === 'pgsql',
    'PostgreSQL target' => config('database.connections.pgsql.host') === 'database'
        && filled(config('database.connections.pgsql.database'))
        && filled(config('database.connections.pgsql.username')),
    'PostgreSQL extension' => extension_loaded('pdo_pgsql'),
    'dedicated proxy' => $dedicatedProxy,
    'Redis queue' => config('queue.default') === 'redis',
    'secure cookies' => config('session.secure') === true,
];

try {
    $checks['authorized PostgreSQL query'] = (int) DB::selectOne('SELECT 1 AS ready')->ready === 1;
} catch (Throwable) {
    $checks['authorized PostgreSQL query'] = false;
}

try {
    $checks['Redis response'] = Redis::connection()->ping() !== false;
} catch (Throwable) {
    $checks['Redis response'] = false;
}

foreach ($checks as $name => $passed) {
    if (! $passed) {
        fwrite(STDERR, 'Production preflight failed: '.$name."\n");
        exit(1);
    }
}
