<?php

namespace App\Filament\Distributor\Resources\PurchaseOrderResource\Pages;

use App\Filament\Distributor\Resources\PurchaseOrderResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;

class ListPurchaseOrders extends ListRecords
{
    protected static string $resource = PurchaseOrderResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('New Purchase Order')
                ->icon('heroicon-o-plus'),
        ];
    }
}
