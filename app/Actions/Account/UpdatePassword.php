<?php

namespace App\Actions\Account;

use App\Concerns\PasswordValidationRules;
use App\Models\User;
use Illuminate\Support\Facades\Validator;

class UpdatePassword
{
    use PasswordValidationRules;

    /** @param array<string, mixed> $input */
    public function handle(User $user, array $input): void
    {
        $data = Validator::make($input, [
            'current_password' => $this->currentPasswordRules(),
            'password' => $this->passwordRules(),
        ])->validate();

        $user->update(['password' => $data['password']]);
    }
}
