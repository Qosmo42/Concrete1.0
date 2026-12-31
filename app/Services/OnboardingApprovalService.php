<?php

namespace App\Services;

use App\Models\Distributor;
use App\Models\OnboardingSubmission;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class OnboardingApprovalService
{
    /**
     * Approve an onboarding submission and provision the Distributor account & profile.
     *
     * @param  array{
     *     login_email: string,
     *     password: string,
     *     subscription_plan: string,
     *     subscription_status: string,
     *     subscription_expires_at?: ?string,
     *     review_notes?: ?string,
     * }  $data
     */
    public function approve(OnboardingSubmission $submission, array $data, ?User $approver = null): Distributor
    {
        return DB::transaction(function () use ($submission, $data, $approver): Distributor {
            $loginEmail = strtolower(trim($data['login_email']));

            $user = User::where('email', $loginEmail)->first();

            if (! $user) {
                $user = User::create([
                    'name' => $submission->owner_name,
                    'email' => $loginEmail,
                    'password' => Hash::make($data['password']),
                    'role' => User::ROLE_DISTRIBUTOR,
                    'phone' => $submission->personal_contact,
                    'is_active' => true,
                    'email_verified_at' => now(),
                ]);
            } else {
                $user->update([
                    'name' => $submission->owner_name,
                    'password' => Hash::make($data['password']),
                    'phone' => $submission->personal_contact,
                    'is_active' => true,
                ]);
            }

            $distributorLogo = $submission->business_logo;
            $mediaDisk = \App\Support\MediaStorage::disk();
            if (filled($distributorLogo) && ! \App\Support\MediaStorage::isCloudinary() && Storage::disk($mediaDisk)->exists($distributorLogo)) {
                $extension = pathinfo($distributorLogo, PATHINFO_EXTENSION) ?: 'png';
                $targetPath = 'distributor-logos/' . Str::uuid() . '.' . $extension;
                Storage::disk($mediaDisk)->copy($distributorLogo, $targetPath);
                $distributorLogo = $targetPath;
            }

            $distributor = Distributor::create([
                'user_id' => $user->id,
                'onboarding_submission_id' => $submission->id,
                'business_name' => $submission->business_name,
                'owner_name' => $submission->owner_name,
                'personal_contact' => $submission->personal_contact,
                'personal_email' => $submission->personal_email,
                'business_logo' => $distributorLogo,
                'industry_type' => $submission->industry_type,
                'custom_industry' => $submission->custom_industry,
                'location_address' => $submission->location_address,
                'business_contact' => $submission->business_contact,
                'business_email' => $submission->business_email,
                'subscription_plan' => $data['subscription_plan'] ?: ($submission->selected_plan ?: 'Starter'),
                'subscription_status' => $data['subscription_status'] ?: Distributor::SUBSCRIPTION_ACTIVE,
                'subscription_expires_at' => $data['subscription_expires_at'] ?? now()->addMonth()->toDateString(),
                'status' => Distributor::STATUS_ACTIVE,
                'approved_by' => $approver?->id,
                'approved_at' => now(),
                'notes' => $data['review_notes'] ?? null,
            ]);

            $submission->update([
                'status' => OnboardingSubmission::STATUS_APPROVED,
                'review_notes' => $data['review_notes'] ?? $submission->review_notes,
                'reviewed_by' => $approver?->id,
                'reviewed_at' => now(),
            ]);

            return $distributor;
        });
    }

    public function reject(OnboardingSubmission $submission, ?string $reviewNotes = null, ?User $reviewer = null): void
    {
        $submission->update([
            'status' => OnboardingSubmission::STATUS_REJECTED,
            'review_notes' => $reviewNotes,
            'reviewed_by' => $reviewer?->id,
            'reviewed_at' => now(),
        ]);
    }
}
