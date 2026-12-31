<?php

namespace App\Filament\Distributor\Resources\ProductResource\Pages;

use App\Filament\Distributor\Resources\ProductResource;
use App\Support\BarcodeNormalizer;
use Filament\Actions\CreateAction;
use Filament\Resources\Pages\ListRecords;
use Filament\Schemas\Components\EmbeddedTable;
use Filament\Schemas\Components\RenderHook;
use Filament\Schemas\Components\View;
use Filament\Schemas\Schema;
use Filament\Support\Components\Attributes\Unexposed;
use Filament\View\PanelsRenderHook;
use Livewire\Attributes\Url;

class ListProducts extends ListRecords
{
    protected static string $resource = ProductResource::class;

    #[Url(as: 'q')]
    public string $searchQuery = '';

    public function updatedSearchQuery(): void
    {
        $this->resetPage();
    }

    public function applyScannedSearch(string $rawCode): void
    {
        $cleaned = BarcodeNormalizer::clean($rawCode) ?? trim($rawCode);
        $this->searchQuery = $cleaned;
        $this->resetPage();
    }

    public function clearSearch(): void
    {
        $this->searchQuery = '';
        $this->resetPage();
    }

    #[Unexposed]
    public function content(Schema $schema): Schema
    {
        return $schema
            ->components([
                $this->getTabsContentComponent(),
                View::make('filament.distributor.partials.product-barcode-search-bar'),
                RenderHook::make(PanelsRenderHook::RESOURCE_PAGES_LIST_RECORDS_TABLE_BEFORE),
                EmbeddedTable::make(),
                RenderHook::make(PanelsRenderHook::RESOURCE_PAGES_LIST_RECORDS_TABLE_AFTER),
            ]);
    }

    protected function getHeaderActions(): array
    {
        return [
            CreateAction::make()
                ->label('Add Product')
                ->icon('heroicon-o-plus'),
        ];
    }
}
