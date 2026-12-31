<?php

namespace App\Filament\Resources\AdminGrnResource\Pages;

use App\Filament\Resources\AdminGrnResource;
use App\Filament\Resources\Concerns\HasDistributorTabs;
use Filament\Resources\Pages\ListRecords;

class ListAdminGrns extends ListRecords
{
    use HasDistributorTabs;

    protected static string $resource = AdminGrnResource::class;
}
