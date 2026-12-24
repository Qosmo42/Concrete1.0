<?php

namespace App\Filament\Admin\Resources\TimelineResource\Pages;

use App\Actions\Content\ManageTimeline;
use App\Filament\Admin\Resources\AdminViewRecord;
use App\Filament\Admin\Resources\TimelineResource;
use App\Models\Timeline;
use Filament\Actions\Action;
use Filament\Notifications\Notification;

class ViewTimeline extends AdminViewRecord
{
    protected static string $resource = TimelineResource::class;

    protected function getHeaderActions(): array
    {
        return [Action::make('editTimeline')->label('Ubah jadwal')
            ->schema(TimelineResource::timelineFields())
            ->fillForm(fn (): array => $this->timeline()->only(['event_id', 'competition_id', 'title', 'description', 'starts_at', 'ends_at', 'location', 'sort_order']))
            ->authorize(fn (): bool => auth()->user()?->can('update', $this->timeline()) === true)
            ->action(function (array $data): void {
                app(ManageTimeline::class)->update(auth()->user(), $this->timeline(), $data);
                $this->timeline()->refresh();
                Notification::make()->title('Jadwal diperbarui')->success()->send();
            })];
    }

    private function timeline(): Timeline
    {
        $record = $this->getRecord();
        abort_unless($record instanceof Timeline, 404);

        return $record;
    }
}
