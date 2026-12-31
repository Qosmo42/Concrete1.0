<?php

namespace App\Filament\Distributor\Resources\MeasurementResource\Pages;

use App\Filament\Distributor\Resources\MeasurementResource;
use App\Models\Measurement;
use App\Support\DistributorContext;
use Filament\Actions\Action;
use Filament\Actions\CreateAction;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\ManageRecords;

class ManageMeasurements extends ManageRecords
{
    protected static string $resource = MeasurementResource::class;

    public function mount(): void
    {
        parent::mount();

        if (Measurement::forCurrentDistributor()->count() === 0) {
            DistributorContext::current()?->seedDefaultMeasurements();
        }
    }

    protected function getHeaderActions(): array
    {
        return [
            Action::make('seedDefaults')
                ->label('Load Standard Units')
                ->icon('heroicon-o-sparkles')
                ->color('gray')
                ->action(function (): void {
                    DistributorContext::current()?->seedDefaultMeasurements();

                    Notification::make()
                        ->title('Standard measurements loaded')
                        ->body('Units (l, ml, g, kg, tin, bottle, card, box, m, cm) are ready.')
                        ->success()
                        ->send();
                }),

            CreateAction::make()
                ->label('Add Measurement')
                ->icon('heroicon-o-plus'),
        ];
    }
}
