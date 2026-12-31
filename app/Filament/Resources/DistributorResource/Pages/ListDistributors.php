<?php

namespace App\Filament\Resources\DistributorResource\Pages;

use App\Filament\Resources\DistributorResource;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;
use Filament\Schemas\Components\EmbeddedTable;
use Filament\Schemas\Components\RenderHook;
use Filament\Schemas\Components\View;
use Filament\Schemas\Schema;
use Filament\Support\Components\Attributes\Unexposed;
use Filament\View\PanelsRenderHook;
use Livewire\Attributes\Url;

class ListDistributors extends ListRecords
{
    protected static string $resource = DistributorResource::class;

    #[Url(as: 'q')]
    public string $searchQuery = '';

    #[Url(as: 'plan')]
    public string $planFilter = '';

    #[Url(as: 'status')]
    public string $statusFilter = '';

    public function getTitle(): string
    {
        return 'Distributors';
    }

    public function getSubheading(): ?string
    {
        return 'Approved and manually onboarded wholesale distributors across Bee2Bix.';
    }

    public function updatedSearchQuery(): void
    {
        $this->resetPage();
    }

    public function updatedPlanFilter(): void
    {
        $this->resetPage();
    }

    public function updatedStatusFilter(): void
    {
        $this->resetPage();
    }

    public function resetFilters(): void
    {
        $this->searchQuery = '';
        $this->planFilter = '';
        $this->statusFilter = '';
        $this->resetPage();
    }

    #[Unexposed]
    public function content(Schema $schema): Schema
    {
        return $schema
            ->components([
                $this->getTabsContentComponent(),
                View::make('filament.distributors.filter-bar'),
                RenderHook::make(PanelsRenderHook::RESOURCE_PAGES_LIST_RECORDS_TABLE_BEFORE),
                EmbeddedTable::make(),
                RenderHook::make(PanelsRenderHook::RESOURCE_PAGES_LIST_RECORDS_TABLE_AFTER),
            ]);
    }

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('Add Distributor')
                ->icon('heroicon-o-plus'),
        ];
    }
}
