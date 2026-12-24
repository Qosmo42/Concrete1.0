<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('registrations', function (Blueprint $table): void {
            $table->timestampTz('school_consent_declared_at')->nullable();
            $table->foreignId('school_consent_declared_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->char('school_consent_sop_sha256', 64)->nullable();
            $table->timestampTz('processing_restricted_at')->nullable();
        });
        DB::statement('ALTER TABLE registrations ADD CONSTRAINT registrations_school_consent_declaration_check CHECK ((school_consent_declared_at IS NULL AND school_consent_declared_by IS NULL AND school_consent_sop_sha256 IS NULL) OR (school_consent_declared_at IS NOT NULL AND school_consent_declared_by IS NOT NULL AND school_consent_sop_sha256 IS NOT NULL))');
        DB::statement('ALTER TABLE registrations DROP CONSTRAINT registrations_submitted_at_check');
        DB::statement("ALTER TABLE registrations ADD CONSTRAINT registrations_submitted_at_check CHECK (status IN ('draft', 'withdrawn') OR submitted_at IS NOT NULL)");

        Schema::create('school_consent_verifications', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('registration_id')->unique()->constrained()->restrictOnDelete();
            $table->foreignId('delegation_document_id')->constrained('registration_documents')->restrictOnDelete();
            $table->char('delegation_sha256', 64);
            $table->char('roster_sha256', 64);
            $table->string('status', 24);
            $table->boolean('schools_covered');
            $table->boolean('guardian_evidence_at_school');
            $table->boolean('adult_self_consent_checked');
            $table->boolean('privacy_information_provided');
            $table->foreignId('verified_by')->constrained('users')->restrictOnDelete();
            $table->timestampTz('verified_at');
            $table->string('clarification_reference', 255)->nullable();
            $table->timestampsTz();
        });
        DB::statement("ALTER TABLE school_consent_verifications ADD CONSTRAINT school_consent_verifications_status_check CHECK (status IN ('verified', 'clarification_required', 'rejected'))");

        Schema::create('registration_withdrawals', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('registration_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('member_id')->nullable();
            $table->string('scope', 16);
            $table->string('status', 24);
            $table->string('channel_reference', 255);
            $table->timestampTz('requested_at');
            $table->foreignId('verified_by')->constrained('users')->restrictOnDelete();
            $table->timestampTz('verified_at');
            $table->foreignId('decided_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestampTz('decided_at')->nullable();
            $table->string('decision_reference', 255)->nullable();
            $table->string('response_reference', 255)->nullable();
            $table->timestampsTz();
            $table->index(['registration_id', 'scope', 'status']);
        });
        DB::statement("ALTER TABLE registration_withdrawals ADD CONSTRAINT registration_withdrawals_scope_check CHECK (scope IN ('team', 'individual'))");
        DB::statement("ALTER TABLE registration_withdrawals ADD CONSTRAINT registration_withdrawals_status_check CHECK (status IN ('confirmed', 'roster_review_required', 'rejected'))");
        DB::statement("ALTER TABLE registration_withdrawals ADD CONSTRAINT registration_withdrawals_member_scope_check CHECK ((scope = 'team' AND member_id IS NULL) OR (scope = 'individual' AND member_id IS NOT NULL))");
    }

    public function down(): void
    {
        throw new RuntimeException('Consent and withdrawal evidence needs a reviewed data-preserving rollback.');
    }
};
