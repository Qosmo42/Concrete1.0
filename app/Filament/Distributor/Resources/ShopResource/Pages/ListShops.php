<?php

namespace App\Filament\Distributor\Resources\ShopResource\Pages;

use App\Filament\Distributor\Resources\ShopResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;

class ListShops extends ListRecords
{
    protected static string $resource = ShopResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('Add Shop')
                ->icon('heroicon-o-plus'),
        ];
    }
}
