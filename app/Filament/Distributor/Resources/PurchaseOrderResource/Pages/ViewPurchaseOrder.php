<?php

namespace App\Filament\Distributor\Resources\PurchaseOrderResource\Pages;

use App\Filament\Distributor\Resources\GrnResource;
use App\Filament\Distributor\Resources\PurchaseOrderResource;
use App\Models\PurchaseOrder;
use Filament\Actions\Action;
use Filament\Resources\Pages\ViewRecord;

class ViewPurchaseOrder extends ViewRecord
{
    protected static string $resource = PurchaseOrderResource::class;

    protected function getHeaderActions(): array
    {
        return [
            Action::make('loadToGrn')
                ->label('Load to GRN')
                ->icon('heroicon-o-arrow-down-tray')
                ->color('success')
                ->visible(fn (): bool => $this->record->status === PurchaseOrder::STATUS_PENDING)
                ->url(fn (): string => GrnResource::getUrl('create', [
                    'purchase_order_id' => $this->record->id,
                ])),
        ];
    }
}
