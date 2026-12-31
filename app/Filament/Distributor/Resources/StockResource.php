<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\StockResource\Pages;
use App\Filament\Distributor\Resources\StockResource\RelationManagers\StockBatchesRelationManager;
use App\Models\Product;
use App\Support\BarcodeNormalizer;
use App\Support\Bee2BixConstants;
use BackedEnum;
use Filament\Actions\ViewAction;
use Filament\Infolists\Components\TextEntry;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

class StockResource extends DistributorResourceBase
{
    protected static bool $allowSalesRep = true;

    protected static ?string $model = Product::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-archive-box';

    protected static string | UnitEnum | null $navigationGroup = 'Stock Management';

    protected static ?string $navigationLabel = 'Stock';

    protected static ?string $modelLabel = 'Product Stock';

    protected static ?string $pluralModelLabel = 'Stock Overview';

    protected static ?string $slug = 'stock';

    protected static ?int $navigationSort = 4;

    public static function canCreate(): bool
    {
        return false;
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema
            ->columns(1)
            ->components([
                Section::make('Product Stock Summary')
                    ->columnSpanFull()
                    ->columns(4)
                    ->schema([
                        TextEntry::make('name')->label('Product Name')->weight('bold')->columnSpan(2),
                        TextEntry::make('product_code')->label('Product Code')->placeholder('—'),
                        TextEntry::make('barcode')->label('Barcode')->placeholder('—'),
                        TextEntry::make('category.name')->label('Category')->badge()->color('gray'),
                        TextEntry::make('size_with_dimension')->label('Size / Dimension')->placeholder('—'),
                        TextEntry::make('wholesale_price')->label('Wholesale Price')->money('LKR'),
                        TextEntry::make('stock_quantity')
                            ->label('Total Available Stock')
                            ->badge()
                            ->formatStateUsing(fn ($state): string => rtrim(rtrim(number_format((float) $state, 2, '.', ''), '0'), '.'))
                            ->color(fn (Product $record): string => match (true) {
                                (float) $record->stock_quantity <= 0 => 'danger',
                                (float) $record->stock_quantity <= (float) $record->reorder_level => 'warning',
                                default => 'success',
                            }),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('name')
            ->searchable(false)
            ->modifyQueryUsing(function (Builder $query, $livewire): void {
                $raw = trim((string) ($livewire->searchQuery ?? ''));
                if ($raw === '') {
                    return;
                }

                $cleaned = BarcodeNormalizer::clean($raw) ?? '';
                $candidates = BarcodeNormalizer::candidates($raw);
                $like = '%' . $raw . '%';

                $query->where(function (Builder $sub) use ($like, $cleaned, $candidates): void {
                    $sub->where('name', 'like', $like)
                        ->orWhere('product_code', 'like', $like)
                        ->orWhere('barcode', 'like', $like);

                    if ($cleaned !== '') {
                        $cleanedLike = '%' . $cleaned . '%';
                        $sub->orWhere('barcode', 'like', $cleanedLike)
                            ->orWhere('product_code', 'like', $cleanedLike);
                    }

                    if (count($candidates) > 0) {
                        $sub->orWhereIn('barcode', $candidates);
                    }
                });
            })
            ->recordUrl(fn (Product $record): string => static::getUrl('view', ['record' => $record]))
            ->columns([
                Tables\Columns\TextColumn::make('name')
                    ->label('Product')
                    ->description(function (Product $record): string {
                        $ids = array_filter([
                            $record->product_code ? "Code: {$record->product_code}" : null,
                            $record->barcode ? "Barcode: {$record->barcode}" : null,
                        ]);

                        return implode(' • ', $ids);
                    })
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('category.name')
                    ->label('Category')
                    ->badge()
                    ->color('gray'),

                Tables\Columns\TextColumn::make('size_with_dimension')
                    ->label('Size / Dim.')
                    ->placeholder('—'),

                Tables\Columns\TextColumn::make('stock_batches_count')
                    ->label('GRN Batches')
                    ->counts('stockBatches')
                    ->badge()
                    ->color('info'),

                Tables\Columns\TextColumn::make('stock_quantity')
                    ->label('Total Stock')
                    ->badge()
                    ->formatStateUsing(fn ($state): string => rtrim(rtrim(number_format((float) $state, 2), '0'), '.'))
                    ->color(fn (Product $record): string => match (true) {
                        (float) $record->stock_quantity <= 0 => 'danger',
                        (float) $record->stock_quantity <= (float) $record->reorder_level => 'warning',
                        default => 'success',
                    })
                    ->sortable(),

                Tables\Columns\TextColumn::make('wholesale_price')
                    ->label('Wholesale Price')
                    ->state(function (Product $record): string {
                        if (($record->selling_packaging_type ?? 'unit') !== 'unit' && (float) $record->pack_selling_price > 0) {
                            $label = Bee2BixConstants::PACKAGING_TYPES[$record->selling_packaging_type] ?? ucfirst((string) $record->selling_packaging_type);

                            return 'LKR ' . number_format((float) $record->pack_selling_price, 2) . " / {$label}";
                        }

                        return 'LKR ' . number_format((float) $record->wholesale_price, 2) . ' / Unit';
                    })
                    ->description(fn (Product $record): ?string => (($record->selling_packaging_type ?? 'unit') !== 'unit' && (float) $record->wholesale_price > 0)
                        ? 'LKR ' . number_format((float) $record->wholesale_price, 2) . ' / unit'
                        : null)
                    ->sortable(),
            ])
            ->recordActions([
                ViewAction::make()
                    ->label('View Batches')
                    ->icon('heroicon-o-squares-plus')
                    ->color('primary'),
            ])
            ->emptyStateHeading('No products to track stock for')
            ->emptyStateDescription('Add products and record GRNs to view live product stock and GRN-wise batches.');
    }

    public static function getRelations(): array
    {
        return [
            StockBatchesRelationManager::class,
        ];
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListStock::route('/'),
            'view' => Pages\ViewStock::route('/{record}'),
        ];
    }
}
