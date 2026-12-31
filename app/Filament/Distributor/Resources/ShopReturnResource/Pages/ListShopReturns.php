<?php

namespace App\Filament\Distributor\Resources\ShopReturnResource\Pages;

use App\Filament\Distributor\Resources\ShopReturnResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;

class ListShopReturns extends ListRecords
{
    protected static string $resource = ShopReturnResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('New Shop Return')
                ->icon('heroicon-o-plus'),
        ];
    }
}
