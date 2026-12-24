<?php

namespace App\Filament\Participant\Resources\RegistrationResource\Pages;

use App\Filament\Participant\Resources\RegistrationResource;
use App\Models\Registration;
use Filament\Resources\Pages\ViewRecord;
use Filament\Support\Enums\Width;

class ManageDocuments extends ViewRecord
{
    protected static string $resource = RegistrationResource::class;

    protected Width|string|null $maxContentWidth = Width::Full;

    protected string $view = 'filament.participant.resources.registration-resource.pages.manage-documents';

    protected static ?string $title = 'Dokumen persyaratan';

    public function registration(): Registration
    {
        $record = $this->getRecord();
        abort_unless($record instanceof Registration, 404);
        $record->loadMissing(['competition.requirements', 'members', 'documents.member']);

        return $record;
    }
}
