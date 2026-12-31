<?php

namespace App\Filament\Distributor\Resources\SupplierPaymentResource\Pages;

use App\Filament\Distributor\Resources\SupplierPaymentResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ManageRecords;

class ManageSupplierPayments extends ManageRecords
{
    protected static string $resource = SupplierPaymentResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('Record Supplier Payment')
                ->icon('heroicon-o-plus'),
        ];
    }
}
