<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('onboarding_submissions', function (Blueprint $table) {
            $table->id();
            $table->string('reference_id', 32)->unique();
            $table->string('business_name', 120);
            $table->string('owner_name', 80);
            $table->string('personal_contact', 25);
            $table->string('personal_email', 120)->index();
            $table->string('business_logo')->nullable();
            $table->string('industry_type', 100);
            $table->string('custom_industry', 100)->nullable();
            $table->string('location_address', 255);
            $table->string('business_contact', 25);
            $table->string('business_email', 120)->index();
            $table->string('selected_plan', 40)->nullable();
            $table->string('status', 20)->default('pending')->index();
            $table->text('review_notes')->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('onboarding_submissions');
    }
};
