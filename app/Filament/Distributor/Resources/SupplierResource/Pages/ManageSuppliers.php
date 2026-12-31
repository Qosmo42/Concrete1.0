<?php

namespace App\Filament\Distributor\Resources\SupplierResource\Pages;

use App\Filament\Distributor\Resources\SupplierResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ManageRecords;

class ManageSuppliers extends ManageRecords
{
    protected static string $resource = SupplierResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('Add Supplier')
                ->icon('heroicon-o-plus'),
        ];
    }
}
