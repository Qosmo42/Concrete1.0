<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('competition_requirements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('competition_id')->constrained()->restrictOnDelete();
            $table->string('name', 160);
            $table->text('description')->nullable();
            $table->string('type', 20);
            $table->string('applies_to', 20);
            $table->boolean('is_required')->default(true);
            $table->jsonb('allowed_mime_types')->nullable();
            $table->integer('maximum_file_size_kb')->nullable();
            $table->smallInteger('sort_order')->default(0);
            $table->timestampsTz();

            $table->unique(['competition_id', 'name']);
            $table->unique(['id', 'competition_id']);
            $table->index(['competition_id', 'sort_order']);
        });

        DB::statement("ALTER TABLE competition_requirements ADD CONSTRAINT competition_requirements_type_check CHECK (type IN ('document', 'declaration', 'information'))");
        DB::statement("ALTER TABLE competition_requirements ADD CONSTRAINT competition_requirements_scope_check CHECK (applies_to IN ('registration', 'member'))");
        DB::statement('ALTER TABLE competition_requirements ADD CONSTRAINT competition_requirements_mime_array_check CHECK (allowed_mime_types IS NULL OR jsonb_typeof(allowed_mime_types) = \'array\')');
        DB::statement('ALTER TABLE competition_requirements ADD CONSTRAINT competition_requirements_file_size_check CHECK (maximum_file_size_kb IS NULL OR maximum_file_size_kb > 0)');
        DB::statement('ALTER TABLE competition_requirements ADD CONSTRAINT competition_requirements_sort_order_check CHECK (sort_order >= 0)');

        Schema::create('registrations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('competition_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->string('registration_code', 20)->unique();
            $table->string('team_name', 160)->nullable();
            $table->string('contact_email')->nullable();
            $table->string('contact_phone', 32)->nullable();
            $table->string('status', 24)->default('draft');
            $table->timestampTz('submitted_at')->nullable();
            $table->timestampTz('reviewed_at')->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->text('review_notes')->nullable();
            $table->timestampsTz();

            $table->unique(['id', 'competition_id']);
            $table->index(['user_id', 'status']);
            $table->index(['competition_id', 'status', 'submitted_at']);
            $table->index('reviewed_by');
        });

        DB::statement("ALTER TABLE registrations ADD CONSTRAINT registrations_status_check CHECK (status IN ('draft', 'submitted', 'revision_required', 'approved', 'rejected', 'withdrawn'))");
        DB::statement("ALTER TABLE registrations ADD CONSTRAINT registrations_submitted_at_check CHECK (status = 'draft' OR submitted_at IS NOT NULL)");
        DB::statement('ALTER TABLE registrations ADD CONSTRAINT registrations_review_fields_pair_check CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL))');
        DB::statement("ALTER TABLE registrations ADD CONSTRAINT registrations_review_state_check CHECK (status NOT IN ('approved', 'rejected', 'revision_required') OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))");

        Schema::create('registration_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('registration_id')->constrained()->restrictOnDelete();
            $table->string('full_name', 160);
            $table->string('school_name')->nullable();
            $table->string('school_level', 8)->nullable();
            $table->string('member_role', 20)->default('member');
            $table->smallInteger('sort_order')->default(0);
            $table->timestampsTz();

            $table->unique(['registration_id', 'sort_order']);
            $table->unique(['id', 'registration_id']);
            $table->index(['registration_id', 'member_role']);
        });

        DB::statement("ALTER TABLE registration_members ADD CONSTRAINT registration_members_role_check CHECK (member_role IN ('leader', 'member'))");
        DB::statement("ALTER TABLE registration_members ADD CONSTRAINT registration_members_school_level_check CHECK (school_level IS NULL OR school_level IN ('smp', 'sma', 'smk'))");
        DB::statement('ALTER TABLE registration_members ADD CONSTRAINT registration_members_sort_order_check CHECK (sort_order >= 0)');
        DB::statement("CREATE UNIQUE INDEX registration_members_one_leader_unique ON registration_members (registration_id) WHERE member_role = 'leader'");

        Schema::create('registration_documents', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('registration_id');
            $table->unsignedBigInteger('competition_id');
            $table->unsignedBigInteger('competition_requirement_id');
            $table->unsignedBigInteger('registration_member_id')->nullable();
            $table->string('disk', 64)->default('participant-private');
            $table->string('file_path', 500);
            $table->string('original_filename');
            $table->string('mime_type', 127);
            $table->unsignedBigInteger('file_size');
            $table->timestampsTz();

            $table->unique(['disk', 'file_path']);
            $table->index(['registration_id', 'competition_id']);
            $table->index(['competition_requirement_id', 'competition_id']);
            $table->index(['registration_member_id', 'registration_id']);
        });

        DB::statement('ALTER TABLE registration_documents ADD CONSTRAINT registration_documents_registration_competition_fk FOREIGN KEY (registration_id, competition_id) REFERENCES registrations (id, competition_id) ON DELETE RESTRICT');
        DB::statement('ALTER TABLE registration_documents ADD CONSTRAINT registration_documents_requirement_competition_fk FOREIGN KEY (competition_requirement_id, competition_id) REFERENCES competition_requirements (id, competition_id) ON DELETE RESTRICT');
        DB::statement('ALTER TABLE registration_documents ADD CONSTRAINT registration_documents_member_registration_fk FOREIGN KEY (registration_member_id, registration_id) REFERENCES registration_members (id, registration_id) ON DELETE RESTRICT');
        DB::statement('ALTER TABLE registration_documents ADD CONSTRAINT registration_documents_file_size_check CHECK (file_size > 0)');
    }

    public function down(): void
    {
        Schema::dropIfExists('registration_documents');
        Schema::dropIfExists('registration_members');
        Schema::dropIfExists('registrations');
        Schema::dropIfExists('competition_requirements');
    }
};
