<?php

namespace App\Filament\Distributor\Resources\GrnResource\Pages;

use App\Filament\Distributor\Resources\GrnResource;
use Filament\Resources\Pages\ViewRecord;

class ViewGrn extends ViewRecord
{
    protected static string $resource = GrnResource::class;

    protected function getHeaderActions(): array
    {
        return [
            GrnResource::makePaySupplierAction(),
            GrnResource::makeDownloadPdfAction(),
            GrnResource::makePrintPdfAction(),
        ];
    }
}
