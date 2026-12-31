<?php

namespace App\Filament\Distributor\Resources\StockResource\Pages;

use App\Filament\Distributor\Resources\StockResource;
use App\Support\BarcodeNormalizer;
use Filament\Resources\Pages\ListRecords;
use Filament\Schemas\Components\EmbeddedTable;
use Filament\Schemas\Components\RenderHook;
use Filament\Schemas\Components\View;
use Filament\Schemas\Schema;
use Filament\Support\Components\Attributes\Unexposed;
use Filament\View\PanelsRenderHook;
use Livewire\Attributes\Url;

class ListStock extends ListRecords
{
    protected static string $resource = StockResource::class;

    #[Url(as: 'q')]
    public string $searchQuery = '';

    public function getTitle(): string
    {
        return 'Stock Overview';
    }

    public function getSubheading(): ?string
    {
        return 'Click any product to inspect its batch-wise (GRN-wise) stock breakdown.';
    }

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
}
