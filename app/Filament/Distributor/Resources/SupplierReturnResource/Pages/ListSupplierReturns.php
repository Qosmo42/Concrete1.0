<?php

namespace App\Filament\Distributor\Resources\SupplierReturnResource\Pages;

use App\Filament\Distributor\Resources\SupplierReturnResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;

class ListSupplierReturns extends ListRecords
{
    protected static string $resource = SupplierReturnResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('New Supplier Return')
                ->icon('heroicon-o-plus'),
        ];
    }
}
