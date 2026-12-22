<?php

namespace Tests;

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use RuntimeException;
use Tests\MySql\Application;
use Tests\Support\LogsApiTests;
use Tests\Support\RejectsDatabaseWrites;

abstract class TestCase extends BaseTestCase
{
    use LogsApiTests;
    use RejectsDatabaseWrites;

    protected static ?array $mysqlPointRules = null;

    public function createApplication()
    {
        if (defined('HAI_DISPOSABLE_MYSQL_API')) {
            $this->traitsUsedByTest = class_uses_recursive(static::class);

            return Application::boot();
        }
        $app = require __DIR__.'/../bootstrap/app.php';

        if ($app->configurationIsCached()) {
            throw new RuntimeException('Tests require uncached configuration. No database connection was opened.');
        }

        $this->traitsUsedByTest = class_uses_recursive(static::class);

        $app->afterBootstrapping(LoadConfiguration::class, function ($app): void {
            $config = $app->make('config');
            $sqlite = $config->get('database.connections.sqlite');

            if (! $app->environment('testing')
                || $config->get('database.default') !== 'sqlite'
                || $sqlite['database'] !== ':memory:'
                || ! empty($sqlite['url'])
                || ! extension_loaded('pdo_sqlite')) {
                throw new RuntimeException('Tests require APP_ENV=testing, SQLite :memory:, no DB_URL, and PDO SQLite.');
            }

            foreach (array_keys($config->get('database.connections')) as $name) {
                $config->set('database.connections.'.$name, $sqlite);
            }

            $config->set('database.redis', []);
        });

        $app->make(Kernel::class)->bootstrap();

        return $app;
    }
}
