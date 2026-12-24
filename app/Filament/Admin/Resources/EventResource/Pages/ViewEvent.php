<?php

namespace App\Filament\Admin\Resources\EventResource\Pages;

use App\Actions\Events\ManageEvent;
use App\Enums\EventStatus;
use App\Filament\Admin\Resources\AdminViewRecord;
use App\Filament\Admin\Resources\EventResource;
use App\Models\AdminAudit;
use App\Models\Event;
use Filament\Actions\Action;
use Filament\Notifications\Notification;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class ViewEvent extends AdminViewRecord
{
    protected static string $resource = EventResource::class;

    protected function getHeaderActions(): array
    {
        return [
            Action::make('editEvent')
                ->label('Ubah edisi')
                ->schema(EventResource::eventFields())
                ->fillForm(fn (): array => $this->event()->only(['name', 'slug', 'year', 'organizer', 'description', 'venue', 'start_at', 'end_at']))
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->event()) === true)
                ->action(function (array $data): void {
                    app(ManageEvent::class)->update(auth()->user(), $this->event(), $data);
                    $this->event()->refresh();
                    Notification::make()->title('Edisi diperbarui')->success()->send();
                }),
            Action::make('publishEvent')
                ->label('Publikasikan edisi')
                ->requiresConfirmation()
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->event()) === true)
                ->visible(fn (): bool => $this->event()->status === EventStatus::Draft)
                ->action(function (): void {
                    app(ManageEvent::class)->setPublished(auth()->user(), $this->event(), true);
                    $this->event()->refresh();
                    Notification::make()->title('Edisi dipublikasikan; pendaftaran tetap ditutup')->success()->send();
                }),
            Action::make('unpublishEvent')
                ->label('Tarik publikasi')
                ->requiresConfirmation()
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->event()) === true)
                ->visible(fn (): bool => $this->event()->status === EventStatus::Published)
                ->action(function (): void {
                    app(ManageEvent::class)->setPublished(auth()->user(), $this->event(), false);
                    $this->event()->refresh();
                    Notification::make()->title('Edisi kembali menjadi draf')->success()->send();
                }),
            Action::make('hideEvent')
                ->label('Sembunyikan edisi')
                ->color('warning')
                ->requiresConfirmation()
                ->modalDescription('Edisi tidak lagi tampil kepada publik atau pada dashboard peserta, dan pendaftaran semua kompetisi dinonaktifkan. Pendaftaran, dokumen, dan riwayat tetap tersimpan; peserta masih dapat membuka riwayat yang diizinkan dari Pendaftaran Saya.')
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->event()) === true)
                ->visible(fn (): bool => $this->event()->status !== EventStatus::Archived && $this->event()->officially_closed_at === null)
                ->action(function (): void {
                    try {
                        app(ManageEvent::class)->hide(auth()->user(), $this->event());
                    } catch (HttpExceptionInterface $exception) {
                        Notification::make()->title('Edisi belum dapat disembunyikan')->body($exception->getMessage())->danger()->send();

                        return;
                    }
                    $this->event()->refresh();
                    Notification::make()->title('Edisi disembunyikan; riwayat tetap tersimpan')->success()->send();
                }),
            Action::make('restoreEvent')
                ->label('Pulihkan sebagai draf')
                ->requiresConfirmation()
                ->modalDescription('Edisi akan menjadi draf. Pendaftaran kompetisi tetap nonaktif sampai diaktifkan kembali secara terpisah.')
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->event()) === true)
                ->visible(fn (): bool => $this->event()->status === EventStatus::Archived && $this->event()->officially_closed_at === null
                    && AdminAudit::query()->where('subject_type', Event::class)->where('subject_id', $this->event()->id)->where('action', 'event.hidden')->exists())
                ->action(function (): void {
                    try {
                        app(ManageEvent::class)->restoreHidden(auth()->user(), $this->event());
                    } catch (HttpExceptionInterface $exception) {
                        Notification::make()->title('Edisi belum dapat dipulihkan')->body($exception->getMessage())->danger()->send();

                        return;
                    }
                    $this->event()->refresh();
                    Notification::make()->title('Edisi dipulihkan sebagai draf')->success()->send();
                }),
        ];
    }

    private function event(): Event
    {
        $record = $this->getRecord();
        abort_unless($record instanceof Event, 404);

        return $record;
    }
}
