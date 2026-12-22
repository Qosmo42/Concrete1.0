<?php

namespace Tests\Support;

use Illuminate\Support\Facades\DB;

trait RejectsDatabaseWrites
{
    protected function rejectDatabaseInsert(string $trigger, string $table, ?string $action = null): void
    {
        if (! preg_match('/\A[a-z_]+\z/', $trigger) || ! preg_match('/\A[a-z_]+\z/', $table)) {
            throw new \InvalidArgumentException('Invalid test trigger identifier.');
        }
        $quoted = $action === null ? null : DB::getPdo()->quote($action);
        if (DB::getDriverName() === 'mysql') {
            $body = "SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'synthetic write failure';";
            if ($quoted !== null) {
                $body = "BEGIN IF NEW.action = {$quoted} THEN {$body} END IF; END";
            }
            DB::unprepared("CREATE TRIGGER {$trigger} BEFORE INSERT ON {$table} FOR EACH ROW {$body}");
        } else {
            $condition = $quoted === null ? '' : "WHEN NEW.action = {$quoted}";
            DB::unprepared("CREATE TEMP TRIGGER {$trigger} BEFORE INSERT ON {$table} {$condition} BEGIN SELECT RAISE(ABORT, 'synthetic write failure'); END");
        }
        $this->beforeApplicationDestroyed(fn () => DB::unprepared("DROP TRIGGER IF EXISTS {$trigger}"));
    }
}
