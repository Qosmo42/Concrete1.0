<?php

require dirname(__DIR__, 2).'/vendor/autoload.php';

use App\Models\ProgramMember;
use Illuminate\Support\Facades\DB;
use Tests\Browser\Application;

Application::boot();
if (getenv('HAI_E2E_NO_PROGRAM') === '1') {
    $registration = DB::table('kol_registrations')->sole();
    if (DB::table('program_members')->exists() || DB::table('point_transactions')->exists()
        || (float) $registration->initial_weight_kg !== 63.25 || (float) $registration->initial_height_cm !== 167.50) {
        throw new RuntimeException('E2E unenrolled baseline persistence failed.');
    }
    echo json_encode(['status' => 'active', 'enrolled' => false, 'onboarding_count' => 0, 'exact_measurements' => true], JSON_THROW_ON_ERROR);
    exit(0);
}
$member = ProgramMember::query()->whereNotNull('self_registered_at')
    ->whereHas('user', fn ($query) => $query->where('email', 'kol-e2e@example.test'))->sole();
$onboarding = DB::table('point_transactions')->where('idempotency_key', 'onboarding:user:'.$member->user_id)->count();
$audit = json_encode(DB::table('audit_logs')->get(), JSON_THROW_ON_ERROR);
if ($member->status !== 'active' || $member->joined_at === null || $onboarding !== 1
    || $member->initial_weight_kg !== '63.25' || $member->initial_height_cm !== '167.50'
    || str_contains($audit, '63.25') || str_contains($audit, '167.50')) {
    throw new RuntimeException('E2E persistence or privacy assertion failed.');
}
echo json_encode(['status' => $member->status, 'joined' => true, 'onboarding_count' => $onboarding,
    'exact_measurements' => true, 'audit_excludes_measurements' => true], JSON_THROW_ON_ERROR);
