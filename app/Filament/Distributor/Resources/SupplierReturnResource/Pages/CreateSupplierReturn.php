<?php

namespace App\Filament\Distributor\Resources\SupplierReturnResource\Pages;

use App\Filament\Distributor\Resources\SupplierReturnResource;
use App\Models\SupplierReturn;
use App\Services\InventoryService;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\CreateRecord;
use RuntimeException;

class CreateSupplierReturn extends CreateRecord
{
    protected static string $resource = SupplierReturnResource::class;

    protected function afterCreate(): void
    {
        /** @var SupplierReturn $record */
        $record = $this->record;

        try {
            app(InventoryService::class)->applySupplierReturn($record);

            Notification::make()
                ->title('Supplier Return Recorded')
                ->body("Stock deducted for {$record->product?->name} ({$record->quantity}).")
                ->success()
                ->send();
        } catch (RuntimeException $e) {
            $record->delete();

            Notification::make()
                ->title('Insufficient Stock for Return')
                ->body($e->getMessage())
                ->danger()
                ->send();

            $this->halt();
        }
    }

    protected function getRedirectUrl(): string
    {
        return $this->getResource()::getUrl('index');
    }
}
