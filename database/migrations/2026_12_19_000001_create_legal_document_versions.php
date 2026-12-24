<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('legal_document_versions', function (Blueprint $table): void {
            $table->id();
            $table->string('type', 32);
            $table->string('title');
            $table->string('version', 80);
            $table->text('content');
            $table->date('effective_date')->nullable();
            $table->timestampTz('published_at')->nullable();
            $table->foreignId('approved_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestampsTz();
            $table->unique(['type', 'version']);
        });
        DB::statement('ALTER TABLE legal_document_versions ADD CONSTRAINT legal_document_publication_complete CHECK (published_at IS NULL OR (approved_by IS NOT NULL AND effective_date IS NOT NULL))');
        DB::unprepared(<<<'SQL'
            CREATE FUNCTION prevent_published_legal_document_changes() RETURNS trigger AS $$
            BEGIN
                IF OLD.published_at IS NOT NULL THEN
                    RAISE EXCEPTION 'Published legal document versions are immutable';
                END IF;
                IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
                RETURN NEW;
            END;
            $$ LANGUAGE plpgsql;
            CREATE TRIGGER immutable_published_legal_document BEFORE UPDATE OR DELETE ON legal_document_versions
            FOR EACH ROW EXECUTE FUNCTION prevent_published_legal_document_changes();
        SQL);
        foreach (['participant_consents', 'terms_acceptances'] as $tableName) {
            Schema::table($tableName, function (Blueprint $table): void {
                $table->foreignId('legal_document_version_id')->nullable()->constrained('legal_document_versions')->restrictOnDelete();
            });
        }
        foreach (['privacy' => ['Kebijakan Privasi', 'privacy-policy-v1.0.md'], 'terms' => ['Ketentuan Layanan', 'terms-of-service-v1.0.md']] as $type => [$title, $file]) {
            DB::table('legal_document_versions')->insert([
                'type' => $type, 'title' => $title, 'version' => '1.0',
                'content' => file_get_contents(resource_path('legal/'.$file)),
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        throw new RuntimeException('Legal documents and acceptance history require a data-preserving rollback.');
    }
};
