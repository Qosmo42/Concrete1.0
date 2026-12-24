<?php

namespace App\Console\Commands;

use App\Actions\Retention\ExecuteRetention;
use App\Actions\Retention\ManageRetention;
use App\Models\Event;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

class ProcessRetention extends Command
{
    protected $signature = 'retention:process {--execute : Run approved, due deletion cases}';

    protected $description = 'Prepare event retention previews and optionally execute approved due cases';

    public function handle(ExecuteRetention $executor, ManageRetention $management): int
    {
        foreach (Event::query()->whereNotNull('officially_closed_at')->get() as $event) {
            if ($event->retentionPreparationAt()?->isPast()) {
                $case = DB::table('retention_cases')->where('event_id', $event->id)->first();
                if ($case === null) {
                    DB::table('retention_cases')->insert(['event_id' => $event->id, 'status' => 'preparing', 'created_at' => now(), 'updated_at' => now()]);
                }
                if ($case === null || $case->status === 'preparing') {
                    DB::table('retention_cases')->where('event_id', $event->id)->update([
                        'status' => 'previewed', 'preview' => json_encode($management->counts($event), JSON_THROW_ON_ERROR),
                        'previewed_at' => now(), 'updated_at' => now(),
                    ]);
                }
            }
            if (! $this->option('execute') || ! config('collectiva.retention.execution_enabled', false)) {
                continue;
            }
            $case = DB::table('retention_cases')->where('event_id', $event->id)->first();
            if ($event->retentionDeadlineAt()?->isPast() && in_array($case?->status, ['approved', 'running', 'failed'], true)) {
                try {
                    $executor->handle($event);
                } catch (Throwable $exception) {
                    report($exception);
                    $this->error('Retention failed for event ID '.$event->id.'.');

                    return self::FAILURE;
                }
            }
        }

        return self::SUCCESS;
    }
}
