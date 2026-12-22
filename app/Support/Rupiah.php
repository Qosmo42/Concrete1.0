<?php

namespace App\Support;

class Rupiah
{
    public static function format(float $amount): string
    {
        $formatted = number_format($amount, 2, ',', '.');

        return 'Rp'.(str_ends_with($formatted, ',00') ? substr($formatted, 0, -3) : $formatted);
    }
}
