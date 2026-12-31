<?php

namespace App\Filament\Distributor\Resources\ShopPaymentResource\Pages;

use App\Filament\Distributor\Resources\ShopPaymentResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ManageRecords;

class ManageShopPayments extends ManageRecords
{
    protected static string $resource = ShopPaymentResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('Record Payment')
                ->icon('heroicon-o-plus'),
        ];
    }
}
