<?php

namespace App\Actions\Account;

use App\Concerns\ProfileValidationRules;
use App\Models\User;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class UpdateProfile
{
    use ProfileValidationRules;

    /** @param array<string, mixed> $input */
    public function handle(User $user, array $input): bool
    {
        $data = Validator::make([
            'name' => $input['name'] ?? null,
            'email' => is_string($input['email'] ?? null) ? Str::lower($input['email']) : null,
        ], $this->profileRules($user->id))->validate();

        $user->fill($data);
        $emailChanged = $user->isDirty('email');
        if ($emailChanged) {
            $user->email_verified_at = null;
        }
        $user->save();

        if ($emailChanged && $user->wasChanged('email')) {
            $user->sendEmailVerificationNotification();
        }

        return $emailChanged;
    }
}
