<?php

require dirname(__DIR__, 2).'/vendor/autoload.php';

use App\Models\User;
use Database\Seeders\PhaseOneDemoSeeder;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\Browser\Application;

$app = Application::boot();
$demo = in_array('--demo', $argv, true);
$populated = in_array('--populated', $argv, true);
if (Schema::hasTable('migrations')) {
    throw new RuntimeException('E2E preparation refuses an existing database.');
}
$status = $app->make(Kernel::class)->call('migrate', ['--force' => true, '--no-interaction' => true]);
if ($status !== 0) {
    throw new RuntimeException('E2E migration failed.');
}
User::factory()->create(['name' => $demo ? 'DEMO Lokal Admin' : 'E2E Operational Admin', 'email' => $demo ? 'demo-ops@example.test' : 'ops-e2e@example.test', 'password' => $demo ? (string) getenv('HAI_DEMO_PASSWORD') : 'SyntheticPassword123',
    'role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
DB::table('programs')->insert(['public_id' => '11111111-1111-4111-8111-111111111111', 'name' => 'HAI+ E2E local program', 'timezone' => 'Asia/Jakarta', 'status' => 'active']);
if ($demo || $populated) {
    config(['hai.demo_password' => getenv('HAI_DEMO_PASSWORD')]);
    $app->make(PhaseOneDemoSeeder::class)->run();
}
echo json_encode(['isolated' => true, 'sql_connections' => count(config('database.connections')), 'program' => DB::table('programs')->value('public_id'),
    'start_date' => now('Asia/Jakarta')->toDateString(), 'end_date' => now('Asia/Jakarta')->addDays(89)->toDateString(),
    'expires_at' => now()->addHours(6)->toIso8601String()], JSON_THROW_ON_ERROR);
