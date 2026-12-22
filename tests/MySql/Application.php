<?php

namespace Tests\MySql;

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use RuntimeException;

final class Application
{
    public static function boot(): \Illuminate\Foundation\Application
    {
        $settings = Isolation::settings();
        Isolation::connect();
        $app = require dirname(__DIR__, 2).'/bootstrap/app.php';

        if ($app->configurationIsCached() || is_file($app->getCachedRoutesPath())) {
            throw new RuntimeException('Disposable MySQL requires uncached application configuration and routes.');
        }

        $app->useEnvironmentPath($settings['run']);
        $app->loadEnvironmentFrom('.env.disabled');
        $app->useStoragePath($settings['run'].'/storage');
        $app->afterBootstrapping(LoadConfiguration::class, function ($app) use ($settings): void {
            if (! $app->environment('testing')) {
                throw new RuntimeException('Disposable MySQL application must be testing.');
            }

            $config = $app->make('config');
            $connections = array_keys($config->get('database.connections', []));
            foreach (array_unique([...$connections, 'mysql']) as $name) {
                $config->set('database.connections.'.$name, Isolation::connection($settings));
            }

            $config->set('database.default', 'mysql');
            $config->set('database.redis', []);
            $config->set('app.key', 'base64:'.base64_encode(str_repeat('t', 32)));
            $config->set('app.debug', false);
            $config->set('cache.default', 'array');
            foreach (array_keys($config->get('cache.stores', [])) as $name) {
                $config->set('cache.stores.'.$name, ['driver' => 'array', 'serialize' => false]);
            }
            $config->set('session.driver', 'array');
            $config->set('mail.default', 'array');
            foreach (array_keys($config->get('mail.mailers', [])) as $name) {
                $config->set('mail.mailers.'.$name, ['transport' => 'array']);
            }
            $config->set('queue.default', 'sync');
            foreach (array_keys($config->get('queue.connections', [])) as $name) {
                $config->set('queue.connections.'.$name, ['driver' => 'sync']);
            }
            $config->set('broadcasting.default', 'null');
            $config->set('logging.default', 'null');
            $config->set('logging.channels.emergency.path', $settings['run'].'/application.log');
            $config->set('view.compiled', $settings['run'].'/views');
            foreach (array_keys($config->get('filesystems.disks', [])) as $name) {
                $config->set('filesystems.disks.'.$name, [
                    'driver' => 'local', 'root' => $settings['run'].'/files/'.$name, 'throw' => true, 'serve' => false,
                ]);
            }
        });

        $app->make(Kernel::class)->bootstrap();
        foreach (array_keys($app['config']->get('database.connections')) as $name) {
            Isolation::verifyServer($app['db']->connection($name)->getPdo(), $settings);
        }

        Http::preventStrayRequests();
        Mail::fake();
        Notification::fake();
        Queue::fake();
        Bus::fake();

        return $app;
    }
}
