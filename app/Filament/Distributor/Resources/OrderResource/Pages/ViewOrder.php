<?php

namespace App\Filament\Distributor\Resources\OrderResource\Pages;

use App\Filament\Distributor\Resources\OrderResource;
use Filament\Resources\Pages\ViewRecord;

class ViewOrder extends ViewRecord
{
    protected static string $resource = OrderResource::class;

    protected function getHeaderActions(): array
    {
        return [
            OrderResource::makeAcceptAction(),
            OrderResource::makeReadyAction(),
            OrderResource::makeInvoiceAction(),
            OrderResource::makeDispatchAction(),
            OrderResource::makeDeliverAction(),
            OrderResource::makeCancelAction(),
        ];
    }
}
