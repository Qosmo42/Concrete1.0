<?php

namespace App\Services\Documents;

use App\Enums\DocumentSecurityStatus;

interface DocumentScanner
{
    public function isAvailable(): bool;

    /** Inspect a private local file. Implementations must never treat inspection errors as clean. */
    public function inspect(string $absolutePath): DocumentSecurityStatus;
}
