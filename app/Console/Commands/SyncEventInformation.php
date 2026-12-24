<?php

namespace App\Console\Commands;

use App\Models\AdminAudit;
use App\Models\Event;
use App\Models\Registration;
use App\Models\Timeline;
use App\Support\LocalSyncApplyGuard;
use App\Support\OfficialCompetitionContent;
use App\Support\ProductionSyncApplyGuard;
use Database\Seeders\OfficialEventInformationSeeder;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class SyncEventInformation extends Command
{
    private ?string $authorizationNonce = null;

    protected $signature = 'app:sync-event-information {--edition=2027} {--dry-run} {--apply} {--create-missing} {--plan=} {--authorization-file=}';

    protected $description = 'Review and synchronize 2027 event and competition roster information.';

    public function handle(): int
    {
        if ((string) $this->option('edition') !== '2027' || $this->option('dry-run') === $this->option('apply')) {
            $this->error('Specify edition 2027 and exactly one of --dry-run or --apply.');

            return self::FAILURE;
        }

        $connection = DB::connection();
        if ($connection->getDriverName() !== 'pgsql') {
            $this->error('A PostgreSQL connection is required.');

            return self::FAILURE;
        }
        $identity = $connection->selectOne('select current_database() as database, current_user as role, inet_server_addr()::text as address, inet_server_port() as port');
        $this->line('Environment: '.app()->environment().'; database: '.$identity->database.'; server: '.($identity->address ?? 'local socket'));
        if (! Schema::hasColumn('timelines', 'sync_key') || ! Schema::hasColumn('competitions', 'public_content')) {
            $this->error('Pending timeline or structured-content migrations prevent a complete synchronization plan. No migrations or data changes were performed.');

            return self::FAILURE;
        }
        $events = Event::query()->where('year', 2027)->get();
        $planId = $this->planId($identity->database);
        $this->line('Plan identifier: '.$planId);
        if ($this->option('apply') && ! hash_equals($planId, (string) $this->option('plan'))) {
            $this->error('Plan identifier missing or stale. Run the dry-run again.');

            return self::FAILURE;
        }
        $applyActor = 'cli-test';
        if ($this->option('apply')) {
            try {
                $applyActor = $this->authorizedApplyActor($identity, $planId);
            } catch (\Throwable $exception) {
                $this->error($exception->getMessage());

                return self::FAILURE;
            }
        }
        if ($events->isEmpty() && $this->option('create-missing')) {
            $this->line('Plan: create one draft 2027 event, four draft competitions and 14 timeline records covering ten major activities.');
            $this->line('Dates: 10 Dec 2026 through 17 Jan 2027. Rosters: FLAGHUNT 2–3, PLAITHON 2–5, CLASH 5, SONIC 3–8.');
            $this->line('Proposed fee: free; capacity: explicitly unlimited; finalists: PLAITHON 10 and SONIC 10; target: 15–20 teams, not a quota.');
            $this->line('Registration window: 10 Dec 2026 00:00 WIB inclusive through 10 Jan 2027 00:00 WIB exclusive.');
            $this->line('Pending: guidebooks, meeting links and final FLAGHUNT judging weights. Registration remains disabled; edition 2027 stays draft. Existing editions remain unchanged.');
            if ($this->option('dry-run')) {
                return self::SUCCESS;
            }
            DB::transaction(function () use ($planId, $identity, $applyActor): void {
                DB::select('select pg_advisory_xact_lock(?)', [20270988]);
                if (! app()->environment('testing')) {
                    $this->authorizedApplyActor($identity, $planId);
                }
                if (! hash_equals($planId, $this->planId($identity->database))) {
                    throw new \RuntimeException('Plan changed after review; run the dry-run again.');
                }
                if (Event::query()->where('year', 2027)->exists()) {
                    throw new \RuntimeException('Edition changed since planning; run the dry-run again.');
                }
                app(OfficialEventInformationSeeder::class)->run();
                $event = Event::query()->where('year', 2027)->sole();
                foreach ([
                    'plai-flaghunt' => [2, 3, null],
                    'plaithon' => [2, 5, 10],
                    'plai-clash' => [5, 5, null],
                    'plai-sonic' => [3, 8, 10],
                ] as $slug => [$minimum, $maximum, $finalists]) {
                    $event->competitions()->where('slug', $slug)->sole()->forceFill([
                        'registration_type' => 'team',
                        'minimum_members' => $minimum,
                        'maximum_members' => $maximum,
                        'maximum_members_includes_leader' => true,
                        'minimum_members_configured' => true,
                        'team_size_configured' => true,
                        'teacher_advisor_required' => true,
                        'registration_fee_idr' => 0,
                        'quota_policy' => 'unlimited',
                        'quota' => null,
                        'finalist_limit' => $finalists,
                        'registration_enabled' => false,
                        'revision_deadline_at' => '2027-01-10 00:00:00+07:00',
                        ...($slug === 'plai-clash' ? [
                            'substitute_limit' => 1,
                            'substitutes_required' => false,
                            'substitute_documents_required' => true,
                            'game_id_required' => true,
                            'server_zone_id_required' => true,
                        ] : []),
                    ])->save();
                }
                AdminAudit::create([
                    'user_id' => null,
                    'action' => 'event_information.provisioned',
                    'subject_type' => Event::class,
                    'subject_id' => $event->id,
                    'metadata' => ['edition' => 2027, 'actor' => 'cli', 'operator' => $applyActor, 'plan' => $planId, 'competitions_created' => 4,
                        ...($this->authorizationNonce === null ? [] : ['authorization_nonce' => $this->authorizationNonce])],
                ]);
            });
            $this->info('Draft edition provisioned on the authorized target.');

            return self::SUCCESS;
        }
        if ($events->count() !== 1) {
            $this->error('The 2027 edition is missing or ambiguous. No changes were made.');

            return self::FAILURE;
        }
        $event = $events->sole();
        $definitions = [
            'plai-flaghunt' => [2, 3, '2027-01-14'],
            'plaithon' => [2, 5, '2027-01-15'],
            'plai-clash' => [5, 5, '2027-01-16'],
            'plai-sonic' => [3, 8, '2027-01-17'],
        ];
        $plan = [];
        $conflicts = 0;
        $official = OfficialEventInformationSeeder::competitionDefinitions();
        $contentDefinitions = OfficialCompetitionContent::definitions();
        foreach ($definitions as $slug => [$minimum, $maximum, $date]) {
            $matches = $event->competitions()->where('slug', $slug)->get();
            if ($matches->count() !== 1) {
                $this->error("Competition {$slug} is missing or ambiguous; review its identity before synchronization.");

                return self::FAILURE;
            }
            $competition = $matches->sole();
            $content = $contentDefinitions[$slug];
            OfficialCompetitionContent::validate($content);
            $existingContent = $competition->public_content;
            if ($existingContent !== null && ($competition->content_sync_fingerprint === null || ! hash_equals($competition->content_sync_fingerprint, OfficialCompetitionContent::fingerprint($existingContent)))) {
                $this->warn("{$slug}: structured content has administrator edits and requires review.");
                $conflicts++;
            }
            $this->line("{$slug} structured content: ".($existingContent === null ? 'create' : (OfficialCompetitionContent::fingerprint($existingContent) === OfficialCompetitionContent::fingerprint($content) ? 'preserve' : 'update')));
            $description = $official[$slug]['description'];
            foreach (['registration_opens_at', 'registration_closes_at'] as $field) {
                $currentWindow = $competition->getAttribute($field)?->setTimezone('Asia/Jakarta')->format('Y-m-d H:i:sP');
                if ($currentWindow !== null && $currentWindow !== $official[$slug][$field]) {
                    $this->warn("{$slug}: existing {$field} differs from the approved registration window.");
                    $conflicts++;
                }
            }
            $revisionDeadline = $competition->revision_deadline_at?->setTimezone('Asia/Jakarta')->format('Y-m-d H:i:sP');
            if ($revisionDeadline !== null && $revisionDeadline !== $official[$slug]['registration_closes_at']) {
                $this->warn("{$slug}: existing revision deadline differs from the approved registration close.");
                $conflicts++;
            }
            if (filled($competition->description) && $competition->description !== $description) {
                $this->warn("{$slug}: existing description differs and requires administrator review.");
                $conflicts++;
            }
            if ($competition->registration_fee_idr !== 0 || ($competition->quota_policy === 'unconfigured' && $competition->quota !== null)) {
                $this->warn("{$slug}: existing fee or capacity configuration requires administrator review.");
                $conflicts++;
            }
            $mismatches = Registration::query()->where('competition_id', $competition->id)
                ->whereIn('status', ['submitted', 'revision_required', 'approved'])
                ->withCount(['members as roster_count' => fn ($query) => $query->whereIn('member_role', ['leader', 'member'])])
                ->get()->filter(fn ($registration) => $registration->getAttribute('roster_count') < $minimum || $registration->getAttribute('roster_count') > $maximum)->count();
            $conflicts += $mismatches;
            $this->line(sprintf('%s: roster %s–%s -> %d–%d; date %s -> %s; registrations requiring review: %d', $slug, $competition->minimum_members ?? 'unset', $competition->maximum_members ?? 'unset', $minimum, $maximum, $competition->competition_starts_at?->setTimezone('Asia/Jakarta')->toDateString() ?? 'unset', $date, $mismatches));
            $plan[] = [$competition, $minimum, $maximum, $date, $description, $content];
        }
        $eventChanges = [];
        foreach (OfficialEventInformationSeeder::eventDefinition() as $field => $value) {
            if ($field === 'status') {
                continue;
            }
            $current = $event->getAttribute($field);
            if (in_array($field, ['start_at', 'end_at'], true)) {
                $current = $current?->setTimezone('Asia/Jakarta')->format('Y-m-d H:i:sP');
            }
            if ($current !== $value) {
                if ($current !== null) {
                    $this->warn("Event {$field} differs and requires administrator review.");
                    $conflicts++;

                    continue;
                }
                $this->line("Event {$field}: unset -> {$value}");
                $eventChanges[$field] = $value;
            }
        }
        $timelinePlan = [];
        foreach (OfficialEventInformationSeeder::timelineDefinitions() as $key => $definition) {
            $competitionId = $definition['competition'] === null ? null : $event->competitions()->where('slug', $definition['competition'])->value('id');
            unset($definition['competition']);
            $definition['competition_id'] = $competitionId;
            $matches = $event->timelines()->where('sync_key', $key)->get();
            if ($matches->count() > 1) {
                $this->error("Timeline {$key} has an ambiguous identity.");

                return self::FAILURE;
            }
            $existing = $matches->first();
            if ($existing === null && $event->timelines()->whereNull('sync_key')->where('title', $definition['title'])->exists()) {
                $this->warn("Timeline {$key} matches an unlinked manual record and needs review.");
                $conflicts++;

                continue;
            }
            if ($existing !== null && ($existing->sync_fingerprint === null || ! hash_equals($existing->sync_fingerprint, $existing->syncFingerprint()))) {
                $this->warn("Timeline {$key} has administrator edits and needs review.");
                $conflicts++;

                continue;
            }
            $proposed = new Timeline($definition);
            $changed = $existing === null || $existing->syncFingerprint() !== $proposed->syncFingerprint();
            $this->line("Timeline {$key}: ".($existing === null ? 'create' : ($changed ? 'update' : 'preserve')));
            if ($changed) {
                $this->line('  previous: '.json_encode($existing?->only(['title', 'competition_id', 'starts_at', 'ends_at', 'location', 'sort_order']), JSON_THROW_ON_ERROR));
                $this->line('  proposed: '.json_encode($definition, JSON_THROW_ON_ERROR));
            }
            if ($changed) {
                $timelinePlan[$key] = [$existing?->id, $definition];
            }
        }
        $this->line('Unchanged: publication, registration activation, finite capacity, requirements, documents and historical editions. Missing registration timestamps use the approved Jakarta window.');
        $this->line('Empty descriptions may be filled from the official definition. Differing descriptions require review.');
        if (! $this->option('apply')) {
            return self::SUCCESS;
        }
        if ($conflicts > 0) {
            $this->error('Conflicting registrations or administrator-managed settings require review before applying changes.');

            return self::FAILURE;
        }
        DB::transaction(function () use ($event, $plan, $planId, $identity, $eventChanges, $timelinePlan, $applyActor, $official): void {
            DB::select('select pg_advisory_xact_lock(?)', [20270988]);
            Event::query()->whereKey($event->id)->lockForUpdate()->firstOrFail();
            $competitionIds = $event->competitions()->orderBy('id')->lockForUpdate()->pluck('id');
            Registration::query()->whereIn('competition_id', $competitionIds)->orderBy('id')->lockForUpdate()->get(['id']);
            $event->timelines()->orderBy('id')->lockForUpdate()->get(['id']);
            if (! app()->environment('testing')) {
                $this->authorizedApplyActor($identity, $planId);
            }
            if (! hash_equals($planId, $this->planId($identity->database))) {
                throw new \RuntimeException('Plan changed after review; run the dry-run again.');
            }
            $event->fill($eventChanges);
            if ($event->isDirty()) {
                $event->save();
            }
            $timelineChanges = [];
            foreach ($timelinePlan as $key => [$id, $definition]) {
                $timeline = $id === null ? new Timeline : $event->timelines()->whereKey($id)->firstOrFail();
                if ($id !== null && ($timeline->sync_fingerprint === null || ! hash_equals($timeline->sync_fingerprint, $timeline->syncFingerprint()))) {
                    throw new \RuntimeException('Timeline changed after review.');
                }
                $before = $timeline->starts_at?->format(DATE_ATOM);
                $timeline->fill([...$definition, 'event_id' => $event->id, 'sync_key' => $key])->save();
                $timeline->forceFill(['sync_fingerprint' => $timeline->fresh()->syncFingerprint()])->save();
                $timelineChanges[$key] = ['before' => $before, 'after' => $timeline->starts_at?->format(DATE_ATOM)];
            }
            $contentChanges = [];
            foreach ($plan as [$competition, $minimum, $maximum, $date, $description, $content]) {
                $locked = $event->competitions()->whereKey($competition->id)->lockForUpdate()->firstOrFail();
                if ($locked->updated_at?->ne($competition->updated_at)) {
                    throw new \RuntimeException('Competition changed after review; rerun the dry-run.');
                }
                $incompatible = Registration::query()->where('competition_id', $locked->id)
                    ->whereIn('status', ['submitted', 'revision_required', 'approved'])
                    ->withCount(['members as roster_count' => fn ($query) => $query->whereIn('member_role', ['leader', 'member'])])
                    ->get()->contains(fn ($registration) => $registration->getAttribute('roster_count') < $minimum || $registration->getAttribute('roster_count') > $maximum);
                if ($incompatible) {
                    throw new \RuntimeException('Registration conflict detected during synchronization.');
                }
                $proposedFingerprint = OfficialCompetitionContent::fingerprint($content);
                if ($locked->content_sync_fingerprint !== $proposedFingerprint) {
                    $contentChanges[$locked->slug] = ['before' => $locked->content_sync_fingerprint, 'after' => $proposedFingerprint];
                }
                $locked->forceFill([
                    'public_content' => $content,
                    'content_sync_fingerprint' => $proposedFingerprint,
                    'description' => $locked->description ?: $description,
                    'quota_policy' => $locked->quota_policy === 'unconfigured' && $locked->quota === null ? 'unlimited' : $locked->quota_policy,
                    'finalist_limit' => in_array($locked->slug, ['plaithon', 'plai-sonic'], true) ? 10 : $locked->finalist_limit,
                    'minimum_members' => $minimum,
                    'maximum_members' => $maximum,
                    'maximum_members_includes_leader' => true,
                    'team_size_configured' => true,
                    'minimum_members_configured' => true,
                    'competition_starts_at' => $date.' 00:00:00+07:00',
                    'competition_ends_at' => $date.' 00:00:00+07:00',
                    'registration_opens_at' => $locked->registration_opens_at ?? $official[$locked->slug]['registration_opens_at'],
                    'registration_closes_at' => $locked->registration_closes_at ?? $official[$locked->slug]['registration_closes_at'],
                    'revision_deadline_at' => $locked->revision_deadline_at ?? $official[$locked->slug]['registration_closes_at'],
                    ...($locked->slug === 'plai-clash' ? [
                        'substitute_limit' => 1,
                        'substitutes_required' => false,
                        'substitute_documents_required' => true,
                        'game_id_required' => true,
                        'server_zone_id_required' => true,
                    ] : []),
                ]);
                if ($locked->isDirty()) {
                    $locked->save();
                }
            }
            AdminAudit::create([
                'user_id' => null,
                'action' => 'event_information.synchronized',
                'subject_type' => Event::class,
                'subject_id' => $event->id,
                'metadata' => ['edition' => 2027, 'actor' => 'cli', 'operator' => $applyActor, 'plan' => $planId, 'competitions_reviewed' => count($plan), 'event_fields' => array_keys($eventChanges), 'timeline_changes' => $timelineChanges, 'content_changes' => $contentChanges,
                    ...($this->authorizationNonce === null ? [] : ['authorization_nonce' => $this->authorizationNonce])],
            ]);
        });
        $this->info('Competition information synchronized on the authorized target.');

        return self::SUCCESS;
    }

    private function authorizedApplyActor(\stdClass $identity, string $planId): string
    {
        $ephemeralDirectory = getenv('PLAI_TEST_EPHEMERAL_DATA_DIR') ?: '';
        $nonce = getenv('PLAI_TEST_CLUSTER_NONCE') ?: '';
        $ephemeral = str_starts_with($ephemeralDirectory, '/tmp/plai-collectiva-test-') && is_dir($ephemeralDirectory)
            && ! is_link($ephemeralDirectory) && fileowner($ephemeralDirectory) === posix_geteuid()
            && (fileperms($ephemeralDirectory) & 0777) === 0700 && preg_match('/^[a-f0-9]{64}$/', $nonce) === 1;
        if (app()->environment('testing') && $identity->database === 'plai_collectiva_test'
            && $identity->role === 'collectiva_test' && $identity->address === '127.0.0.1/32'
            && ((int) $identity->port === 5432 || ((int) $identity->port === 55432 && $ephemeral))) {
            $safety = DB::selectOne("select shobj_description((select oid from pg_database where datname = current_database()), 'pg_database') as marker, (select rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls from pg_roles where rolname = current_user) as privileged, exists(select 1 from pg_auth_members where member = (select oid from pg_roles where rolname = current_user)) as role_membership, exists(select 1 from pg_database where datname <> current_database() and has_database_privilege(current_user, oid, 'CONNECT')) as other_database_access");
            $marker = 'collectiva-isolated-test-v1'.((int) $identity->port === 55432 ? ':'.$nonce : '');
            if ($safety?->marker === $marker && $safety->privileged === false
                && $safety->role_membership === false && $safety->other_database_access === false) {
                return 'cli-test';
            }
            throw new \RuntimeException('Isolated test database identity is not authorized.');
        }

        $testDatabases = ['plai_collectiva_test', 'plai_collectiva_migration_rehearsal', 'plai_collectiva_legacy_rehearsal'];
        $testAddresses = ['127.0.0.1/32', '::1/128'];
        $testRoles = ['collectiva'];
        if (getenv('GITHUB_ACTIONS') === 'true') {
            $testDatabases = ['plai_collectiva_test'];
            $runId = getenv('GITHUB_RUN_ID') ?: '';
            $testRoles = ctype_digit($runId) ? ['collectiva_ci_'.$runId] : [];
            $ciAddress = getenv('CI_POSTGRES_SERVER_IP');
            if (is_string($ciAddress) && filter_var($ciAddress, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) !== false) {
                $testAddresses[] = $ciAddress.'/32';
            }
        }
        $testPort = 5432;
        if (app()->environment('testing') && str_starts_with($ephemeralDirectory, '/tmp/plai-collectiva-test-') && is_dir($ephemeralDirectory)) {
            $dataDirectory = DB::selectOne("select current_setting('data_directory') as path");
            if ($dataDirectory?->path === $ephemeralDirectory) {
                $testPort = 55432;
            }
        }
        if (app()->environment('testing')
            && in_array($identity->database, $testDatabases, true)
            && in_array($identity->address, $testAddresses, true)
            && (int) $identity->port === $testPort
            && in_array($identity->role, $testRoles, true)) {
            return 'cli-test';
        }

        if (app()->environment('production')) {
            $authorization = app(ProductionSyncApplyGuard::class)->authorize($identity, $planId, $this->option('authorization-file'));
            $this->authorizationNonce = $authorization['nonce'];

            return $authorization['operator'];
        }

        return app(LocalSyncApplyGuard::class)->authorize($identity, $planId, $this->option('authorization-file'));
    }

    private function planId(string $database): string
    {
        $event = Event::query()->where('year', 2027)->first();
        $competitions = $event?->competitions()->orderBy('id')->get() ?? collect();
        $snapshot = [
            'database' => $database,
            'definition' => hash_file('sha256', database_path('seeders/OfficialEventInformationSeeder.php')),
            'synchronizer' => hash_file('sha256', __FILE__),
            'timeline_model' => hash_file('sha256', app_path('Models/Timeline.php')),
            'content_definition' => hash_file('sha256', app_path('Support/OfficialCompetitionContent.php')),
            'event' => $event?->getAttributes(),
            'competitions' => $competitions->map->getAttributes()->all(),
            'timelines' => $event?->timelines()->orderBy('id')->get()->map->getAttributes()->all(),
            'registrations' => Registration::query()
                ->whereIn('competition_id', $competitions->pluck('id')->all())
                ->withCount(['members as roster_count' => fn ($query) => $query->whereIn('member_role', ['leader', 'member'])])
                ->orderBy('id')->get(['id', 'competition_id', 'status', 'updated_at'])
                ->map(fn ($registration) => $registration->getAttributes())->all(),
        ];

        return hash('sha256', json_encode($snapshot, JSON_THROW_ON_ERROR));
    }
}
