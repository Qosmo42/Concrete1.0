<?php

namespace App\Actions\Fortify;

use App\Concerns\PasswordValidationRules;
use App\Concerns\ProfileValidationRules;
use App\Enums\UserRole;
use App\Models\AccountRegistrationSetting;
use App\Models\ParticipantConsent;
use App\Models\TermsAcceptance;
use App\Models\User;
use App\Support\ApplicableLegalDocuments;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Laravel\Fortify\Contracts\CreatesNewUsers;

class CreateNewUser implements CreatesNewUsers
{
    use PasswordValidationRules, ProfileValidationRules;

    /**
     * Validate and create a newly registered user.
     *
     * @param  array<string, mixed>  $input
     */
    public function create(array $input): User
    {
        abort_unless(AccountRegistrationSetting::isOpen(), 404);
        $documents = app(ApplicableLegalDocuments::class)->current();
        abort_unless($documents['privacy'] !== null && $documents['terms'] !== null, 404);
        if (isset($input['name']) && is_string($input['name'])) {
            $input['name'] = trim($input['name']);
        }

        if (isset($input['email']) && is_string($input['email'])) {
            $input['email'] = Str::lower(trim($input['email']));
        }

        Validator::make($input, [
            ...$this->profileRules(),
            'password' => $this->passwordRules(),
            'privacy_consent' => ['accepted'],
            'terms_consent' => ['accepted'],
            'privacy_document_id' => ['required', Rule::in([$documents['privacy']->id])],
            'terms_document_id' => ['required', Rule::in([$documents['terms']->id])],
        ])->validate();

        return DB::transaction(function () use ($input, $documents): User {
            $user = User::create([
                'name' => $input['name'],
                'email' => $input['email'],
                'password' => $input['password'],
            ]);
            $user->role = UserRole::Participant;
            $user->save();
            ParticipantConsent::create([
                'user_id' => $user->id,
                'privacy_policy_version' => $documents['privacy']->version,
                'legal_document_version_id' => $documents['privacy']->id,
                'content_sha256' => hash('sha256', $documents['privacy']->content),
                'accepted_at' => now(),
            ]);
            TermsAcceptance::create([
                'user_id' => $user->id,
                'terms_version' => $documents['terms']->version,
                'legal_document_version_id' => $documents['terms']->id,
                'content_sha256' => hash('sha256', $documents['terms']->content),
                'accepted_at' => now(),
            ]);

            return $user;
        });
    }
}
