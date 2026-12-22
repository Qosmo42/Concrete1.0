<?php

namespace Database\Seeders;

use App\Models\Program;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class LocalKolPreviewSeeder extends Seeder
{
    public function run(): void
    {
        $this->call(OperationalAdminSeeder::class);

        DB::transaction(function (): void {
            $accounts = User::query()->whereEmailIgnoringCase('kol@haiplus.com')->get();
            if ($accounts->isNotEmpty()) {
                if ($accounts->count() !== 1 || $accounts->first()->role !== User::MEMBER
                    || $accounts->first()->status !== 'active' || ! $accounts->first()->programMemberships()->accessible()->exists()) {
                    throw new RuntimeException('Existing KOL account preserved; preview cannot change its credentials, role or status.');
                }

                return;
            }

            $password = getenv('HAI_LOCAL_KOL_PASSWORD');
            if (! is_string($password) || strlen($password) < 12 || strlen($password) > 72
                || ! preg_match('/[A-Z]/', $password) || ! preg_match('/[a-z]/', $password) || ! preg_match('/[0-9]/', $password)) {
                throw new RuntimeException('Set HAI_LOCAL_KOL_PASSWORD to 12–72 bytes with uppercase, lowercase and a number.');
            }
            $gender = getenv('HAI_LOCAL_KOL_GENDER');
            if (! in_array($gender, ['male', 'female'], true)) {
                throw new RuntimeException('Set HAI_LOCAL_KOL_GENDER to male or female.');
            }

            $program = Program::query()->where('name', 'DEMO LOKAL HAI+ - Preview KOL')->first();
            if (! $program) {
                $program = new Program;
                $program->forceFill(['public_id' => (string) Str::uuid(), 'name' => 'DEMO LOKAL HAI+ - Preview KOL', 'timezone' => 'Asia/Jakarta'])->save();
                $program->refresh();
            }

            $member = new User;
            $member->forceFill(['public_id' => (string) Str::uuid(), 'name' => 'KOL Demo Lokal HAI+',
                'email' => 'kol@haiplus.com', 'password' => $password, 'role' => User::MEMBER, 'status' => 'active',
                'gender' => $gender])->save();
            $start = CarbonImmutable::today($program->timezone);
            $member->programMemberships()->create(['program_id' => $program->id, 'start_date' => $start->toDateString(),
                'end_date' => $start->addDays($program->duration_days - 1)->toDateString(), 'status' => 'active'])
                ->forceFill(['joined_at' => now()])->save();
        });
    }
}
