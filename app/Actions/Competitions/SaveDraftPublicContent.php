<?php

namespace App\Actions\Competitions;

use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\Event;
use App\Models\User;
use App\Support\OfficialCompetitionContent;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class SaveDraftPublicContent
{
    /** @param array<string, mixed> $content */
    public function handle(User $actor, Competition $competition, array $content): void
    {
        Gate::forUser($actor)->authorize('update', $competition);
        OfficialCompetitionContent::validate($content);

        DB::transaction(function () use ($actor, $competition, $content): void {
            Event::query()->whereKey($competition->event_id)->lockForUpdate()->firstOrFail();
            $locked = Competition::query()->whereKey($competition->id)->where('event_id', $competition->event_id)->lockForUpdate()->firstOrFail();
            Gate::forUser($actor)->authorize('update', $locked);
            $locked->forceFill(['public_content' => $content, 'content_sync_fingerprint' => null])->save();
            AdminAudit::create([
                'user_id' => $actor->id,
                'action' => 'competition.content_drafted',
                'subject_type' => Competition::class,
                'subject_id' => $locked->id,
                'metadata' => ['event_id' => $locked->event_id],
            ]);
        }, attempts: 3);
    }
}
