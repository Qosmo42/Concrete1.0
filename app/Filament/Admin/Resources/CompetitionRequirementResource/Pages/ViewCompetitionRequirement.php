<?php

namespace App\Filament\Admin\Resources\CompetitionRequirementResource\Pages;

use App\Actions\Content\ManageRequirement;
use App\Filament\Admin\Resources\AdminViewRecord;
use App\Filament\Admin\Resources\CompetitionRequirementResource;
use App\Models\CompetitionRequirement;
use Filament\Actions\Action;
use Filament\Notifications\Notification;

class ViewCompetitionRequirement extends AdminViewRecord
{
    protected static string $resource = CompetitionRequirementResource::class;

    protected function getHeaderActions(): array
    {
        return [Action::make('editRequirement')->label('Ubah persyaratan')
            ->schema(CompetitionRequirementResource::requirementFields(false))
            ->fillForm(fn (): array => $this->requirement()->only(['name', 'description', 'type', 'applies_to', 'is_required', 'allowed_mime_types', 'maximum_file_size_kb', 'group_key', 'group_option', 'group_part', 'sort_order']))
            ->authorize(fn (): bool => auth()->user()?->can('update', $this->requirement()) === true)
            ->action(function (array $data): void {
                $requirement = $this->requirement();
                app(ManageRequirement::class)->update(auth()->user(), $requirement->competition, $requirement, $data);
                $requirement->refresh();
                Notification::make()->title('Persyaratan diperbarui')->success()->send();
            })];
    }

    private function requirement(): CompetitionRequirement
    {
        $record = $this->getRecord();
        abort_unless($record instanceof CompetitionRequirement, 404);

        return $record;
    }
}
