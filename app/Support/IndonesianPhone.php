<?php

namespace App\Support;

use Illuminate\Validation\ValidationException;

final class IndonesianPhone
{
    public static function normalize(string $value): string
    {
        $value = preg_replace('/[\s()-]/', '', trim($value));
        if (str_starts_with($value, '08')) {
            $value = '+62'.substr($value, 1);
        } elseif (str_starts_with($value, '628')) {
            $value = '+'.$value;
        }
        if (! preg_match('/\A\+628[0-9]{7,11}\z/', $value)) {
            throw ValidationException::withMessages(['phone' => ['Gunakan nomor seluler Indonesia (+62).']]);
        }

        return $value;
    }
}
