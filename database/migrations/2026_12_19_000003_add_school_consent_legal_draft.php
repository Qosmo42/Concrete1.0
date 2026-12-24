<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('legal_document_versions')->insert([
            'type' => 'school_consent', 'title' => 'SOP Persetujuan Data Anak dan Pengunduran Diri',
            'version' => '1.0', 'content' => file_get_contents(base_path('SOP-PERSETUJUAN-DATA-ANAK-DAN-PENGUNDURAN-DIRI.md')),
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function down(): void
    {
        throw new RuntimeException('Legal document history requires a data-preserving rollback.');
    }
};
