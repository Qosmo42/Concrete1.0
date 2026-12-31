<?php

namespace App\Filament\Distributor\Resources\ShopReturnResource\Pages;

use App\Filament\Distributor\Resources\ShopReturnResource;
use Filament\Resources\Pages\CreateRecord;

class CreateShopReturn extends CreateRecord
{
    protected static string $resource = ShopReturnResource::class;

    protected function getRedirectUrl(): string
    {
        return $this->getResource()::getUrl('index');
    }
}
