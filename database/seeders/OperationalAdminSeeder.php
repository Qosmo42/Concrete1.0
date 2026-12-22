<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use RuntimeException;

class OperationalAdminSeeder extends Seeder
{
    public function run(): void
    {
        if (app()->configurationIsCached() || ! app()->environment(['local', 'testing'])) {
            throw new RuntimeException('Operational Admin bootstrap requires local or isolated testing configuration.');
        }

        $connection = DB::connection();
        if (app()->environment('testing')) {
            if ($connection->getDriverName() !== 'sqlite' || $connection->getConfig('database') !== ':memory:' || $connection->getConfig('url')) {
                throw new RuntimeException('Operational Admin tests require SQLite memory.');
            }
            foreach ($connection->select('PRAGMA database_list') as $database) {
                if ($database->file !== '') {
                    throw new RuntimeException('Operational Admin tests cannot use persisted data.');
                }
            }
        } elseif ($connection->getDriverName() !== 'mysql'
            || ! in_array($connection->getConfig('host'), ['localhost', '127.0.0.1', '::1'], true)
            || $connection->getConfig('database') !== 'hai_plus'
            || $connection->selectOne('select database() as name')->name !== 'hai_plus') {
            throw new RuntimeException('Operational Admin bootstrap requires the local hai_plus MySQL database.');
        }

        if (! Schema::hasColumn('users', 'auth_version')) {
            throw new RuntimeException('Apply the existing backend migrations before bootstrapping Operational Admin.');
        }

        DB::transaction(function (): void {
            $accounts = User::query()->whereEmailIgnoringCase('admin@haiplus.com')->get();
            if ($accounts->isNotEmpty()) {
                if ($accounts->count() !== 1 || $accounts->first()->role !== User::OPERATIONAL_ADMIN || $accounts->first()->status !== 'active') {
                    throw new RuntimeException('Existing account preserved. Resolve its role or status through the approved account process.');
                }

                return;
            }

            $password = getenv('HAI_LOCAL_ADMIN_PASSWORD');
            if (! is_string($password) || strlen($password) < 12 || strlen($password) > 72) {
                throw new RuntimeException('Set HAI_LOCAL_ADMIN_PASSWORD to a password between 12 and 72 bytes.');
            }
            $gender = getenv('HAI_LOCAL_ADMIN_GENDER');
            if (! in_array($gender, ['male', 'female'], true)) {
                throw new RuntimeException('Set HAI_LOCAL_ADMIN_GENDER to male or female.');
            }

            (new User)->forceFill([
                'public_id' => (string) Str::uuid(),
                'name' => 'Operational Admin HAI+',
                'email' => 'admin@haiplus.com',
                'password' => $password,
                'role' => User::OPERATIONAL_ADMIN,
                'status' => 'active',
                'gender' => $gender,
            ])->save();
        });
    }
}
