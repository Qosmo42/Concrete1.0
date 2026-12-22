<?php

namespace Tests\Support;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\MySql\Isolation;

trait RefreshIsolatedDatabase
{
    use RefreshDatabase { refreshDatabase as private refreshSqlite; }

    public function refreshDatabase(): void
    {
        if (! defined('HAI_DISPOSABLE_MYSQL_API')) {
            $this->refreshSqlite();

            return;
        }
        $settings = Isolation::settings();
        foreach (array_keys(config('database.connections')) as $name) {
            Isolation::verifyServer(app('db')->connection($name)->getPdo(), $settings);
        }
        self::$mysqlPointRules ??= DB::table('point_rules')->get()->map(fn ($rule) => (array) $rule)->all();
        // MySQL trigger DDL commits transactions; reset only verified disposable data between scenarios.
        Schema::withoutForeignKeyConstraints(function (): void {
            foreach (Schema::getTableListing(schemaQualified: false) as $table) {
                if ($table !== 'migrations') {
                    DB::table($table)->delete();
                }
            }
            DB::table('point_rules')->insert(self::$mysqlPointRules);
        });
    }
}
