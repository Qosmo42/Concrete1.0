<?php

namespace Tests\MySql;

use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

final class MySqlSmokeTest extends MySqlTestCase
{
    use DatabaseTransactions;

    public function test_isolated_base_supports_laravel_http_requests(): void
    {
        $this->get('/up')->assertOk();
    }

    public function test_every_configured_connection_has_the_verified_mysql_identity(): void
    {
        $settings = Isolation::settings();
        $this->assertTrue($this->app->environment('testing'));
        $this->assertSame([], config('database.redis'));

        foreach (config('database.connections') as $name => $connection) {
            $expected = Isolation::connection($settings);
            $this->assertTrue(hash_equals($expected['password'], $connection['password']), $name);
            unset($expected['password'], $connection['password']);
            $this->assertSame($expected, $connection, $name);
            Isolation::verifyServer(DB::connection($name)->getPdo(), $settings);
            $this->assertSame($settings['schema'], DB::connection($name)->getDatabaseName());
        }
    }

    public function test_migrations_enforce_unsigned_domain_keys_uuid_defaults_and_unique_constraints(): void
    {
        foreach (['program_members' => ['id', 'user_id', 'program_id'],
            'reward_claims' => ['id', 'program_member_id', 'reward_id'],
            'point_transactions' => ['id', 'program_member_id', 'reward_claim_id'],
            'account_invitations' => ['id', 'user_id', 'program_member_id'],
            'otp_challenges' => ['id', 'account_invitation_id'],
            'outbound_messages' => ['id', 'user_id'],
            'privacy_requests' => ['id', 'program_member_id'],
            'issued_vouchers' => ['id', 'reward_claim_id']] as $table => $columns) {
            $types = DB::table('information_schema.columns')->where('table_schema', Isolation::settings()['schema'])
                ->where('table_name', $table)->selectRaw('COLUMN_TYPE AS field_type, COLUMN_NAME AS field_name')
                ->pluck('field_type', 'field_name');
            foreach ($columns as $column) {
                $this->assertSame('bigint unsigned', $types[$column], $table.'.'.$column);
            }
        }

        $id = DB::table('programs')->insertGetId(['name' => 'MySQL smoke', 'timezone' => 'Asia/Jakarta']);
        $record = DB::table('programs')->find($id);
        $this->assertMatchesRegularExpression('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D', $record->public_id);
        $this->assertTrue(Schema::hasIndex('programs', ['public_id'], 'unique'));
        $this->expectException(QueryException::class);
        DB::table('programs')->insert(['name' => 'Duplicate', 'timezone' => 'UTC', 'public_id' => $record->public_id]);
    }

    public function test_mysql_rejects_orphaned_domain_foreign_keys(): void
    {
        $this->expectException(QueryException::class);
        DB::table('program_members')->insert([
            'user_id' => PHP_INT_MAX, 'program_id' => PHP_INT_MAX,
            'start_date' => '2026-11-01', 'end_date' => '2027-01-29', 'status' => 'active',
        ]);
    }

    public function test_new_public_resources_and_role_and_phone_constraints_are_enforced(): void
    {
        $schema = Isolation::settings()['schema'];
        foreach (['point_rules', 'account_invitations', 'otp_challenges', 'outbound_messages', 'privacy_requests'] as $table) {
            $column = DB::table('information_schema.columns')->where('table_schema', $schema)->where('table_name', $table)
                ->where('column_name', 'public_id')->selectRaw('IS_NULLABLE AS nullable_value')->first();
            $this->assertSame('NO', $column->nullable_value);
            $this->assertTrue(Schema::hasIndex($table, ['public_id'], 'unique'));
        }
        $role = DB::table('information_schema.columns')->where('table_schema', $schema)->where('table_name', 'users')
            ->where('column_name', 'role')->selectRaw('COLUMN_TYPE AS field_type')->first();
        $this->assertSame("enum('member','operational_admin')", $role->field_type);
        $this->assertTrue(Schema::hasIndex('users', ['phone_e164'], 'unique'));
    }
}
