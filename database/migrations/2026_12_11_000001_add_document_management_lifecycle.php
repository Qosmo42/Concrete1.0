<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('competition_requirements', function (Blueprint $table): void {
            $table->string('group_key', 80)->nullable()->index();
            $table->string('group_option', 40)->nullable();
            $table->string('group_part', 40)->nullable();
        });
        DB::statement('ALTER TABLE competition_requirements ADD CONSTRAINT competition_requirements_group_fields_check CHECK ((group_key IS NULL AND group_option IS NULL AND group_part IS NULL) OR (group_key IS NOT NULL AND group_option IS NOT NULL AND group_part IS NOT NULL))');
        DB::statement("ALTER TABLE competition_requirements ADD CONSTRAINT competition_requirements_group_option_check CHECK (group_option IS NULL OR (group_option = 'combined' AND group_part = 'combined') OR (group_option = 'separate' AND group_part IN ('pact', 'ai_usage_log')))");
        DB::statement('CREATE UNIQUE INDEX competition_requirements_group_part_unique ON competition_requirements (competition_id, group_key, group_option, group_part) WHERE group_key IS NOT NULL');

        Schema::table('registration_documents', function (Blueprint $table): void {
            $table->char('sha256', 64)->nullable();
            $table->string('upload_status', 24)->default('uploaded');
            $table->string('security_status', 24)->default('unavailable');
            $table->string('review_status', 24)->default('pending');
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestampTz('security_checked_at')->nullable();
            $table->timestampTz('reviewed_at')->nullable();
            $table->text('review_notes')->nullable();
            $table->timestampTz('uploaded_at')->nullable();
            $table->timestampTz('removed_at')->nullable();
            $table->index(['registration_id', 'security_status', 'review_status']);
        });
        DB::statement("ALTER TABLE registration_documents ADD CONSTRAINT registration_documents_upload_status_check CHECK (upload_status IN ('uploaded', 'failed', 'removed'))");
        DB::statement("ALTER TABLE registration_documents ADD CONSTRAINT registration_documents_security_status_check CHECK (security_status IN ('pending', 'unavailable', 'failed', 'clean', 'quarantined'))");
        DB::statement("ALTER TABLE registration_documents ADD CONSTRAINT registration_documents_review_status_check CHECK (review_status IN ('pending', 'accepted', 'rejected'))");
        DB::statement("ALTER TABLE registration_documents ADD CONSTRAINT registration_documents_review_pair_check CHECK ((review_status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR (review_status IN ('accepted', 'rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))");
        DB::statement("ALTER TABLE registration_documents ADD CONSTRAINT registration_documents_sha256_check CHECK (sha256 IS NULL OR sha256 ~ '^[a-f0-9]{64}$')");

        Schema::create('registration_document_versions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('registration_document_id')->constrained('registration_documents')->restrictOnDelete();
            $table->foreignId('replaced_by_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->char('sha256', 64)->nullable();
            $table->string('mime_type', 127);
            $table->unsignedBigInteger('file_size');
            $table->timestampTz('replaced_at');
            $table->index(['registration_document_id', 'replaced_at']);
        });

        Schema::create('registration_upload_sessions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignId('registration_id')->constrained()->restrictOnDelete();
            $table->foreignId('competition_id')->constrained()->restrictOnDelete();
            $table->foreignId('competition_requirement_id')->constrained()->restrictOnDelete();
            $table->foreignId('registration_member_id')->nullable()->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->string('original_filename', 255);
            $table->unsignedBigInteger('expected_size');
            $table->char('expected_sha256', 64)->nullable();
            $table->unsignedInteger('chunk_size');
            $table->unsignedSmallInteger('expected_chunks');
            $table->string('status', 24)->default('initiated');
            $table->timestampTz('expires_at');
            $table->timestampTz('completed_at')->nullable();
            $table->timestampsTz();
            $table->index(['user_id', 'status', 'expires_at']);
            $table->index(['registration_id', 'status']);
        });
        DB::statement("ALTER TABLE registration_upload_sessions ADD CONSTRAINT registration_upload_sessions_status_check CHECK (status IN ('initiated', 'uploading', 'finalizing', 'completed', 'cancelled', 'expired', 'failed'))");
        DB::statement('ALTER TABLE registration_upload_sessions ADD CONSTRAINT registration_upload_sessions_size_check CHECK (expected_size > 0 AND chunk_size > 0 AND expected_chunks > 0)');
        DB::statement("ALTER TABLE registration_upload_sessions ADD CONSTRAINT registration_upload_sessions_sha_check CHECK (expected_sha256 IS NULL OR expected_sha256 ~ '^[a-f0-9]{64}$')");
        DB::statement('ALTER TABLE registration_upload_sessions ADD CONSTRAINT upload_sessions_registration_competition_fk FOREIGN KEY (registration_id, competition_id) REFERENCES registrations (id, competition_id) ON DELETE RESTRICT');
        DB::statement('ALTER TABLE registration_upload_sessions ADD CONSTRAINT upload_sessions_requirement_competition_fk FOREIGN KEY (competition_requirement_id, competition_id) REFERENCES competition_requirements (id, competition_id) ON DELETE RESTRICT');
        DB::statement('ALTER TABLE registration_upload_sessions ADD CONSTRAINT upload_sessions_member_registration_fk FOREIGN KEY (registration_member_id, registration_id) REFERENCES registration_members (id, registration_id) ON DELETE RESTRICT');

        Schema::create('registration_upload_chunks', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('upload_session_id')->constrained('registration_upload_sessions')->cascadeOnDelete();
            $table->unsignedSmallInteger('chunk_index');
            $table->char('sha256', 64);
            $table->unsignedInteger('byte_size');
            $table->string('storage_path', 500);
            $table->timestampTz('created_at')->useCurrent();
            $table->unique(['upload_session_id', 'chunk_index']);
        });
        DB::statement("ALTER TABLE registration_upload_chunks ADD CONSTRAINT registration_upload_chunks_sha_check CHECK (sha256 ~ '^[a-f0-9]{64}$')");
        DB::statement('ALTER TABLE registration_upload_chunks ADD CONSTRAINT registration_upload_chunks_size_check CHECK (byte_size > 0)');
    }

    public function down(): void
    {
        Schema::dropIfExists('registration_upload_chunks');
        Schema::dropIfExists('registration_upload_sessions');
        Schema::dropIfExists('registration_document_versions');
        foreach ([
            'registration_documents_review_pair_check',
            'registration_documents_upload_status_check',
            'registration_documents_security_status_check',
            'registration_documents_review_status_check',
            'registration_documents_sha256_check',
        ] as $constraint) {
            DB::statement('ALTER TABLE registration_documents DROP CONSTRAINT IF EXISTS '.$constraint);
        }
        Schema::table('registration_documents', function (Blueprint $table): void {
            $table->dropIndex(['registration_id', 'security_status', 'review_status']);
            $table->dropConstrainedForeignId('reviewed_by');
            $table->dropColumn(['sha256', 'upload_status', 'security_status', 'review_status', 'security_checked_at', 'reviewed_at', 'review_notes', 'uploaded_at', 'removed_at']);
        });
        DB::statement('ALTER TABLE competition_requirements DROP CONSTRAINT IF EXISTS competition_requirements_group_fields_check');
        DB::statement('ALTER TABLE competition_requirements DROP CONSTRAINT IF EXISTS competition_requirements_group_option_check');
        DB::statement('DROP INDEX IF EXISTS competition_requirements_group_part_unique');
        Schema::table('competition_requirements', function (Blueprint $table): void {
            $table->dropIndex(['group_key']);
            $table->dropColumn(['group_key', 'group_option', 'group_part']);
        });
    }
};
