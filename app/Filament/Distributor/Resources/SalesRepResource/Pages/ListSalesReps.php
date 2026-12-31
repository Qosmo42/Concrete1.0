<?php

namespace App\Filament\Distributor\Resources\SalesRepResource\Pages;

use App\Filament\Distributor\Resources\SalesRepResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;

class ListSalesReps extends ListRecords
{
    protected static string $resource = SalesRepResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('Add Sales Rep')
                ->icon('heroicon-o-plus'),
        ];
    }
}
