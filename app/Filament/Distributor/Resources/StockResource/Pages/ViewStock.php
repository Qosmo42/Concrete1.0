<?php

namespace App\Filament\Distributor\Resources\StockResource\Pages;

use App\Filament\Distributor\Resources\StockResource;
use Filament\Resources\Pages\ViewRecord;

class ViewStock extends ViewRecord
{
    protected static string $resource = StockResource::class;

    public function getTitle(): string
    {
        return "Stock Batches — {$this->record->name}";
    }
}
