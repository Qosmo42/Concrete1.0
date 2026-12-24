<?php

namespace App\Support;

use Illuminate\Foundation\Vite;

class ProductionVite extends Vite
{
    public function isRunningHot(): bool
    {
        return false;
    }
}
