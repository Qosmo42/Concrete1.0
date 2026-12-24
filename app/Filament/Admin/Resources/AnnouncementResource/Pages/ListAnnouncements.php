<?php

namespace App\Filament\Admin\Resources\AnnouncementResource\Pages;

use App\Actions\Content\ManageAnnouncement;
use App\Filament\Admin\Resources\AdminListRecords;
use App\Filament\Admin\Resources\AnnouncementResource;
use App\Models\Announcement;
use Filament\Actions\Action;
use Filament\Notifications\Notification;
use Illuminate\Validation\ValidationException;

class ListAnnouncements extends AdminListRecords
{
    protected static string $resource = AnnouncementResource::class;

    protected function getHeaderActions(): array
    {
        return [Action::make('createAnnouncement')->label('Tambah pengumuman')
            ->schema(AnnouncementResource::announcementFields())
            ->authorize(fn (): bool => auth()->user()?->can('create', Announcement::class) === true)
            ->action(function (array $data): void {
                try {
                    $announcement = app(ManageAnnouncement::class)->create(auth()->user(), $data);
                } catch (ValidationException $exception) {
                    Notification::make()->title('Pengumuman belum disimpan')->body('Periksa isian yang ditandai, lalu coba lagi.')->danger()->send();
                    $index = array_key_last($this->mountedActions);
                    throw ValidationException::withMessages(collect($exception->errors())->mapWithKeys(fn (array $messages, string $field): array => ["mountedActions.{$index}.data.{$field}" => $messages])->all());
                }
                Notification::make()->title('Pengumuman disimpan')->success()->send();
                $this->redirect(AnnouncementResource::getUrl('view', ['record' => $announcement]));
            })];
    }
}
