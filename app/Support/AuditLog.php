<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

class AuditLog
{
    public static function record(?int $actor, string $action, string $entity, int $id, string $reason, array $before, array $after): void
    {
        DB::table('audit_logs')->insert([
            'actor_id' => $actor,
            'action' => $action,
            'entity_type' => $entity,
            'entity_id' => $id,
            'before_json' => json_encode((object) $before, JSON_THROW_ON_ERROR),
            'after_json' => json_encode((object) $after, JSON_THROW_ON_ERROR),
            'reason' => $reason,
            'created_at' => now(),
        ]);
    }
}
