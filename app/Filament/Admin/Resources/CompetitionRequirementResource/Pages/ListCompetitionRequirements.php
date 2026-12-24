<?php

namespace App\Filament\Admin\Resources\CompetitionRequirementResource\Pages;

use App\Actions\Content\ManageRequirement;
use App\Filament\Admin\Resources\AdminListRecords;
use App\Filament\Admin\Resources\CompetitionRequirementResource;
use App\Models\CompetitionRequirement;
use Filament\Actions\Action;
use Filament\Notifications\Notification;

class ListCompetitionRequirements extends AdminListRecords
{
    protected static string $resource = CompetitionRequirementResource::class;

    protected function getHeaderActions(): array
    {
        return [Action::make('createRequirement')->label('Tambah persyaratan')
            ->schema(CompetitionRequirementResource::requirementFields(true))
            ->authorize(fn (): bool => auth()->user()?->can('create', CompetitionRequirement::class) === true)
            ->action(function (array $data): void {
                $requirement = app(ManageRequirement::class)->create(auth()->user(), $data);
                Notification::make()->title('Persyaratan tersimpan')->success()->send();
                $this->redirect(CompetitionRequirementResource::getUrl('view', ['record' => $requirement]));
            })];
    }
}
