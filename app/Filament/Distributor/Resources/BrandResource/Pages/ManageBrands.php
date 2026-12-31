<?php

namespace App\Filament\Distributor\Resources\BrandResource\Pages;

use App\Filament\Distributor\Resources\BrandResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ManageRecords;

class ManageBrands extends ManageRecords
{
    protected static string $resource = BrandResource::class;

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('Add Brand')
                ->icon('heroicon-o-plus'),
        ];
    }
}
