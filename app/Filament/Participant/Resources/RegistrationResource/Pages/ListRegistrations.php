<?php

namespace App\Filament\Participant\Resources\RegistrationResource\Pages;

use App\Enums\RegistrationStatus;
use App\Filament\Participant\Resources\RegistrationResource;
use Filament\Resources\Pages\ListRecords;
use Filament\Schemas\Components\EmbeddedTable;
use Filament\Schemas\Components\RenderHook;
use Filament\Schemas\Components\Tabs\Tab;
use Filament\Schemas\Components\View;
use Filament\Schemas\Schema;
use Filament\View\PanelsRenderHook;
use Illuminate\Database\Eloquent\Builder;

class ListRegistrations extends ListRecords
{
    protected static string $resource = RegistrationResource::class;

    public function getTitle(): string
    {
        return 'Pendaftaran Saya';
    }

    public function getTabs(): array
    {
        return [
            'semua' => Tab::make('Semua'),
            'aktif' => Tab::make('Aktif')->modifyQueryUsing(fn (Builder $query) => $query->whereIn('status', [RegistrationStatus::Draft, RegistrationStatus::Submitted, RegistrationStatus::RevisionRequired])),
            'diterima' => Tab::make('Diterima')->modifyQueryUsing(fn (Builder $query) => $query->where('status', RegistrationStatus::Approved)),
            'ditolak' => Tab::make('Belum diterima')->modifyQueryUsing(fn (Builder $query) => $query->where('status', RegistrationStatus::Rejected)),
        ];
    }

    public function content(Schema $schema): Schema
    {
        return $schema->components([
            View::make('filament.participant.resources.registration-resource.pages.history-banner'),
            $this->getTabsContentComponent(),
            RenderHook::make(PanelsRenderHook::RESOURCE_PAGES_LIST_RECORDS_TABLE_BEFORE),
            EmbeddedTable::make(),
            RenderHook::make(PanelsRenderHook::RESOURCE_PAGES_LIST_RECORDS_TABLE_AFTER),
        ]);
    }

    protected function authorizeAccess(): void
    {
        abort_unless(RegistrationResource::canViewAny(), 403);
    }
}
