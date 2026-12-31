<?php

namespace App\Filament\Distributor\Resources\OrderResource\Pages;

use App\Filament\Distributor\Resources\OrderResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;

class ListOrders extends ListRecords
{
    protected static string $resource = OrderResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('New Order')
                ->icon('heroicon-o-plus'),
        ];
    }
}
