<?php

namespace App\Filament\Resources\AdminShopPaymentResource\Pages;

use App\Filament\Resources\AdminShopPaymentResource;
use App\Filament\Resources\Concerns\HasDistributorTabs;
use Filament\Resources\Pages\ListRecords;

class ListAdminShopPayments extends ListRecords
{
    use HasDistributorTabs;

    protected static string $resource = AdminShopPaymentResource::class;
}
