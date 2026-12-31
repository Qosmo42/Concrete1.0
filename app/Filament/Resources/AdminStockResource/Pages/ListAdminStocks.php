<?php

namespace App\Filament\Resources\AdminStockResource\Pages;

use App\Filament\Resources\AdminStockResource;
use App\Filament\Resources\Concerns\HasDistributorTabs;
use Filament\Resources\Pages\ListRecords;

class ListAdminStocks extends ListRecords
{
    use HasDistributorTabs;

    protected static string $resource = AdminStockResource::class;
}
