<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('events', function (Blueprint $table): void {
            $table->boolean('registration_privacy_approved')->default(false);
        });

        Schema::table('competitions', function (Blueprint $table): void {
            $table->unsignedInteger('registration_fee_idr')->default(0);
            $table->string('quota_policy', 16)->default('unconfigured');
            $table->boolean('team_size_configured')->default(false);
            $table->boolean('minimum_members_configured')->default(false);
            $table->boolean('eligibility_configured')->default(false);
            $table->jsonb('eligible_school_levels')->default(DB::raw("'[]'::jsonb"));
            $table->string('duplicate_registration_policy', 40)->default('unconfigured');
            $table->boolean('registration_requirements_confirmed')->default(false);
            $table->boolean('maximum_members_includes_leader')->nullable();
            $table->smallInteger('substitute_limit')->nullable();
            $table->boolean('substitutes_required')->nullable();
            $table->boolean('substitute_documents_required')->nullable();
            $table->boolean('teacher_advisor_required')->default(false);
            $table->boolean('game_id_required')->default(false);
            $table->boolean('server_zone_id_required')->nullable();
            $table->boolean('instrument_roles_required')->default(false);
            $table->timestampTz('revision_deadline_at')->nullable();
            $table->smallInteger('finalist_limit')->nullable();
            $table->boolean('finalist_selection_enabled')->default(false);
            $table->boolean('registration_enabled')->default(false);
        });

        DB::statement("ALTER TABLE competitions ADD CONSTRAINT competitions_quota_policy_check CHECK (quota_policy IN ('unconfigured', 'unlimited', 'finite'))");
        DB::statement("ALTER TABLE competitions ADD CONSTRAINT competitions_eligible_school_levels_check CHECK (jsonb_typeof(eligible_school_levels) = 'array')");
        DB::statement("ALTER TABLE competitions ADD CONSTRAINT competitions_duplicate_registration_policy_check CHECK (duplicate_registration_policy IN ('unconfigured', 'one_per_account_per_competition', 'multiple_per_account_per_competition'))");
        DB::statement("ALTER TABLE competitions ADD CONSTRAINT competitions_quota_policy_value_check CHECK ((quota_policy = 'unlimited' AND quota IS NULL) OR (quota_policy = 'finite' AND quota IS NOT NULL) OR quota_policy = 'unconfigured')");
        DB::statement('ALTER TABLE competitions ADD CONSTRAINT competitions_fee_nonnegative_check CHECK (registration_fee_idr >= 0)');
        DB::statement('ALTER TABLE competitions ADD CONSTRAINT competitions_substitute_limit_check CHECK (substitute_limit IS NULL OR substitute_limit >= 0)');
        DB::statement('ALTER TABLE competitions ADD CONSTRAINT competitions_finalist_limit_check CHECK (finalist_limit IS NULL OR finalist_limit > 0)');
        DB::statement('ALTER TABLE competitions ADD CONSTRAINT competitions_finalist_limit_maximum_check CHECK (finalist_limit IS NULL OR finalist_limit <= 10)');
        DB::statement('CREATE INDEX competitions_registration_enabled_index ON competitions (registration_enabled, quota_policy)');

        Schema::table('registrations', function (Blueprint $table): void {
            $table->string('school_name', 255)->nullable();
            $table->string('province', 120)->nullable();
            $table->string('regency_city', 120)->nullable();
        });

        Schema::table('registration_members', function (Blueprint $table): void {
            $table->string('nisn', 64)->nullable();
            $table->string('nip', 64)->nullable();
            $table->string('game_id', 100)->nullable();
            $table->string('game_server_id', 100)->nullable();
            $table->jsonb('instrument_roles')->nullable();
        });

        DB::statement('ALTER TABLE registration_members DROP CONSTRAINT registration_members_role_check');
        DB::statement("ALTER TABLE registration_members ADD CONSTRAINT registration_members_role_check CHECK (member_role IN ('leader', 'member', 'substitute', 'advisor'))");
        DB::statement("CREATE UNIQUE INDEX registration_members_one_advisor_unique ON registration_members (registration_id) WHERE member_role = 'advisor'");
        DB::statement("ALTER TABLE registration_members ADD CONSTRAINT registration_members_instrument_roles_check CHECK (instrument_roles IS NULL OR jsonb_typeof(instrument_roles) = 'array')");
        DB::statement('ALTER TABLE registration_members DROP CONSTRAINT registration_members_school_level_check');
        DB::statement("ALTER TABLE registration_members ADD CONSTRAINT registration_members_school_level_check CHECK (school_level IS NULL OR school_level IN ('smp', 'sma', 'smk', 'ma', 'sederajat'))");
        DB::statement('ALTER TABLE registration_members ALTER COLUMN school_level TYPE varchar(16)');

        DB::statement('ALTER TABLE competition_requirements DROP CONSTRAINT competition_requirements_scope_check');
        DB::statement("ALTER TABLE competition_requirements ADD CONSTRAINT competition_requirements_scope_check CHECK (applies_to IN ('registration', 'member', 'participant', 'advisor', 'substitute'))");

        Schema::create('registration_status_histories', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('registration_id')->constrained()->restrictOnDelete();
            $table->string('from_status', 24)->nullable();
            $table->string('to_status', 24);
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->text('participant_visible_note')->nullable();
            $table->timestampTz('created_at')->useCurrent();

            $table->index(['registration_id', 'created_at']);
        });

        DB::statement("ALTER TABLE registration_status_histories ADD CONSTRAINT registration_status_histories_from_status_check CHECK (from_status IS NULL OR from_status IN ('draft', 'submitted', 'revision_required', 'approved', 'rejected', 'withdrawn'))");
        DB::statement("ALTER TABLE registration_status_histories ADD CONSTRAINT registration_status_histories_to_status_check CHECK (to_status IN ('draft', 'submitted', 'revision_required', 'approved', 'rejected', 'withdrawn'))");
    }

    public function down(): void
    {
        DB::statement("DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM registration_members WHERE member_role NOT IN ('leader', 'member') OR school_level NOT IN ('smp', 'sma', 'smk'))
                OR EXISTS (SELECT 1 FROM competition_requirements WHERE applies_to NOT IN ('registration', 'member'))
            THEN RAISE EXCEPTION 'Cannot roll back Phase 9.2.1 while new roster roles, school levels, or requirement scopes are in use.';
            END IF;
        END $$");
        Schema::dropIfExists('registration_status_histories');

        Schema::table('events', function (Blueprint $table): void {
            $table->dropColumn('registration_privacy_approved');
        });

        DB::statement('ALTER TABLE competition_requirements DROP CONSTRAINT IF EXISTS competition_requirements_scope_check');
        DB::statement("ALTER TABLE competition_requirements ADD CONSTRAINT competition_requirements_scope_check CHECK (applies_to IN ('registration', 'member'))");

        DB::statement('DROP INDEX IF EXISTS registration_members_one_advisor_unique');
        DB::statement('ALTER TABLE registration_members DROP CONSTRAINT IF EXISTS registration_members_instrument_roles_check');
        DB::statement('ALTER TABLE registration_members DROP CONSTRAINT IF EXISTS registration_members_role_check');
        DB::statement("ALTER TABLE registration_members ADD CONSTRAINT registration_members_role_check CHECK (member_role IN ('leader', 'member'))");
        DB::statement('ALTER TABLE registration_members DROP CONSTRAINT IF EXISTS registration_members_school_level_check');
        DB::statement("DO $$ BEGIN IF EXISTS (SELECT 1 FROM registration_members WHERE school_level = 'sederajat') THEN RAISE EXCEPTION 'Cannot roll back while sederajat school levels exist.'; END IF; END $$");
        DB::statement('ALTER TABLE registration_members ALTER COLUMN school_level TYPE varchar(8)');
        DB::statement("ALTER TABLE registration_members ADD CONSTRAINT registration_members_school_level_check CHECK (school_level IS NULL OR school_level IN ('smp', 'sma', 'smk'))");
        Schema::table('registration_members', function (Blueprint $table): void {
            $table->dropColumn(['nisn', 'nip', 'game_id', 'game_server_id', 'instrument_roles']);
        });

        Schema::table('registrations', function (Blueprint $table): void {
            $table->dropColumn(['school_name', 'province', 'regency_city']);
        });

        DB::statement('DROP INDEX IF EXISTS competitions_registration_enabled_index');
        DB::statement('ALTER TABLE competitions DROP CONSTRAINT IF EXISTS competitions_quota_policy_check');
        DB::statement('ALTER TABLE competitions DROP CONSTRAINT IF EXISTS competitions_eligible_school_levels_check');
        DB::statement('ALTER TABLE competitions DROP CONSTRAINT IF EXISTS competitions_duplicate_registration_policy_check');
        DB::statement('ALTER TABLE competitions DROP CONSTRAINT IF EXISTS competitions_quota_policy_value_check');
        DB::statement('ALTER TABLE competitions DROP CONSTRAINT IF EXISTS competitions_fee_nonnegative_check');
        DB::statement('ALTER TABLE competitions DROP CONSTRAINT IF EXISTS competitions_substitute_limit_check');
        DB::statement('ALTER TABLE competitions DROP CONSTRAINT IF EXISTS competitions_finalist_limit_check');
        DB::statement('ALTER TABLE competitions DROP CONSTRAINT IF EXISTS competitions_finalist_limit_maximum_check');
        Schema::table('competitions', function (Blueprint $table): void {
            $table->dropColumn([
                'registration_fee_idr', 'quota_policy', 'team_size_configured', 'maximum_members_includes_leader',
                'minimum_members_configured', 'eligibility_configured', 'duplicate_registration_policy', 'registration_requirements_confirmed',
                'eligible_school_levels',
                'substitute_limit', 'substitutes_required', 'substitute_documents_required', 'teacher_advisor_required', 'game_id_required', 'server_zone_id_required',
                'instrument_roles_required', 'revision_deadline_at', 'finalist_limit', 'finalist_selection_enabled', 'registration_enabled',
            ]);
        });
    }
};
