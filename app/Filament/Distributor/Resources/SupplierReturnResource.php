<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\SupplierReturnResource\Pages;
use App\Models\Product;
use App\Models\StockBatch;
use App\Models\SupplierReturn;
use BackedEnum;
use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Components\Utilities\Set;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

class SupplierReturnResource extends DistributorResourceBase
{
    protected static ?string $model = SupplierReturn::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-arrow-uturn-left';

    protected static string | UnitEnum | null $navigationGroup = 'Returns';

    protected static ?string $navigationLabel = 'Supplier Returns';

    protected static ?int $navigationSort = 1;

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Return to Supplier')
                    ->description('Recording a supplier return deducts the returned quantity from the selected GRN batch (or FIFO batches).')
                    ->columns(2)
                    ->schema([
                        Select::make('supplier_id')
                            ->label('Supplier')
                            ->relationship(
                                name: 'supplier',
                                titleAttribute: 'name',
                                modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor()->orderBy('name'),
                            )
                            ->searchable()
                            ->preload()
                            ->required()
                            ->live(),

                        Select::make('product_id')
                            ->label('Product')
                            ->options(fn () => Product::forCurrentDistributor()
                                ->orderBy('name')
                                ->get()
                                ->mapWithKeys(fn (Product $p) => [
                                    $p->id => "{$p->name} (Stock: " . rtrim(rtrim(number_format((float) $p->stock_quantity, 2), '0'), '.') . ')',
                                ]))
                            ->searchable()
                            ->required()
                            ->live(),

                        Select::make('stock_batch_id')
                            ->label('GRN Batch (Optional — FIFO if blank)')
                            ->options(function (Get $get): array {
                                $productId = $get('product_id');
                                if (blank($productId)) {
                                    return [];
                                }

                                return StockBatch::forCurrentDistributor()
                                    ->where('product_id', $productId)
                                    ->where('remaining_quantity', '>', 0)
                                    ->when($get('supplier_id'), fn (Builder $q, $supId) => $q->where('supplier_id', $supId))
                                    ->latest('received_date')
                                    ->get()
                                    ->mapWithKeys(fn (StockBatch $b) => [
                                        $b->id => "{$b->grn_invoice_no} — Rem: {$b->remaining_quantity} @ LKR {$b->unit_cost}",
                                    ])
                                    ->all();
                            })
                            ->live()
                            ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                                if ($batch = StockBatch::find($state)) {
                                    $set('grn_id', $batch->grn_id);
                                    $set('unit_cost', (float) $batch->unit_cost);
                                    $set('total_amount', round((float) $batch->unit_cost * (float) ($get('quantity') ?? 1), 2));
                                }
                            }),

                        DatePicker::make('return_date')
                            ->label('Return Date')
                            ->default(now())
                            ->required(),

                        TextInput::make('quantity')
                            ->label('Return Quantity')
                            ->numeric()
                            ->minValue(0.01)
                            ->default(1)
                            ->required()
                            ->live(onBlur: true)
                            ->afterStateUpdated(fn ($state, Get $get, Set $set) => $set('total_amount', round((float) $state * (float) ($get('unit_cost') ?? 0), 2))),

                        TextInput::make('unit_cost')
                            ->label('Unit Cost (LKR)')
                            ->numeric()
                            ->prefix('LKR')
                            ->minValue(0)
                            ->default(0)
                            ->required()
                            ->live(onBlur: true)
                            ->afterStateUpdated(fn ($state, Get $get, Set $set) => $set('total_amount', round((float) $state * (float) ($get('quantity') ?? 0), 2))),

                        TextInput::make('total_amount')
                            ->label('Total Return Value (LKR)')
                            ->numeric()
                            ->prefix('LKR')
                            ->readOnly()
                            ->default(0),

                        TextInput::make('reason')
                            ->label('Reason for Return')
                            ->required()
                            ->maxLength(255)
                            ->placeholder('e.g., Damaged carton, Expired batch, Wrong item'),

                        Textarea::make('notes')
                            ->label('Notes')
                            ->rows(2)
                            ->columnSpanFull(),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('created_at', 'desc')
            ->columns([
                Tables\Columns\TextColumn::make('return_no')
                    ->label('Return No')
                    ->badge()
                    ->color('primary')
                    ->searchable(),

                Tables\Columns\TextColumn::make('supplier.name')
                    ->label('Supplier')
                    ->searchable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('product.name')
                    ->label('Product')
                    ->description(fn (SupplierReturn $record): ?string => $record->stockBatch?->grn_invoice_no
                        ? "Batch: {$record->stockBatch->grn_invoice_no}"
                        : 'FIFO Deduction')
                    ->searchable(),

                Tables\Columns\TextColumn::make('quantity')
                    ->label('Qty')
                    ->badge()
                    ->color('warning'),

                Tables\Columns\TextColumn::make('total_amount')
                    ->label('Value')
                    ->money('LKR')
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('reason')
                    ->label('Reason')
                    ->limit(30),

                Tables\Columns\TextColumn::make('return_date')
                    ->label('Date')
                    ->date('M d, Y')
                    ->sortable(),
            ])
            ->emptyStateHeading('No supplier returns recorded')
            ->emptyStateDescription('Record damaged or expired items returned back to suppliers.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListSupplierReturns::route('/'),
            'create' => Pages\CreateSupplierReturn::route('/create'),
        ];
    }
}
