<?php

namespace App\Filament\Admin\Resources\TimelineResource\Pages;

use App\Actions\Content\ManageTimeline;
use App\Filament\Admin\Resources\AdminListRecords;
use App\Filament\Admin\Resources\TimelineResource;
use App\Models\Timeline;
use Filament\Actions\Action;
use Filament\Notifications\Notification;

class ListTimelines extends AdminListRecords
{
    protected static string $resource = TimelineResource::class;

    protected function getHeaderActions(): array
    {
        return [Action::make('createTimeline')->label('Tambah jadwal')
            ->schema(TimelineResource::timelineFields())
            ->authorize(fn (): bool => auth()->user()?->can('create', Timeline::class) === true)
            ->action(function (array $data): void {
                $timeline = app(ManageTimeline::class)->create(auth()->user(), $data);
                Notification::make()->title('Jadwal tersimpan')->success()->send();
                $this->redirect(TimelineResource::getUrl('view', ['record' => $timeline]));
            })];
    }
}
