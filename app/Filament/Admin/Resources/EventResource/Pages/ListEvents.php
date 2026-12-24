<?php

namespace App\Filament\Admin\Resources\EventResource\Pages;

use App\Actions\Events\ManageEvent;
use App\Filament\Admin\Resources\AdminListRecords;
use App\Filament\Admin\Resources\EventResource;
use App\Models\Event;
use Filament\Actions\Action;
use Filament\Notifications\Notification;

class ListEvents extends AdminListRecords
{
    protected static string $resource = EventResource::class;

    protected function getHeaderActions(): array
    {
        return [
            Action::make('createEvent')
                ->label('Buat edisi')
                ->schema(EventResource::eventFields())
                ->authorize(fn (): bool => auth()->user()?->can('create', Event::class) === true)
                ->action(function (array $data): void {
                    $event = app(ManageEvent::class)->create(auth()->user(), $data);
                    Notification::make()->title('Edisi dibuat sebagai draf')->success()->send();
                    $this->redirect(EventResource::getUrl('view', ['record' => $event]));
                }),
        ];
    }
}
