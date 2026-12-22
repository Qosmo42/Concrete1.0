<?php

namespace Tests\Browser;

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use RuntimeException;

final class Application
{
    public static function boot(): \Illuminate\Foundation\Application
    {
        $root = str_replace('\\', '/', dirname(__DIR__, 2));
        $run = str_replace('\\', '/', (string) getenv('HAI_E2E_RUN'));
        $origin = (string) getenv('HAI_E2E_ORIGIN');
        if (getenv('APP_ENV') !== 'testing' || ! extension_loaded('pdo_sqlite')
            || ! preg_match('~^'.preg_quote($root, '~').'/storage/app/testing/registration-e2e/[a-f0-9]{32}$~D', $run)
            || strcasecmp(str_replace('\\', '/', (string) realpath($run)), $run) !== 0
            || ! preg_match('~^http://127\.0\.0\.1:([0-9]{5})$~D', $origin, $match) || (int) $match[1] < 49152
            || strcasecmp(str_replace('\\', '/', (string) realpath($run.'/database.sqlite')), $run.'/database.sqlite') !== 0
            || trim((string) @file_get_contents($run.'/isolation.marker')) !== basename($run)) {
            throw new RuntimeException('E2E requires a verified disposable local SQLite run.');
        }
        $app = require $root.'/bootstrap/app.php';
        if ($app->configurationIsCached() || is_file($app->getCachedRoutesPath())) {
            throw new RuntimeException('E2E requires uncached configuration and routes.');
        }
        $app->useEnvironmentPath($run);
        $app->loadEnvironmentFrom('.env.disabled');
        $app->useStoragePath($run.'/storage');
        $app->afterBootstrapping(LoadConfiguration::class, function ($app) use ($run, $origin): void {
            if (! $app->environment('testing')) {
                throw new RuntimeException('E2E must remain in testing mode.');
            }
            $config = $app['config'];
            $sqlite = $config->get('database.connections.sqlite');
            $sqlite['database'] = $run.'/database.sqlite';
            $sqlite['url'] = null;
            foreach (array_keys($config->get('database.connections')) as $name) {
                $config->set('database.connections.'.$name, $sqlite);
            }
            $config->set('database.default', 'sqlite');
            $config->set('database.redis', []);
            $config->set('app.key', 'base64:'.base64_encode(str_repeat('e', 32)));
            $config->set('app.debug', false);
            $config->set('app.url', $origin);
            $config->set('hashing.bcrypt.rounds', 4);
            $config->set('cache.default', 'file');
            $config->set('cache.stores.file', ['driver' => 'file', 'path' => $run.'/cache', 'lock_path' => $run.'/cache']);
            $config->set('session.driver', 'database');
            $config->set('session.connection', 'sqlite');
            $config->set('session.cookie', 'hai_e2e');
            $config->set('session.domain', null);
            $config->set('session.secure', false);
            $config->set('mail.default', 'array');
            $config->set('queue.default', 'sync');
            $config->set('logging.default', 'null');
            $config->set('view.compiled', $run.'/views');
            foreach (array_keys($config->get('filesystems.disks')) as $name) {
                $config->set('filesystems.disks.'.$name, ['driver' => 'local', 'root' => $run.'/files/'.$name, 'throw' => true, 'serve' => false]);
            }
            foreach (['program_terms', 'progress_data', 'leaderboard_display'] as $type) {
                $config->set('hai.policies.'.$type, ['version' => 'e2e-v1', 'url' => $origin.'/testing-policy/'.$type]);
            }
            $config->set('hai.checkins_enabled', true);
            $config->set('hai.registration', ['program_id' => '11111111-1111-4111-8111-111111111111',
                'start_date' => now('Asia/Jakarta')->toDateString(), 'end_date' => now('Asia/Jakarta')->addDays(89)->toDateString()]);
            if (getenv('HAI_E2E_NO_PROGRAM') === '1') {
                $config->set('hai.registration', []);
            }
            $config->set('hai.uploads.progress', ['max_kb' => 1024, 'mime_types' => 'image/png,image/jpeg']);
            $config->set('hai.uploads.submission', ['max_kb' => 1024, 'mime_types' => 'image/png,image/jpeg']);
            $config->set('hai.leaderboard', ['week_start' => 'monday', 'tie_rule' => 'shared_rank', 'limit' => 25]);
            $config->set('hai_phase2.pic_approved', false);
        });
        $app->make(Kernel::class)->bootstrap();
        foreach (array_keys($app['config']->get('database.connections')) as $name) {
            $databases = $app['db']->connection($name)->select('PRAGMA database_list');
            if (count($databases) !== 1 || strcasecmp(str_replace('\\', '/', $databases[0]->file), $run.'/database.sqlite') !== 0) {
                throw new RuntimeException('E2E SQLite identity mismatch.');
            }
        }
        Http::preventStrayRequests();
        Mail::fake();
        Notification::fake();
        Bus::fake();

        return $app;
    }
}
