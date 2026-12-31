<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\GrnResource\Pages;
use App\Models\Grn;
use App\Models\Product;
use App\Models\PurchaseOrder;
use App\Models\SupplierPayment;
use App\Support\Bee2BixConstants;
use App\Support\DistributorContext;
use App\Support\ProductLookupHelper;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Actions\ViewAction;
use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\Hidden;
use Filament\Forms\Components\Repeater;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Infolists\Components\RepeatableEntry;
use Filament\Infolists\Components\TextEntry;
use Filament\Notifications\Notification;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Components\Utilities\Set;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Str;
use UnitEnum;

class GrnResource extends DistributorResourceBase
{
    protected static ?string $model = Grn::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-document-check';

    protected static string | UnitEnum | null $navigationGroup = 'Stock Management';

    protected static ?string $navigationLabel = 'GRNs';

    protected static ?string $modelLabel = 'GRN';

    protected static ?string $pluralModelLabel = 'GRNs';

    protected static ?string $slug = 'grns';

    protected static ?int $navigationSort = 3;

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->columns(1)
            ->components([
                Section::make('GRN Header Details')
                    ->columnSpanFull()
                    ->columns(3)
                    ->schema([
                        Hidden::make('type')
                            ->default(Grn::TYPE_PURCHASE_ORDER),

                        TextInput::make('grn_invoice_no')
                            ->label('GRN Invoice No')
                            ->required()
                            ->maxLength(60)
                            ->default(fn (): string => Grn::generateInvoiceNo((int) DistributorContext::id())),

                        TextInput::make('purchase_invoice_no')
                            ->label('Purchase Invoice No')
                            ->maxLength(60)
                            ->placeholder('Supplier / PO Invoice No'),

                        DatePicker::make('received_date')
                            ->label('Received Date')
                            ->default(now())
                            ->required(),

                        Select::make('purchase_order_id')
                            ->label('Load from Purchase Order (Optional)')
                            ->options(fn () => PurchaseOrder::forCurrentDistributor()
                                ->where('status', PurchaseOrder::STATUS_PENDING)
                                ->with('supplier')
                                ->latest()
                                ->get()
                                ->mapWithKeys(fn (PurchaseOrder $po) => [
                                    $po->id => "{$po->purchase_invoice_no} — {$po->supplier?->name}",
                                ]))
                            ->searchable()
                            ->live()
                            ->afterStateUpdated(function ($state, Set $set): void {
                                if (blank($state)) {
                                    $set('type', Grn::TYPE_DIRECT);

                                    return;
                                }

                                $po = PurchaseOrder::forCurrentDistributor()
                                    ->with('items.product.measurement')
                                    ->find($state);

                                if (! $po) {
                                    return;
                                }

                                $set('type', Grn::TYPE_PURCHASE_ORDER);
                                $set('supplier_id', $po->supplier_id);
                                $set('purchase_invoice_no', $po->purchase_invoice_no);
                                $set('items', self::mapPurchaseOrderItems($po));
                            }),

                        Select::make('supplier_id')
                            ->label('Select Supplier')
                            ->relationship(
                                name: 'supplier',
                                titleAttribute: 'name',
                                modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor()->where('is_active', true)->orderBy('name'),
                            )
                            ->searchable()
                            ->preload()
                            ->required()
                            ->columnSpan(2),

                        Textarea::make('notes')
                            ->label('Notes')
                            ->rows(2)
                            ->columnSpanFull(),
                    ]),

                Section::make('Received Products & Pricing')
                    ->description('Load product by Barcode or Product Code. Enter Buying Cost AND Distributor Selling Price (per Unit or per Case/Box/Bundle/Card). Stock and Product catalog selling prices update automatically on save.')
                    ->columnSpanFull()
                    ->schema([
                        self::makeItemsRepeater(
                            defaultItems: request()->filled('purchase_order_id') ? 0 : 1,
                        ),
                    ]),
            ]);
    }

    public static function makeItemsRepeater(int $defaultItems = 1): Repeater
    {
        return Repeater::make('items')
            ->label('GRN Line Items')
            ->addActionLabel('+ Add Received Product')
            ->defaultItems($defaultItems)
            ->minItems(1)
            ->columns(12)
            ->schema([
                Hidden::make('product_name'),

                TextInput::make('barcode')
                    ->label('Barcode')
                    ->placeholder('Scan or type barcode')
                    ->extraInputAttributes([
                        'autocomplete' => 'off',
                        'x-on:keydown.enter.prevent' => '$el.blur()',
                    ])
                    ->live(onBlur: true)
                    ->afterStateUpdated(fn (?string $state, Set $set) => ProductLookupHelper::fillByBarcode($state, $set))
                    ->columnSpan(3),

                TextInput::make('product_code')
                    ->label('Product Code')
                    ->placeholder('Product Code')
                    ->live(onBlur: true)
                    ->afterStateUpdated(fn (?string $state, Set $set) => ProductLookupHelper::fillByProductCode($state, $set))
                    ->columnSpan(3),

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
                    ->columnSpan(6),

                TextInput::make('product_size')
                    ->label('Product Size')
                    ->readOnly()
                    ->columnSpan(4),

                TextInput::make('measurement_label')
                    ->label('Dimension')
                    ->readOnly()
                    ->columnSpan(4),

                DatePicker::make('expiry_date')
                    ->label('Expiry Date')
                    ->columnSpan(4),

                Select::make('packaging_type')
                    ->label('Order Unit / Packaging')
                    ->options(Bee2BixConstants::PACKAGING_TYPES)
                    ->default('unit')
                    ->required()
                    ->live()
                    ->afterStateUpdated(function (?string $state, Get $get, Set $set): void {
                        $itemsPerPack = match ($state) {
                            'unit' => 1,
                            'dozen' => 12,
                            default => max(1, (float) ($get('items_per_pack') ?? 1)),
                        };
                        $set('items_per_pack', $itemsPerPack);
                        self::recalculateGrnRow($get, $set, itemsPerPackOverride: $itemsPerPack, packagingOverride: $state ?? 'unit');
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
                        self::recalculateGrnRow($get, $set, packQtyOverride: (float) $state);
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
                        self::recalculateGrnRow($get, $set, itemsPerPackOverride: max(1, (float) $state));
                    })
                    ->columnSpan(3),

                TextInput::make('quantity')
                    ->label('Total Stock Items')
                    ->numeric()
                    ->minValue(0.01)
                    ->default(1)
                    ->readOnly()
                    ->required()
                    ->columnSpan(3),

                TextInput::make('pack_price')
                    ->label(fn (Get $get): string => match ($get('packaging_type')) {
                        'unit', null => 'Buying Cost / Unit (LKR)',
                        default => 'Buying Cost / ' . (Bee2BixConstants::PACKAGING_TYPES[$get('packaging_type')] ?? 'Pack') . ' (LKR)',
                    })
                    ->numeric()
                    ->prefix('LKR')
                    ->minValue(0)
                    ->default(0)
                    ->live(onBlur: true)
                    ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                        $packPrice = (float) $state;
                        $itemsPerPack = max(1, (float) ($get('items_per_pack') ?? 1));
                        $packQty = (float) ($get('pack_quantity') ?? 1);
                        $unitPrice = round($packPrice / $itemsPerPack, 2);

                        $set('unit_price', $unitPrice);
                        $set('total_price', round($packPrice * $packQty, 2));
                    })
                    ->columnSpan(4),

                TextInput::make('unit_price')
                    ->label('Buying Cost / Single Item (LKR)')
                    ->numeric()
                    ->prefix('LKR')
                    ->minValue(0)
                    ->default(0)
                    ->required()
                    ->live(onBlur: true)
                    ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                        $unitPrice = (float) $state;
                        $itemsPerPack = max(1, (float) ($get('items_per_pack') ?? 1));
                        $packQty = (float) ($get('pack_quantity') ?? 1);
                        $totalItems = round($packQty * $itemsPerPack, 2);

                        $set('pack_price', round($unitPrice * $itemsPerPack, 2));
                        $set('quantity', $totalItems);
                        $set('total_price', round($unitPrice * $totalItems, 2));
                    })
                    ->columnSpan(4),

                TextInput::make('total_price')
                    ->label('Total Buying Price (LKR)')
                    ->numeric()
                    ->prefix('LKR')
                    ->readOnly()
                    ->default(0)
                    ->columnSpan(4),

                TextInput::make('selling_pack_price')
                    ->label(fn (Get $get): string => 'Selling Price / ' . (Bee2BixConstants::PACKAGING_TYPES[$get('packaging_type')] ?? 'Pack') . ' (LKR)')
                    ->numeric()
                    ->prefix('LKR')
                    ->minValue(0)
                    ->default(0)
                    ->visible(fn (Get $get): bool => ($get('packaging_type') ?? 'unit') !== 'unit')
                    ->helperText('Wholesale selling price per pack/case/box — auto-updates Products.')
                    ->live(onBlur: true)
                    ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                        $itemsPerPack = max(1, (float) ($get('items_per_pack') ?? 1));
                        $set('selling_unit_price', round((float) $state / $itemsPerPack, 2));
                    })
                    ->columnSpan(6),

                TextInput::make('selling_unit_price')
                    ->label(fn (Get $get): string => ($get('packaging_type') ?? 'unit') === 'unit'
                        ? 'Selling Price / Unit (LKR)'
                        : 'Selling Price / Single Item (LKR)')
                    ->numeric()
                    ->prefix('LKR')
                    ->minValue(0)
                    ->default(0)
                    ->required()
                    ->helperText('Updates the Product catalog wholesale selling price automatically.')
                    ->live(onBlur: true)
                    ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                        $itemsPerPack = max(1, (float) ($get('items_per_pack') ?? 1));
                        $set('selling_pack_price', round((float) $state * $itemsPerPack, 2));
                    })
                    ->columnSpan(fn (Get $get): int => ($get('packaging_type') ?? 'unit') === 'unit' ? 12 : 6),
            ]);
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    public static function mapPurchaseOrderItems(PurchaseOrder $po): array
    {
        $po->loadMissing('items.product.measurement');

        $mapped = [];

        foreach ($po->items as $item) {
            $packagingType = $item->packaging_type ?: 'unit';
            $itemsPerPack = max(1.0, (float) ($item->items_per_pack ?: 1));
            $orderedQty = (float) ($item->ordered_quantity ?: 1);
            $packQty = (float) ($item->pack_quantity ?: 0);

            if ($packagingType === 'unit' && $itemsPerPack <= 1.0 && $packQty <= 1.0 && $orderedQty > 1.0) {
                $packQty = $orderedQty;
            } elseif ($packQty <= 0) {
                $packQty = $orderedQty;
            }

            $totalItems = round($packQty * $itemsPerPack, 2);
            $existingUnitSell = (float) ($item->product?->wholesale_price ?? 0);
            $existingPackSell = $packagingType === 'unit'
                ? $existingUnitSell
                : ((float) ($item->product?->pack_selling_price ?? 0) > 0
                    ? (float) $item->product->pack_selling_price
                    : round($existingUnitSell * $itemsPerPack, 2));

            $mapped[(string) Str::uuid()] = [
                'product_id' => $item->product_id,
                'barcode' => $item->barcode ?? $item->product?->barcode,
                'product_code' => $item->product_code ?? $item->product?->product_code,
                'product_name' => $item->product_name ?: ($item->product?->name ?? ''),
                'product_size' => $item->product_size ?? $item->product?->product_size,
                'measurement_label' => $item->measurement_label ?? $item->product?->measurement?->symbol ?? '',
                'packaging_type' => $packagingType,
                'pack_quantity' => $packQty,
                'items_per_pack' => $itemsPerPack,
                'quantity' => $totalItems,
                'pack_price' => 0,
                'unit_price' => 0,
                'total_price' => 0,
                'selling_pack_price' => $existingPackSell,
                'selling_unit_price' => $existingUnitSell,
                'expiry_date' => null,
            ];
        }

        return $mapped;
    }

    private static function recalculateGrnRow(
        Get $get,
        Set $set,
        ?float $packQtyOverride = null,
        ?float $itemsPerPackOverride = null,
        ?string $packagingOverride = null,
    ): void {
        $packaging = $packagingOverride ?? (string) ($get('packaging_type') ?? 'unit');
        $packQty = $packQtyOverride ?? (float) ($get('pack_quantity') ?? 1);
        $itemsPerPack = $itemsPerPackOverride ?? max(1, (float) ($get('items_per_pack') ?? 1));
        $totalItems = round($packQty * $itemsPerPack, 2);
        $set('quantity', $totalItems);

        $packPrice = (float) ($get('pack_price') ?? 0);
        $unitPrice = (float) ($get('unit_price') ?? 0);

        if ($packPrice > 0) {
            $computedUnit = round($packPrice / $itemsPerPack, 2);
            $set('unit_price', $computedUnit);
            $set('total_price', round($packPrice * $packQty, 2));
        } elseif ($unitPrice > 0) {
            $computedPack = round($unitPrice * $itemsPerPack, 2);
            $set('pack_price', $computedPack);
            $set('total_price', round($unitPrice * $totalItems, 2));
        } else {
            $set('total_price', 0);
        }

        $sellPack = (float) ($get('selling_pack_price') ?? 0);
        $sellUnit = (float) ($get('selling_unit_price') ?? 0);

        if ($packaging === 'unit') {
            $set('selling_pack_price', $sellUnit);
        } elseif ($sellPack > 0) {
            $set('selling_unit_price', round($sellPack / $itemsPerPack, 2));
        } elseif ($sellUnit > 0) {
            $set('selling_pack_price', round($sellUnit * $itemsPerPack, 2));
        }
    }

    public static function formatQty(mixed $value): string
    {
        return rtrim(rtrim(number_format((float) $value, 2, '.', ''), '0'), '.');
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('GRN Summary')
                    ->columnSpanFull()
                    ->columns(4)
                    ->schema([
                        TextEntry::make('grn_invoice_no')->label('GRN Invoice No')->badge()->color('primary'),
                        TextEntry::make('purchase_invoice_no')->label('Purchase Invoice No')->placeholder('—'),
                        TextEntry::make('type')
                            ->label('Source')
                            ->badge()
                            ->formatStateUsing(fn (string $state): string => $state === Grn::TYPE_PURCHASE_ORDER ? 'Purchase Order' : 'Direct GRN')
                            ->color(fn (string $state): string => $state === Grn::TYPE_PURCHASE_ORDER ? 'info' : 'warning'),
                        TextEntry::make('received_date')->label('Received Date')->date('M d, Y'),
                        TextEntry::make('supplier.name')->label('Supplier')->weight('bold')->columnSpan(1),
                        TextEntry::make('total_amount')->label('Total Amount')->money('LKR')->weight('bold'),
                        TextEntry::make('paid_amount')->label('Paid to Supplier')->money('LKR')->color('success'),
                        TextEntry::make('payment_status')
                            ->label('Payment Status')
                            ->badge()
                            ->formatStateUsing(fn (?string $state): string => ucfirst($state ?: Grn::PAYMENT_UNPAID))
                            ->color(fn (?string $state): string => match ($state) {
                                Grn::PAYMENT_PAID => 'success',
                                Grn::PAYMENT_PARTIAL => 'warning',
                                default => 'danger',
                            }),
                        TextEntry::make('notes')->placeholder('No notes')->columnSpanFull(),
                    ]),

                Section::make('Received Stock Items (GRN Batch Lines)')
                    ->columnSpanFull()
                    ->schema([
                        RepeatableEntry::make('items')
                            ->hiddenLabel()
                            ->columns(7)
                            ->schema([
                                TextEntry::make('product_name')->label('Product Name')->weight('bold')->columnSpan(2),
                                TextEntry::make('packaging_type')
                                    ->label('Pack Breakdown')
                                    ->formatStateUsing(function ($state, $record): string {
                                        $label = Bee2BixConstants::PACKAGING_TYPES[$state ?? 'unit'] ?? ucfirst((string) $state);
                                        if (($state ?? 'unit') === 'unit') {
                                            return self::formatQty($record->quantity) . ' Unit(s)';
                                        }

                                        return self::formatQty($record->pack_quantity)
                                            . " {$label} × "
                                            . self::formatQty($record->items_per_pack);
                                    }),
                                TextEntry::make('quantity')
                                    ->label('Total Items')
                                    ->badge()
                                    ->color('success')
                                    ->formatStateUsing(fn ($state): string => self::formatQty($state)),
                                TextEntry::make('unit_price')->label('Item Cost')->money('LKR'),
                                TextEntry::make('selling_unit_price')
                                    ->label('Selling Price')
                                    ->formatStateUsing(function ($state, $record): string {
                                        if (($record->packaging_type ?? 'unit') !== 'unit' && (float) $record->selling_pack_price > 0) {
                                            $label = Bee2BixConstants::PACKAGING_TYPES[$record->packaging_type] ?? ucfirst((string) $record->packaging_type);

                                            return 'LKR ' . number_format((float) $record->selling_pack_price, 2) . " / {$label} (LKR " . number_format((float) $state, 2) . '/ea)';
                                        }

                                        return (float) $state > 0
                                            ? 'LKR ' . number_format((float) $state, 2) . ' / Unit'
                                            : '—';
                                    }),
                                TextEntry::make('total_price')->label('Total Cost')->money('LKR')->weight('bold'),
                            ]),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('created_at', 'desc')
            ->columns([
                Tables\Columns\TextColumn::make('grn_invoice_no')
                    ->label('GRN Invoice No')
                    ->badge()
                    ->color('primary')
                    ->searchable()
                    ->sortable()
                    ->copyable(),

                Tables\Columns\ViewColumn::make('purchase_invoice_no')
                    ->label('PO Invoice No')
                    ->view('filament.distributor.tables.columns.grn-source')
                    ->searchable(['purchase_invoice_no']),

                Tables\Columns\TextColumn::make('supplier.name')
                    ->label('Supplier')
                    ->searchable()
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('items_count')
                    ->label('Items')
                    ->counts('items')
                    ->badge()
                    ->color('gray'),

                Tables\Columns\TextColumn::make('total_amount')
                    ->label('Total Amount')
                    ->money('LKR')
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('payment_status')
                    ->label('Payment')
                    ->badge()
                    ->formatStateUsing(fn (?string $state): string => ucfirst($state ?: Grn::PAYMENT_UNPAID))
                    ->description(fn (Grn $record): ?string => $record->payment_status === Grn::PAYMENT_PARTIAL
                        ? 'Bal: LKR ' . number_format($record->balance_due, 2)
                        : null)
                    ->color(fn (?string $state): string => match ($state) {
                        Grn::PAYMENT_PAID => 'success',
                        Grn::PAYMENT_PARTIAL => 'warning',
                        default => 'danger',
                    })
                    ->sortable(),

                Tables\Columns\TextColumn::make('received_date')
                    ->label('Received Date')
                    ->date('M d, Y')
                    ->sortable(),
            ])
            ->filters([
                SelectFilter::make('type')
                    ->label('Source')
                    ->options([
                        Grn::TYPE_PURCHASE_ORDER => 'Purchase Order GRN',
                        Grn::TYPE_DIRECT => 'Direct GRN',
                    ]),
                SelectFilter::make('payment_status')
                    ->label('Payment Status')
                    ->options([
                        Grn::PAYMENT_UNPAID => 'Unpaid',
                        Grn::PAYMENT_PARTIAL => 'Partial',
                        Grn::PAYMENT_PAID => 'Paid',
                    ]),
            ])
            ->recordActions([
                static::makePaySupplierAction(),
                ViewAction::make()->color('gray'),
                static::makeDownloadPdfAction(),
                static::makePrintPdfAction(),
            ])
            ->emptyStateHeading('No GRNs recorded yet')
            ->emptyStateDescription('Receive goods via a Purchase Order or Direct GRN to automatically update batch-wise stock.');
    }

    public static function makePaySupplierAction(): Action
    {
        return Action::make('paySupplier')
            ->label('Pay')
            ->icon('heroicon-o-credit-card')
            ->color('success')
            ->visible(fn (Grn $record): bool => (float) $record->total_amount > 0 && $record->payment_status !== Grn::PAYMENT_PAID)
            ->modalHeading(fn (Grn $record): string => "Pay Supplier — {$record->grn_invoice_no}")
            ->modalDescription(fn (Grn $record): string => "Supplier: {$record->supplier?->name} • Total: LKR " . number_format((float) $record->total_amount, 2) . ' • Balance Due: LKR ' . number_format($record->balance_due, 2))
            ->schema([
                TextInput::make('amount')
                    ->label('Amount Paid (LKR)')
                    ->numeric()
                    ->prefix('LKR')
                    ->minValue(0.01)
                    ->default(fn (Grn $record): float => $record->balance_due)
                    ->required(),

                Select::make('payment_method')
                    ->label('Payment Method')
                    ->options([
                        SupplierPayment::METHOD_BANK_TRANSFER => 'Bank Transfer / Deposit',
                        SupplierPayment::METHOD_CASH => 'Cash Payment',
                        SupplierPayment::METHOD_CHEQUE => 'Cheque',
                    ])
                    ->default(SupplierPayment::METHOD_BANK_TRANSFER)
                    ->required(),

                DatePicker::make('payment_date')
                    ->label('Payment Date')
                    ->default(now())
                    ->required(),

                TextInput::make('cheque_or_slip_ref')
                    ->label('Cheque No / Bank Ref (Optional)')
                    ->maxLength(80),

                FileUpload::make('payment_slip')
                    ->label('Payment Slip / Receipt (Optional)')
                    ->disk(\App\Support\MediaStorage::disk())
                    ->directory('supplier-payment-slips')
                    ->image()
                    ->maxSize(2048),

                Textarea::make('notes')
                    ->label('Notes')
                    ->rows(2),
            ])
            ->action(function (Grn $record, array $data): void {
                $payment = SupplierPayment::create([
                    'distributor_id' => $record->distributor_id,
                    'supplier_id' => $record->supplier_id,
                    'grn_id' => $record->id,
                    'amount' => round((float) $data['amount'], 2),
                    'payment_method' => $data['payment_method'],
                    'payment_date' => $data['payment_date'],
                    'cheque_or_slip_ref' => $data['cheque_or_slip_ref'] ?? null,
                    'payment_slip' => $data['payment_slip'] ?? null,
                    'notes' => $data['notes'] ?? null,
                ]);

                Notification::make()
                    ->title('Supplier Payment Recorded')
                    ->body("Payment {$payment->payment_reference} (LKR " . number_format((float) $payment->amount, 2) . ") recorded for {$record->supplier?->name}.")
                    ->success()
                    ->send();
            });
    }

    public static function makeDownloadPdfAction(): Action
    {
        return Action::make('downloadPdf')
            ->label('Download')
            ->icon('heroicon-o-arrow-down-tray')
            ->color('primary')
            ->url(fn (Grn $record): string => route('distributor.grns.pdf', ['grn' => $record->id, 'mode' => 'download']));
    }

    public static function makePrintPdfAction(): Action
    {
        return Action::make('printPdf')
            ->label('Print')
            ->icon('heroicon-o-printer')
            ->color('info')
            ->openUrlInNewTab()
            ->url(fn (Grn $record): string => route('distributor.grns.pdf', ['grn' => $record->id, 'mode' => 'print']));
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListGrns::route('/'),
            'create' => Pages\CreateGrn::route('/create'),
            'view' => Pages\ViewGrn::route('/{record}'),
        ];
    }
}
