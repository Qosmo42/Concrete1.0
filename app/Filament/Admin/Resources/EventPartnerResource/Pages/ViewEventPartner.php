<?php

namespace App\Filament\Admin\Resources\EventPartnerResource\Pages;

use App\Actions\Partnerships\ManagePartnership;
use App\Filament\Admin\Resources\AdminViewRecord;
use App\Filament\Admin\Resources\EventPartnerResource;
use App\Models\Event;
use App\Models\EventPartner;
use Filament\Actions\Action;
use Filament\Notifications\Notification;

class ViewEventPartner extends AdminViewRecord
{
    protected static string $resource = EventPartnerResource::class;

    protected function getHeaderActions(): array
    {
        return [
            Action::make('editPartner')->label('Ubah partner')
                ->schema(EventPartnerResource::partnerFields(false))
                ->fillForm(fn (): array => $this->partner()->only(['event_id', 'partnership_category_id', 'name', 'website_url', 'description', 'display_order', 'is_published']))
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->event()) === true)
                ->action(function (array $data): void {
                    unset($data['event_id']);
                    app(ManagePartnership::class)->savePartner(auth()->user(), $this->event(), $this->partner(), $data);
                    $this->partner()->refresh();
                    Notification::make()->title('Partner diperbarui')->success()->send();
                }),
            Action::make('deletePartner')->label('Hapus partner')
                ->requiresConfirmation()
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->event()) === true)
                ->action(function (): void {
                    app(ManagePartnership::class)->deletePartner(auth()->user(), $this->event(), $this->partner());
                    Notification::make()->title('Partner dihapus')->success()->send();
                    $this->redirect(EventPartnerResource::getUrl('index'));
                }),
        ];
    }

    private function partner(): EventPartner
    {
        $record = $this->getRecord();
        abort_unless($record instanceof EventPartner, 404);

        return $record;
    }

    private function event(): Event
    {
        return Event::query()->findOrFail($this->partner()->event_id);
    }
}
