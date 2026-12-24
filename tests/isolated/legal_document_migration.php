<?php

use App\Actions\Fortify\CreateNewUser;
use App\Actions\Registrations\VerifySchoolConsent;
use App\Http\Requests\Auth\StartOauthRegistrationRequest;
use App\Models\AccountRegistrationSetting;
use App\Models\Competition;
use App\Models\Event;
use App\Models\LegalDocumentVersion;
use App\Models\User;
use App\Services\RegistrationAvailability;
use App\Support\ApplicableLegalDocuments;
use App\Support\LegalDocument;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

// Run only against the temporary PostgreSQL cluster created by the test command.
require __DIR__.'/../../vendor/autoload.php';
$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
config(['database.default' => 'pgsql', 'database.connections.pgsql' => [
    'driver' => 'pgsql', 'host' => '127.0.0.1', 'port' => 55437,
    'database' => 'legal_stage_test', 'username' => get_current_user(), 'password' => '',
    'charset' => 'utf8', 'prefix' => '', 'schema' => 'public', 'sslmode' => 'prefer',
]]);
$db = DB::connection();
$expected = getenv('LEGAL_TEST_DATA_DIR');
if (! is_string($expected) || ! str_starts_with($expected, '/tmp/collectiva-legal-test-')
    || $db->selectOne("select current_setting('data_directory') as path")->path !== $expected
    || $db->selectOne('select current_database() as name')->name !== 'legal_stage_test') {
    throw new RuntimeException('Unsafe test database');
}
$db->beginTransaction();
try {
    $db->statement('CREATE TABLE users (id bigserial PRIMARY KEY, name varchar(255), email varchar(255), password varchar(255), role varchar(40), created_at timestamptz, updated_at timestamptz)');
    $db->statement('CREATE TABLE admin_audits (id bigserial PRIMARY KEY, user_id bigint, action text, subject_type text, subject_id bigint, metadata jsonb, created_at timestamptz DEFAULT now())');
    foreach (['participant_consents' => 'privacy_policy_version', 'terms_acceptances' => 'terms_version'] as $table => $column) {
        $db->statement("CREATE TABLE $table (id bigserial PRIMARY KEY, user_id bigint, $column varchar(80), content_sha256 char(64), accepted_at timestamptz, created_at timestamptz, updated_at timestamptz)");
    }
    $content = file_get_contents(resource_path('legal/privacy-policy-v1.0.md'));
    $db->table('participant_consents')->insert([
        ['user_id' => 1, 'privacy_policy_version' => '1.0', 'content_sha256' => hash('sha256', $content)],
        ['user_id' => 2, 'privacy_policy_version' => '1.0', 'content_sha256' => str_repeat('0', 64)],
        ['user_id' => 3, 'privacy_policy_version' => 'old', 'content_sha256' => null],
    ]);
    $migration = require base_path('database/migrations/2026_12_19_000001_create_legal_document_versions.php');
    $migration->up();
    if ($db->table('participant_consents')->count() !== 3 || $db->table('legal_document_versions')->whereNotNull('published_at')->exists()) {
        throw new RuntimeException('Migration changed history or published a draft');
    }
    $db->table('users')->insert(['id' => 1]);
    $actor = new User;
    $actor->forceFill(['id' => 1, 'role' => 'admin', 'two_factor_confirmed_at' => now(), 'two_factor_secret' => 'test', 'two_factor_recovery_codes' => 'test']);
    $actor->syncOriginal();
    $document = LegalDocumentVersion::query()->where('type', 'privacy')->firstOrFail();
    $document->effective_date = now('Asia/Jakarta')->subDay()->toDateString();
    $document->save();
    $unauthorized = new User;
    $unauthorized->forceFill(['role' => 'participant']);
    $unauthorized->syncOriginal();
    try {
        $document->publish($unauthorized);
        throw new RuntimeException('Unauthorized publication succeeded');
    } catch (HttpException $e) {
        if ($e->getStatusCode() !== 403) {
            throw $e;
        }
    }
    $draft = LegalDocumentVersion::saveDraft($actor, ['type' => 'terms', 'title' => 'Draft terms', 'version' => 'test-v2', 'content' => 'Draft text', 'effective_date' => now()->toDateString()]);
    LegalDocumentVersion::saveDraft($actor, ['type' => 'terms', 'title' => 'Revised terms', 'version' => 'test-v2', 'content' => 'Revised text', 'effective_date' => now()->toDateString()], $draft);
    if ($draft->fresh()->title !== 'Revised terms' || $db->table('admin_audits')->whereIn('action', ['legal_document.created', 'legal_document.updated'])->count() !== 2) {
        throw new RuntimeException('Legal draft management or audit failed');
    }
    $settingMigration = require base_path('database/migrations/2026_12_19_000002_create_account_registration_settings.php');
    $settingMigration->up();
    if (! AccountRegistrationSetting::isOpen()) {
        throw new RuntimeException('Account registration did not open by default');
    }
    try {
        AccountRegistrationSetting::setOpen($unauthorized, false);
        throw new RuntimeException('Unauthorized account registration change succeeded');
    } catch (HttpException $e) {
        if ($e->getStatusCode() !== 403) {
            throw $e;
        }
    }
    AccountRegistrationSetting::setOpen($actor, false);
    AccountRegistrationSetting::setOpen($actor, true);
    if (! AccountRegistrationSetting::isOpen()) {
        throw new RuntimeException('Account registration did not open');
    }
    AccountRegistrationSetting::setOpen($actor, false);
    if (AccountRegistrationSetting::isOpen() || $db->table('admin_audits')->whereIn('action', ['account_registration.opened', 'account_registration.closed'])->count() !== 3) {
        throw new RuntimeException('Account registration close or audit failed');
    }
    $schoolMigration = require base_path('database/migrations/2026_12_19_000003_add_school_consent_legal_draft.php');
    $schoolMigration->up();
    try {
        VerifySchoolConsent::sopHash();
        throw new RuntimeException('Unpublished school SOP was accepted');
    } catch (HttpException $e) {
        if ($e->getStatusCode() !== 422) {
            throw $e;
        }
    }
    $school = LegalDocumentVersion::query()->where('type', 'school_consent')->firstOrFail();
    $school->effective_date = now('Asia/Jakarta')->subDay()->toDateString();
    $school->save();
    $school->publish($actor);
    if (VerifySchoolConsent::sopHash() !== hash_file('sha256', base_path('SOP-PERSETUJUAN-DATA-ANAK-DAN-PENGUNDURAN-DIRI.md'))) {
        throw new RuntimeException('Published school SOP identity did not match historical content');
    }
    $document->publish($actor);
    if ($db->table('participant_consents')->whereNotNull('legal_document_version_id')->count() !== 1
        || $db->table('admin_audits')->where('action', 'legal_document.published')->where('subject_id', $document->id)->count() !== 1) {
        throw new RuntimeException('Historical matching or audit failed');
    }
    $participant = new User;
    $participant->forceFill(['id' => 1]);
    $legal = new ApplicableLegalDocuments;
    if ($legal->missing($participant)['privacy'] || LegalDocumentVersion::current('privacy')?->id !== $document->id) {
        throw new RuntimeException('Matching historical acceptance was not recognized');
    }
    $participant->forceFill(['id' => 2]);
    if (! $legal->missing($participant)['privacy']) {
        throw new RuntimeException('Unmatched historical acceptance was incorrectly accepted');
    }
    $db->table('participant_consents')->insert(['user_id' => 4, 'privacy_policy_version' => '1.0', 'content_sha256' => hash('sha256', $content)]);
    $participant->forceFill(['id' => 4]);
    if ($legal->missing($participant)['privacy']) {
        throw new RuntimeException('Unlinked matching historical acceptance was not recognized');
    }
    $future = LegalDocumentVersion::create(['type' => 'privacy', 'title' => 'Future', 'version' => '2.0',
        'content' => 'Future text', 'effective_date' => now('Asia/Jakarta')->addDay()->toDateString()]);
    $future->publish($actor);
    if (LegalDocumentVersion::current('privacy')?->id !== $document->id || $legal->missing($participant)['privacy']) {
        throw new RuntimeException('Future legal document became effective early');
    }
    $view = (new LegalDocument)->present('privacy', $document->content, $document->version, $document->effective_date->toDateString(), true);
    if (! $view['approved'] || $view['version'] !== $document->version || $view['sha256'] !== hash('sha256', $content)) {
        throw new RuntimeException('Published legal presentation failed');
    }
    $draft->refresh()->publish($actor);
    $input = ['name' => 'Test User', 'email' => 'isolated@example.test', 'password' => 'Password123!',
        'password_confirmation' => 'Password123!', 'privacy_consent' => true, 'terms_consent' => true,
        'privacy_document_id' => $document->id, 'terms_document_id' => $draft->id];
    try {
        app(CreateNewUser::class)->create($input);
        throw new RuntimeException('Closed registration created an account');
    } catch (HttpException $e) {
        if ($e->getStatusCode() !== 404) {
            throw $e;
        }
    }
    AccountRegistrationSetting::setOpen($actor, true);
    $db->statement("SELECT setval(pg_get_serial_sequence('users', 'id'), 1)");
    $rules = (new StartOauthRegistrationRequest)->rules();
    if (validator($input, $rules)->fails() || ! validator($input + [], array_merge($rules, ['privacy_document_id' => ['in:0']]))->fails()) {
        throw new RuntimeException('OAuth legal consent validation failed');
    }
    $created = app(CreateNewUser::class)->create($input);
    if (! $db->table('participant_consents')->where('user_id', $created->id)->where('legal_document_version_id', $document->id)->exists()
        || ! $db->table('terms_acceptances')->where('user_id', $created->id)->where('legal_document_version_id', $draft->id)->exists()) {
        throw new RuntimeException('Registration did not record legal document IDs');
    }
    AccountRegistrationSetting::setOpen($actor, false);
    $event = new Event(['slug' => 'test-event', 'year' => 2028, 'status' => 'published', 'published_at' => now()->subDay(), 'end_at' => now()->addDay()]);
    $competition = new Competition(['status' => 'published', 'registration_enabled' => true, 'registration_type' => 'individual',
        'registration_opens_at' => now()->subDay(), 'registration_closes_at' => now()->addDay(), 'quota_policy' => 'unlimited',
        'eligibility_configured' => true, 'eligible_school_levels' => ['sma'], 'duplicate_registration_policy' => 'allowed',
        'registration_requirements_confirmed' => true]);
    $competition->setRelation('event', $event);
    $competition->setRelation('requirements', collect());
    $availability = app(RegistrationAvailability::class);
    if (! $availability->forCompetition($competition)['available']) {
        throw new RuntimeException('Competition availability depended on account registration or services');
    }
    $competition->registration_enabled = false;
    if ($availability->forCompetition($competition)['available']) {
        throw new RuntimeException('Inactive competition registration was available');
    }
    $db->statement('SAVEPOINT immutable_test');
    try {
        $db->table('legal_document_versions')->where('id', $document->id)->update(['content' => 'changed']);
        throw new RuntimeException('Published content was mutable');
    } catch (QueryException $e) {
        $db->statement('ROLLBACK TO SAVEPOINT immutable_test');
    }
    $db->statement('SAVEPOINT immutable_delete');
    try {
        $db->table('legal_document_versions')->where('id', $document->id)->delete();
        throw new RuntimeException('Published document was deleted');
    } catch (QueryException $e) {
        $db->statement('ROLLBACK TO SAVEPOINT immutable_delete');
    }
    echo "Legal migration, authorization, historical matching, audit and immutability passed\n";
} finally {
    $db->rollBack();
}
