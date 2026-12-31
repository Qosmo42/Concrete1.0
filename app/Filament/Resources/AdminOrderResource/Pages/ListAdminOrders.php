<?php

namespace App\Filament\Resources\AdminOrderResource\Pages;

use App\Filament\Resources\AdminOrderResource;
use App\Filament\Resources\Concerns\HasDistributorTabs;
use Filament\Resources\Pages\ListRecords;

class ListAdminOrders extends ListRecords
{
    use HasDistributorTabs;

    protected static string $resource = AdminOrderResource::class;
}
