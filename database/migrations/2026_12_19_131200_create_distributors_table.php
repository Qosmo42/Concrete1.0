<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('distributors', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('onboarding_submission_id')->nullable()->constrained('onboarding_submissions')->nullOnDelete();
            $table->string('distributor_code', 32)->unique();
            $table->string('business_name', 120);
            $table->string('owner_name', 80);
            $table->string('personal_contact', 25);
            $table->string('personal_email', 120);
            $table->string('business_logo')->nullable();
            $table->string('industry_type', 100);
            $table->string('custom_industry', 100)->nullable();
            $table->string('location_address', 255);
            $table->string('business_contact', 25);
            $table->string('business_email', 120)->index();
            $table->string('subscription_plan', 40)->default('Starter');
            $table->string('subscription_status', 20)->default('active')->index();
            $table->date('subscription_expires_at')->nullable();
            $table->string('status', 20)->default('active')->index();
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('distributors');
    }
};
