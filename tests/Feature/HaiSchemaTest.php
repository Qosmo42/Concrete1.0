<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class HaiSchemaTest extends TestCase
{
    use RefreshDatabase;

    #[DataProvider('uniqueKeys')]
    public function test_schema_enforces_unique_keys(string $table, array $columns): void
    {
        $uniqueKeys = array_filter(Schema::getIndexes($table), fn (array $index) => $index['unique']);

        $this->assertContains($columns, array_column($uniqueKeys, 'columns'));
    }

    public static function uniqueKeys(): array
    {
        return [
            'daily check-in' => ['daily_checkins', ['program_member_id', 'checkin_date']],
            'daily weight' => ['weight_entries', ['program_member_id', 'measured_on']],
            'mission assignment' => ['mission_assignments', ['mission_id', 'program_member_id']],
            'submission revision' => ['mission_submissions', ['mission_assignment_id', 'version']],
            'ledger event' => ['point_transactions', ['idempotency_key']],
            'reward claim retry' => ['reward_claims', ['program_member_id', 'idempotency_key']],
            'voucher code' => ['issued_vouchers', ['code']],
            'referral code' => ['program_members', ['referral_code']],
            'duplicate invite' => ['referral_invites', ['referrer_program_member_id', 'candidate_contact_hash']],
        ];
    }

    public function test_evidence_ledger_and_referral_foreign_keys_reference_the_correct_parents(): void
    {
        $relations = [
            'program_members' => ['user_id' => 'users', 'program_id' => 'programs'],
            'daily_checkins' => ['program_member_id' => 'program_members'],
            'mission_assignments' => ['mission_id' => 'missions', 'program_member_id' => 'program_members'],
            'mission_submissions' => ['mission_assignment_id' => 'mission_assignments'],
            'submission_assets' => ['submission_id' => 'mission_submissions'],
            'submission_reviews' => ['submission_id' => 'mission_submissions', 'reviewer_id' => 'users'],
            'point_transactions' => ['program_member_id' => 'program_members', 'point_rule_id' => 'point_rules', 'reward_claim_id' => 'reward_claims', 'reversal_of_id' => 'point_transactions'],
            'referral_events' => ['referral_invite_id' => 'referral_invites', 'actor_id' => 'users'],
        ];

        foreach ($relations as $table => $parents) {
            $actual = [];

            foreach (Schema::getForeignKeys($table) as $foreignKey) {
                $actual[$foreignKey['columns'][0]] = $foreignKey['foreign_table'];
            }

            $this->assertEquals($parents, $actual, $table);
        }
    }
}
