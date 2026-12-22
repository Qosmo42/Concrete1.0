<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class TestingDatabaseIsolationTest extends TestCase
{
    public function test_every_configured_connection_uses_an_in_memory_database(): void
    {
        $this->assertTrue($this->app->environment('testing'));
        $this->assertFalse($this->app->configurationIsCached());
        $this->assertTrue(extension_loaded('pdo_sqlite'));
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame([], config('database.redis'));

        foreach (config('database.connections') as $name => $connection) {
            $this->assertSame('sqlite', $connection['driver'], $name);
            $this->assertSame(':memory:', $connection['database'], $name);
            $this->assertEmpty($connection['url'], $name);
            $databases = DB::connection($name)->select('PRAGMA database_list');
            $this->assertCount(1, $databases, $name);
            $this->assertSame('', $databases[0]->file, $name);
        }
    }
}
