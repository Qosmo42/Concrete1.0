<?php

namespace App\Filament\Admin\Resources\AnnouncementResource\Pages;

use App\Actions\Content\ManageAnnouncement;
use App\Filament\Admin\Resources\AdminViewRecord;
use App\Filament\Admin\Resources\AnnouncementResource;
use App\Models\Announcement;
use Filament\Actions\Action;
use Filament\Notifications\Notification;
use Illuminate\Validation\ValidationException;

class ViewAnnouncement extends AdminViewRecord
{
    protected static string $resource = AnnouncementResource::class;

    protected function getHeaderActions(): array
    {
        return [Action::make('editAnnouncement')->label('Ubah pengumuman')
            ->schema(AnnouncementResource::announcementFields())
            ->fillForm(fn (): array => $this->announcement()->only(['event_id', 'competition_id', 'title', 'slug', 'summary', 'content', 'category', 'status', 'is_important', 'is_pinned', 'published_at']))
            ->authorize(fn (): bool => auth()->user()?->can('update', $this->announcement()) === true)
            ->action(function (array $data): void {
                try {
                    app(ManageAnnouncement::class)->update(auth()->user(), $this->announcement(), $data);
                } catch (ValidationException $exception) {
                    Notification::make()->title('Pengumuman belum disimpan')->body('Periksa isian yang ditandai, lalu coba lagi.')->danger()->send();
                    $index = array_key_last($this->mountedActions);
                    throw ValidationException::withMessages(collect($exception->errors())->mapWithKeys(fn (array $messages, string $field): array => ["mountedActions.{$index}.data.{$field}" => $messages])->all());
                }
                $this->announcement()->refresh();
                Notification::make()->title('Pengumuman diperbarui')->success()->send();
            })];
    }

    private function announcement(): Announcement
    {
        $record = $this->getRecord();
        abort_unless($record instanceof Announcement, 404);

        return $record;
    }
}
