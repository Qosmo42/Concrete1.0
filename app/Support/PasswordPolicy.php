<?php

namespace App\Support;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

final class PasswordPolicy implements ValidationRule
{
    public const INVALID = 'Kata sandi belum memenuhi ketentuan.';

    public static function rules(): array
    {
        return ['bail', 'required', 'string', new self];
    }

    public static function messages(): array
    {
        return [
            'password.required' => 'Masukkan kata sandi.',
            'password.string' => self::INVALID,
            'password_confirmation.required' => 'Konfirmasi kata sandi tidak cocok.',
            'password_confirmation.string' => 'Konfirmasi kata sandi tidak cocok.',
            'password_confirmation.same' => 'Konfirmasi kata sandi tidak cocok.',
        ];
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (strlen($value) > 72 || str_contains($value, "\0")
            || ! preg_match('/\A(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[\p{P}\p{S}]).{8,}\z/us', $value)) {
            $fail(self::INVALID);
        }
    }
}
