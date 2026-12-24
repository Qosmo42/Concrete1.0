<?php

namespace App\Filament\Admin\Resources\CompetitionResource\Pages;

use App\Actions\Competitions\ManageCompetition;
use App\Filament\Admin\Resources\AdminListRecords;
use App\Filament\Admin\Resources\CompetitionResource;
use App\Models\Competition;
use Filament\Actions\Action;
use Filament\Notifications\Notification;

class ListCompetitions extends AdminListRecords
{
    protected static string $resource = CompetitionResource::class;

    protected function getHeaderActions(): array
    {
        return [Action::make('createCompetition')->label('Tambah kompetisi')
            ->schema(CompetitionResource::competitionFields())
            ->authorize(fn (): bool => auth()->user()?->can('create', Competition::class) === true)
            ->action(function (array $data): void {
                $competition = app(ManageCompetition::class)->create(auth()->user(), CompetitionResource::normalizedCompetitionData($data));
                Notification::make()->title('Kompetisi dibuat sebagai draf')->success()->send();
                $this->redirect(CompetitionResource::getUrl('view', ['record' => $competition]));
            })];
    }
}
