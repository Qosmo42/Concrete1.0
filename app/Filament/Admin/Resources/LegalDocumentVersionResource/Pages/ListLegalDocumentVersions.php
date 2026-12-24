<?php

namespace App\Filament\Admin\Resources\LegalDocumentVersionResource\Pages;

use App\Filament\Admin\Resources\AdminListRecords;
use App\Filament\Admin\Resources\LegalDocumentVersionResource;
use App\Models\LegalDocumentVersion;
use Filament\Actions\Action;

class ListLegalDocumentVersions extends AdminListRecords
{
    protected static string $resource = LegalDocumentVersionResource::class;

    protected function getHeaderActions(): array
    {
        return [Action::make('createDraft')->label('Tambah versi')->schema(LegalDocumentVersionResource::fields())
            ->authorize(fn (): bool => LegalDocumentVersionResource::canViewAny())
            ->action(fn (array $data) => LegalDocumentVersion::saveDraft(auth()->user(), $data))];
    }
}
