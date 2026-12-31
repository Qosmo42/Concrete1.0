<?php

namespace App\Filament\Resources\AdminShopResource\Pages;

use App\Filament\Resources\AdminShopResource;
use App\Filament\Resources\Concerns\HasDistributorTabs;
use Filament\Resources\Pages\ListRecords;

class ListAdminShops extends ListRecords
{
    use HasDistributorTabs;

    protected static string $resource = AdminShopResource::class;
}
