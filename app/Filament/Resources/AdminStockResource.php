<?php

namespace App\Filament\Resources;

use App\Filament\Resources\AdminStockResource\Pages;
use App\Models\Distributor;
use App\Models\Product;
use App\Support\Bee2BixConstants;
use BackedEnum;
use Filament\Actions\ViewAction;
use Filament\Infolists\Components\RepeatableEntry;
use Filament\Infolists\Components\TextEntry;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Grouping\Group;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

class AdminStockResource extends Resource
{
    protected static ?string $model = Product::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-archive-box';

    protected static string | UnitEnum | null $navigationGroup = 'Inventory & Supply';

    protected static ?string $navigationLabel = 'Product Stocks';

    protected static ?string $modelLabel = 'Distributor Product Stock';

    protected static ?string $pluralModelLabel = 'Distributor Product Stocks';

    protected static ?string $slug = 'product-stocks';

    protected static ?int $navigationSort = 2;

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
                        TextEntry::make('distributor.business_name')->label('Distributor')->badge()->color('primary'),
                        TextEntry::make('name')->label('Product Name')->weight('bold')->columnSpan(2),
                        TextEntry::make('stock_quantity')
                            ->label('Available Stock')
                            ->badge()
                            ->formatStateUsing(fn ($state): string => rtrim(rtrim(number_format((float) $state, 2, '.', ''), '0'), '.'))
                            ->color(fn (Product $record): string => match (true) {
                                (float) $record->stock_quantity <= 0 => 'danger',
                                (float) $record->stock_quantity <= (float) $record->reorder_level => 'warning',
                                default => 'success',
                            }),
                        TextEntry::make('product_code')->label('Product Code')->placeholder('—'),
                        TextEntry::make('barcode')->label('Barcode')->placeholder('—'),
                        TextEntry::make('category.name')->label('Category')->placeholder('—'),
                        TextEntry::make('wholesale_price')->label('Wholesale Price')->money('LKR'),
                    ]),

                Section::make('GRN Stock Batches')
                    ->columnSpanFull()
                    ->schema([
                        RepeatableEntry::make('stockBatches')
                            ->hiddenLabel()
                            ->columns(6)
                            ->schema([
                                TextEntry::make('grn_invoice_no')->label('GRN No')->badge()->color('primary'),
                                TextEntry::make('supplier.name')->label('Supplier')->placeholder('—'),
                                TextEntry::make('received_date')->label('Received')->date('M d, Y'),
                                TextEntry::make('unit_cost')->label('Buy Cost')->money('LKR'),
                                TextEntry::make('received_quantity')
                                    ->label('Received')
                                    ->formatStateUsing(fn ($state): string => rtrim(rtrim(number_format((float) $state, 2, '.', ''), '0'), '.')),
                                TextEntry::make('remaining_quantity')
                                    ->label('Remaining')
                                    ->badge()
                                    ->color('success')
                                    ->formatStateUsing(fn ($state): string => rtrim(rtrim(number_format((float) $state, 2, '.', ''), '0'), '.')),
                            ]),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('stock_quantity', 'asc')
            ->groups([
                Group::make('distributor.business_name')
                    ->label('Distributor')
                    ->collapsible(),
            ])
            ->defaultGroup('distributor.business_name')
            ->modifyQueryUsing(fn ($query) => $query->with(['distributor', 'category', 'brand', 'measurement'])->withCount('stockBatches'))
            ->columns([
                Tables\Columns\TextColumn::make('distributor.business_name')
                    ->label('Distributor')
                    ->badge()
                    ->color('primary')
                    ->searchable()
                    ->sortable(),

                Tables\Columns\TextColumn::make('name')
                    ->label('Product')
                    ->description(function (Product $record): string {
                        return implode(' • ', array_filter([
                            $record->size_with_dimension ?: null,
                            $record->product_code ? "Code: {$record->product_code}" : null,
                            $record->barcode ? "Barcode: {$record->barcode}" : null,
                        ]));
                    })
                    ->searchable(['name', 'product_code', 'barcode'])
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('category.name')
                    ->label('Category')
                    ->badge()
                    ->color('gray'),

                Tables\Columns\TextColumn::make('stock_batches_count')
                    ->label('Batches')
                    ->badge()
                    ->color('info'),

                Tables\Columns\TextColumn::make('stock_quantity')
                    ->label('Stock Qty')
                    ->badge()
                    ->formatStateUsing(fn ($state): string => rtrim(rtrim(number_format((float) $state, 2, '.', ''), '0'), '.'))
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
                    ->sortable(),
            ])
            ->filters([
                SelectFilter::make('distributor_id')
                    ->label('Distributor')
                    ->options(fn () => Distributor::orderBy('business_name')->pluck('business_name', 'id')->all())
                    ->searchable(),
                SelectFilter::make('stock_level')
                    ->label('Stock Status')
                    ->options([
                        'out' => 'Out of Stock',
                        'low' => 'Low Stock (≤ Reorder)',
                        'in' => 'In Stock',
                    ])
                    ->query(function (Builder $query, array $data): Builder {
                        return match ($data['value'] ?? null) {
                            'out' => $query->where('stock_quantity', '<=', 0),
                            'low' => $query->where('stock_quantity', '>', 0)->whereColumn('stock_quantity', '<=', 'reorder_level'),
                            'in' => $query->whereColumn('stock_quantity', '>', 'reorder_level'),
                            default => $query,
                        };
                    }),
            ])
            ->recordActions([
                ViewAction::make()->label('Batches')->color('gray'),
            ])
            ->emptyStateHeading('No distributor product stocks yet');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListAdminStocks::route('/'),
            'view' => Pages\ViewAdminStock::route('/{record}'),
        ];
    }
}
