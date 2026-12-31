<?php

namespace App\Filament\Distributor\Resources\GrnResource\Pages;

use App\Filament\Distributor\Pages\DirectGrn;
use App\Filament\Distributor\Resources\GrnResource;
use Filament\Actions\Action;
use Filament\Resources\Pages\ListRecords;

class ListGrns extends ListRecords
{
    protected static string $resource = GrnResource::class;

    protected function getHeaderActions(): array
    {
        return [
            Action::make('newDirectGrn')
                ->label('New Direct GRN')
                ->icon('heroicon-o-plus')
                ->url(fn (): string => DirectGrn::getUrl()),
        ];
    }
}
