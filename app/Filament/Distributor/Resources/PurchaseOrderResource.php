<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\PurchaseOrderResource\Pages;
use App\Models\Product;
use App\Models\PurchaseOrder;
use App\Support\Bee2BixConstants;
use App\Support\DistributorContext;
use App\Support\ProductLookupHelper;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Actions\DeleteAction;
use Filament\Actions\EditAction;
use Filament\Actions\ViewAction;
use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\Hidden;
use Filament\Forms\Components\Repeater;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Infolists\Components\RepeatableEntry;
use Filament\Infolists\Components\TextEntry;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Components\Utilities\Set;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

class PurchaseOrderResource extends DistributorResourceBase
{
    protected static ?string $model = PurchaseOrder::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-clipboard-document-list';

    protected static string | UnitEnum | null $navigationGroup = 'Stock Management';

    protected static ?string $navigationLabel = 'Purchase Orders';

    protected static ?int $navigationSort = 1;

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->columns(1)
            ->components([
                Section::make('Purchase Order Details')
                    ->columnSpanFull()
                    ->columns(2)
                    ->schema([
                        TextInput::make('purchase_invoice_no')
                            ->label('Purchase Invoice No')
                            ->required()
                            ->maxLength(60)
                            ->default(fn (): string => PurchaseOrder::generateInvoiceNo((int) DistributorContext::id())),

                        Select::make('supplier_id')
                            ->label('Select Supplier')
                            ->relationship(
                                name: 'supplier',
                                titleAttribute: 'name',
                                modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor()->where('is_active', true)->orderBy('name'),
                            )
                            ->searchable()
                            ->preload()
                            ->required(),

                        DatePicker::make('order_date')
                            ->label('Order Date')
                            ->default(now())
                            ->required(),

                        DatePicker::make('expected_date')
                            ->label('Expected Delivery Date'),

                        Textarea::make('notes')
                            ->label('Notes')
                            ->rows(2)
                            ->columnSpanFull(),
                    ]),

                Section::make('Select Products')
                    ->description('Enter a Barcode or Product Code (or pick from Product Name) to auto-load Size and Dimension. Choose Unit, Case, Box, Card, etc. to calculate total single items automatically.')
                    ->columnSpanFull()
                    ->schema([
                        Repeater::make('items')
                            ->relationship()
                            ->label('Order Line Items')
                            ->addActionLabel('+ Add Product Line')
                            ->minItems(1)
                            ->columns(12)
                            ->schema([
                                Hidden::make('product_name'),

                                TextInput::make('barcode')
                                    ->label('Barcode (Optional)')
                                    ->placeholder('Scan or type barcode')
                                    ->extraInputAttributes([
                                        'autocomplete' => 'off',
                                        'x-on:keydown.enter.prevent' => '$el.blur()',
                                    ])
                                    ->live(onBlur: true)
                                    ->afterStateUpdated(fn (?string $state, Set $set) => ProductLookupHelper::fillByBarcode($state, $set))
                                    ->columnSpan(2),

                                TextInput::make('product_code')
                                    ->label('Product Code (Optional)')
                                    ->placeholder('Type code')
                                    ->live(onBlur: true)
                                    ->afterStateUpdated(fn (?string $state, Set $set) => ProductLookupHelper::fillByProductCode($state, $set))
                                    ->columnSpan(2),

                                Select::make('product_id')
                                    ->label('Product Name')
                                    ->options(fn () => Product::forCurrentDistributor()
                                        ->orderBy('name')
                                        ->get()
                                        ->mapWithKeys(fn (Product $p) => [
                                            $p->id => trim("{$p->name}" . ($p->product_code ? " ({$p->product_code})" : '')),
                                        ]))
                                    ->searchable()
                                    ->required()
                                    ->live()
                                    ->afterStateUpdated(fn ($state, Set $set) => ProductLookupHelper::fillByProductId($state, $set))
                                    ->columnSpan(4),

                                TextInput::make('product_size')
                                    ->label('Product Size')
                                    ->readOnly()
                                    ->columnSpan(2),

                                TextInput::make('measurement_label')
                                    ->label('Dimension')
                                    ->readOnly()
                                    ->columnSpan(2),

                                Select::make('packaging_type')
                                    ->label('Order Unit / Packaging')
                                    ->options(Bee2BixConstants::PACKAGING_TYPES)
                                    ->default('unit')
                                    ->required()
                                    ->live()
                                    ->afterStateUpdated(function (?string $state, Get $get, Set $set): void {
                                        $packQty = max(0.01, (float) ($get('pack_quantity') ?? 1));
                                        $itemsPerPack = match ($state) {
                                            'unit' => 1,
                                            'dozen' => 12,
                                            default => max(1, (float) ($get('items_per_pack') ?? 1)),
                                        };
                                        $set('items_per_pack', $itemsPerPack);
                                        $set('ordered_quantity', round($packQty * $itemsPerPack, 2));
                                    })
                                    ->columnSpan(3),

                                TextInput::make('pack_quantity')
                                    ->label(function (Get $get): string {
                                        $type = $get('packaging_type');
                                        if (! $type || $type === 'unit') {
                                            return 'Qty (Units)';
                                        }
                                        $label = Bee2BixConstants::PACKAGING_TYPES[$type] ?? 'Pack';
                                        $plural = preg_match('/(s|x|ch|sh)$/i', $label) ? "{$label}es" : "{$label}s";

                                        return "Qty ({$plural})";
                                    })
                                    ->numeric()
                                    ->minValue(0.01)
                                    ->default(1)
                                    ->required()
                                    ->live(onBlur: true)
                                    ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                                        $itemsPerPack = max(1, (float) ($get('items_per_pack') ?? 1));
                                        $set('ordered_quantity', round((float) $state * $itemsPerPack, 2));
                                    })
                                    ->columnSpan(3),

                                TextInput::make('items_per_pack')
                                    ->label(function (Get $get): string {
                                        $dim = strtolower(trim((string) ($get('measurement_label') ?? '')));
                                        $unitWord = in_array($dim, ['kg', 'l'], true) ? strtoupper($dim) : 'Items';
                                        $type = $get('packaging_type');

                                        return (! $type || $type === 'unit')
                                            ? "{$unitWord} / Unit"
                                            : "{$unitWord} per " . (Bee2BixConstants::PACKAGING_TYPES[$type] ?? 'Pack');
                                    })
                                    ->numeric()
                                    ->minValue(1)
                                    ->default(1)
                                    ->required()
                                    ->readOnly(fn (Get $get): bool => ($get('packaging_type') ?? 'unit') === 'unit')
                                    ->live(onBlur: true)
                                    ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                                        $packQty = (float) ($get('pack_quantity') ?? 1);
                                        $itemsPerPack = max(1, (float) $state);
                                        $set('ordered_quantity', round($packQty * $itemsPerPack, 2));
                                    })
                                    ->columnSpan(3),

                                TextInput::make('ordered_quantity')
                                    ->label('Total Single Items')
                                    ->numeric()
                                    ->default(1)
                                    ->readOnly()
                                    ->required()
                                    ->columnSpan(3),
                            ]),
                    ]),
            ]);
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Purchase Order Summary')
                    ->columnSpanFull()
                    ->columns(4)
                    ->schema([
                        TextEntry::make('purchase_invoice_no')->label('Purchase Invoice No')->badge()->color('primary'),
                        TextEntry::make('supplier.name')->label('Supplier')->weight('bold'),
                        TextEntry::make('order_date')->label('Order Date')->date('M d, Y'),
                        TextEntry::make('status')
                            ->badge()
                            ->formatStateUsing(fn (string $state): string => ucfirst($state))
                            ->color(fn (string $state): string => match ($state) {
                                PurchaseOrder::STATUS_RECEIVED => 'success',
                                PurchaseOrder::STATUS_CANCELLED => 'danger',
                                default => 'warning',
                            }),
                        TextEntry::make('notes')->columnSpanFull()->placeholder('No notes'),
                    ]),

                Section::make('Ordered Products')
                    ->columnSpanFull()
                    ->schema([
                        RepeatableEntry::make('items')
                            ->hiddenLabel()
                            ->columns(6)
                            ->schema([
                                TextEntry::make('product_name')->label('Product Name')->weight('bold')->columnSpan(2),
                                TextEntry::make('product_size')->label('Size')->placeholder('—'),
                                TextEntry::make('measurement_label')->label('Dim.')->placeholder('—'),
                                TextEntry::make('packaging_type')
                                    ->label('Pack Breakdown')
                                    ->formatStateUsing(function ($state, $record): string {
                                        $label = Bee2BixConstants::PACKAGING_TYPES[$state ?? 'unit'] ?? ucfirst((string) $state);
                                        if (($state ?? 'unit') === 'unit') {
                                            return rtrim(rtrim(number_format((float) $record->ordered_quantity, 2), '0'), '.') . ' Unit(s)';
                                        }

                                        return rtrim(rtrim(number_format((float) $record->pack_quantity, 2), '0'), '.')
                                            . " {$label} × "
                                            . rtrim(rtrim(number_format((float) $record->items_per_pack, 2), '0'), '.');
                                    }),
                                TextEntry::make('ordered_quantity')
                                    ->label('Total Items')
                                    ->badge()
                                    ->color('info')
                                    ->formatStateUsing(fn ($state): string => rtrim(rtrim(number_format((float) $state, 2, '.', ''), '0'), '.')),
                            ]),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('created_at', 'desc')
            ->columns([
                Tables\Columns\TextColumn::make('purchase_invoice_no')
                    ->label('Purchase Invoice No')
                    ->badge()
                    ->color('primary')
                    ->searchable()
                    ->sortable()
                    ->copyable(),

                Tables\Columns\TextColumn::make('supplier.name')
                    ->label('Supplier')
                    ->searchable()
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('items_count')
                    ->label('Products')
                    ->counts('items')
                    ->badge()
                    ->color('gray'),

                Tables\Columns\TextColumn::make('order_date')
                    ->label('Order Date')
                    ->date('M d, Y')
                    ->sortable(),

                Tables\Columns\TextColumn::make('status')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => ucfirst($state))
                    ->color(fn (string $state): string => match ($state) {
                        PurchaseOrder::STATUS_RECEIVED => 'success',
                        PurchaseOrder::STATUS_CANCELLED => 'danger',
                        default => 'warning',
                    })
                    ->sortable(),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->options([
                        PurchaseOrder::STATUS_PENDING => 'Pending',
                        PurchaseOrder::STATUS_RECEIVED => 'Received (GRN Created)',
                        PurchaseOrder::STATUS_CANCELLED => 'Cancelled',
                    ]),
            ])
            ->recordActions([
                Action::make('loadToGrn')
                    ->label('Create GRN')
                    ->icon('heroicon-o-arrow-down-tray')
                    ->color('success')
                    ->visible(fn (PurchaseOrder $record): bool => $record->status === PurchaseOrder::STATUS_PENDING)
                    ->url(fn (PurchaseOrder $record): string => GrnResource::getUrl('create', [
                        'purchase_order_id' => $record->id,
                    ])),

                ViewAction::make()->color('gray'),
                EditAction::make()
                    ->visible(fn (PurchaseOrder $record): bool => $record->status === PurchaseOrder::STATUS_PENDING),
                DeleteAction::make()
                    ->visible(fn (PurchaseOrder $record): bool => $record->status === PurchaseOrder::STATUS_PENDING),
            ])
            ->emptyStateHeading('No purchase orders yet')
            ->emptyStateDescription('Create a Purchase Order for your supplier, then load it directly into GRN once goods arrive.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListPurchaseOrders::route('/'),
            'create' => Pages\CreatePurchaseOrder::route('/create'),
            'view' => Pages\ViewPurchaseOrder::route('/{record}'),
            'edit' => Pages\EditPurchaseOrder::route('/{record}/edit'),
        ];
    }
}
