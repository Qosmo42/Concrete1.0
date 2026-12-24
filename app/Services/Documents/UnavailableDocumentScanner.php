<?php

namespace App\Services\Documents;

use App\Enums\DocumentSecurityStatus;

class UnavailableDocumentScanner implements DocumentScanner
{
    public function isAvailable(): bool
    {
        return false;
    }

    public function inspect(string $absolutePath): DocumentSecurityStatus
    {
        return DocumentSecurityStatus::Unavailable;
    }
}
