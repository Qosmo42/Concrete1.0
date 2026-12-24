<?php

namespace App\Filament\Admin\Resources\EventPartnerResource\Pages;

use App\Actions\Partnerships\ManagePartnership;
use App\Filament\Admin\Resources\AdminListRecords;
use App\Filament\Admin\Resources\EventPartnerResource;
use App\Models\Event;
use Filament\Actions\Action;
use Filament\Notifications\Notification;

class ListEventPartners extends AdminListRecords
{
    protected static string $resource = EventPartnerResource::class;

    protected function getHeaderActions(): array
    {
        return [Action::make('createPartner')->label('Tambah partner')
            ->schema(EventPartnerResource::partnerFields(true))
            ->authorize(fn (): bool => auth()->user()?->can('create', Event::class) === true)
            ->action(function (array $data): void {
                $event = Event::query()->whereKey($data['event_id'])->firstOrFail();
                unset($data['event_id']);
                $partner = app(ManagePartnership::class)->savePartner(auth()->user(), $event, null, $data);
                Notification::make()->title('Partner tersimpan')->success()->send();
                $this->redirect(EventPartnerResource::getUrl('view', ['record' => $partner]));
            })];
    }
}
