<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\OrderResource\Pages;
use App\Models\Order;
use App\Models\Product;
use App\Models\SalesRep;
use App\Services\InventoryService;
use App\Support\DistributorContext;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Actions\ViewAction;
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
use RuntimeException;
use UnitEnum;

class OrderResource extends DistributorResourceBase
{
    protected static bool $allowSalesRep = true;

    protected static ?string $model = Order::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-shopping-bag';

    protected static string | UnitEnum | null $navigationGroup = 'Orders & Payments';

    protected static ?string $navigationLabel = 'Orders';

    protected static ?int $navigationSort = 1;

    public static function getEloquentQuery(): Builder
    {
        $query = parent::getEloquentQuery();

        if (DistributorContext::isSalesRep()) {
            $repId = DistributorContext::currentSalesRep()?->id;
            $query->where('sales_rep_id', $repId ?? 0);
        }

        return $query;
    }

    public static function getNavigationBadge(): ?string
    {
        if (DistributorContext::isSalesRep()) {
            $repId = DistributorContext::currentSalesRep()?->id;
            $deliveries = static::getModel()::forCurrentDistributor()
                ->where('sales_rep_id', $repId ?? 0)
                ->where('status', Order::STATUS_OUT_FOR_DELIVERY)
                ->count();

            return $deliveries > 0 ? (string) $deliveries : null;
        }

        $pending = static::getModel()::forCurrentDistributor()
            ->where('status', Order::STATUS_PENDING)
            ->count();

        return $pending > 0 ? (string) $pending : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'warning';
    }

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Order Details')
                    ->columns(3)
                    ->schema([
                        Select::make('shop_id')
                            ->label('Retail Shop')
                            ->relationship(
                                name: 'shop',
                                titleAttribute: 'shop_name',
                                modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor()->orderBy('shop_name'),
                            )
                            ->searchable()
                            ->preload()
                            ->required(),

                        Select::make('payment_method')
                            ->label('Payment Method')
                            ->options([
                                Order::PAYMENT_COD => 'Cash on Delivery (COD)',
                                Order::PAYMENT_CREDIT => 'Credit (On Shop Credit Limit)',
                            ])
                            ->default(Order::PAYMENT_COD)
                            ->required(),

                        Select::make('sales_rep_id')
                            ->label('Assigned Sales Rep (Optional)')
                            ->relationship(
                                name: 'salesRep',
                                titleAttribute: 'name',
                                modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor()->where('is_active', true)->orderBy('name'),
                            )
                            ->default(fn () => DistributorContext::isSalesRep() ? DistributorContext::currentSalesRep()?->id : null)
                            ->disabled(fn (): bool => DistributorContext::isSalesRep())
                            ->dehydrated(true)
                            ->searchable()
                            ->preload(),

                        Textarea::make('notes')
                            ->rows(2)
                            ->columnSpanFull(),
                    ]),

                Section::make('Order Items')
                    ->schema([
                        Repeater::make('items')
                            ->relationship()
                            ->label('Products')
                            ->addActionLabel('+ Add Product')
                            ->minItems(1)
                            ->columns(12)
                            ->schema([
                                Select::make('product_id')
                                    ->label('Product')
                                    ->options(fn () => Product::forCurrentDistributor()
                                        ->where('is_active', true)
                                        ->orderBy('name')
                                        ->get()
                                        ->mapWithKeys(fn (Product $p) => [
                                            $p->id => "{$p->name} (Stock: " . rtrim(rtrim(number_format((float) $p->stock_quantity, 2), '0'), '.') . ' • LKR ' . number_format((float) $p->wholesale_price, 2) . ')',
                                        ]))
                                    ->searchable()
                                    ->required()
                                    ->live()
                                    ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                                        if ($product = Product::find($state)) {
                                            $qty = (float) ($get('quantity') ?? 1);
                                            $price = (float) $product->wholesale_price;
                                            $disc = (float) $product->discount_percentage;
                                            $lineTotal = round($price * (1 - $disc / 100) * $qty, 2);

                                            $set('product_name', $product->name);
                                            $set('unit_price', $price);
                                            $set('discount_percentage', $disc);
                                            $set('line_total', $lineTotal);
                                        }
                                    })
                                    ->columnSpan(5),

                                TextInput::make('product_name')
                                    ->label('Product Name')
                                    ->readOnly()
                                    ->required()
                                    ->columnSpan(3),

                                TextInput::make('unit_price')
                                    ->label('Unit Price')
                                    ->numeric()
                                    ->prefix('LKR')
                                    ->required()
                                    ->live(onBlur: true)
                                    ->afterStateUpdated(fn ($state, Get $get, Set $set) => $set(
                                        'line_total',
                                        round((float) $state * (1 - ((float) ($get('discount_percentage') ?? 0) / 100)) * (float) ($get('quantity') ?? 1), 2),
                                    ))
                                    ->columnSpan(2),

                                TextInput::make('discount_percentage')
                                    ->label('Disc %')
                                    ->numeric()
                                    ->default(0)
                                    ->minValue(0)
                                    ->maxValue(100)
                                    ->live(onBlur: true)
                                    ->afterStateUpdated(fn ($state, Get $get, Set $set) => $set(
                                        'line_total',
                                        round((float) ($get('unit_price') ?? 0) * (1 - ((float) $state / 100)) * (float) ($get('quantity') ?? 1), 2),
                                    ))
                                    ->columnSpan(2),

                                TextInput::make('quantity')
                                    ->label('Qty')
                                    ->numeric()
                                    ->minValue(0.01)
                                    ->default(1)
                                    ->required()
                                    ->live(onBlur: true)
                                    ->afterStateUpdated(fn ($state, Get $get, Set $set) => $set(
                                        'line_total',
                                        round((float) ($get('unit_price') ?? 0) * (1 - ((float) ($get('discount_percentage') ?? 0) / 100)) * (float) $state, 2),
                                    ))
                                    ->columnSpan(6),

                                TextInput::make('line_total')
                                    ->label('Line Total (LKR)')
                                    ->numeric()
                                    ->prefix('LKR')
                                    ->readOnly()
                                    ->default(0)
                                    ->columnSpan(6),
                            ]),
                    ]),
            ]);
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Order Overview')
                    ->columns(4)
                    ->schema([
                        TextEntry::make('order_number')->label('Order No')->badge()->color('primary'),
                        TextEntry::make('invoice_number')->label('Invoice No')->badge()->color('info')->placeholder('Generated when Ready'),
                        TextEntry::make('status')
                            ->badge()
                            ->formatStateUsing(fn (string $state): string => str($state)->replace('_', ' ')->title()->toString())
                            ->color(fn (string $state): string => match ($state) {
                                Order::STATUS_DELIVERED => 'success',
                                Order::STATUS_CANCELLED => 'danger',
                                Order::STATUS_OUT_FOR_DELIVERY, Order::STATUS_READY => 'info',
                                Order::STATUS_ACCEPTED => 'primary',
                                default => 'warning',
                            }),
                        TextEntry::make('delivery_otp')
                            ->label('Delivery OTP')
                            ->badge()
                            ->color('warning')
                            ->placeholder('Generated on dispatch')
                            ->hidden(fn (): bool => DistributorContext::isSalesRep()),
                        TextEntry::make('shop.shop_name')->label('Shop')->weight('bold'),
                        TextEntry::make('salesRep.name')->label('Sales Rep / Driver')->placeholder('Unassigned'),
                        TextEntry::make('payment_method')
                            ->label('Payment')
                            ->formatStateUsing(fn (string $state): string => $state === Order::PAYMENT_CREDIT ? 'Credit' : 'Cash on Delivery'),
                        TextEntry::make('total_amount')->label('Order Total')->money('LKR')->weight('bold'),
                    ]),

                Section::make('Order Items')
                    ->schema([
                        RepeatableEntry::make('items')
                            ->hiddenLabel()
                            ->columns(5)
                            ->schema([
                                TextEntry::make('product_name')->label('Product')->weight('bold')->columnSpan(2),
                                TextEntry::make('unit_price')->label('Unit Price')->money('LKR'),
                                TextEntry::make('quantity')->label('Qty'),
                                TextEntry::make('line_total')->label('Total')->money('LKR')->weight('bold'),
                            ]),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('created_at', 'desc')
            ->columns([
                Tables\Columns\TextColumn::make('order_number')
                    ->label('Order / Invoice')
                    ->badge()
                    ->color('primary')
                    ->description(fn (Order $record): ?string => $record->invoice_number ? "Inv: {$record->invoice_number}" : null)
                    ->searchable(['order_number', 'invoice_number'])
                    ->sortable(),

                Tables\Columns\TextColumn::make('shop.shop_name')
                    ->label('Retail Shop')
                    ->description(fn (Order $record): ?string => $record->shop?->contact_no)
                    ->searchable()
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('payment_method')
                    ->label('Payment')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => $state === Order::PAYMENT_CREDIT ? 'Credit' : 'COD')
                    ->color(fn (string $state): string => $state === Order::PAYMENT_CREDIT ? 'warning' : 'info')
                    ->description(fn (Order $record): string => ucfirst($record->payment_status)),

                Tables\Columns\TextColumn::make('total_amount')
                    ->label('Total')
                    ->money('LKR')
                    ->weight('bold')
                    ->sortable(),

                Tables\Columns\TextColumn::make('status')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => str($state)->replace('_', ' ')->title()->toString())
                    ->color(fn (string $state): string => match ($state) {
                        Order::STATUS_DELIVERED => 'success',
                        Order::STATUS_CANCELLED => 'danger',
                        Order::STATUS_OUT_FOR_DELIVERY, Order::STATUS_READY => 'info',
                        Order::STATUS_ACCEPTED => 'primary',
                        default => 'warning',
                    })
                    ->sortable(),

                Tables\Columns\TextColumn::make('created_at')
                    ->label('Placed')
                    ->date('M d, Y')
                    ->sortable(),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->options([
                        Order::STATUS_PENDING => 'New Orders (Pending)',
                        Order::STATUS_ACCEPTED => 'Accepted',
                        Order::STATUS_READY => 'Ready for Delivery',
                        Order::STATUS_OUT_FOR_DELIVERY => 'Out for Delivery',
                        Order::STATUS_DELIVERED => 'Delivered',
                        Order::STATUS_CANCELLED => 'Cancelled',
                    ]),
                SelectFilter::make('payment_method')
                    ->label('Payment')
                    ->options([
                        Order::PAYMENT_COD => 'Cash on Delivery',
                        Order::PAYMENT_CREDIT => 'Credit',
                    ]),
            ])
            ->recordActions([
                static::makeAcceptAction(),
                static::makeReadyAction(),
                static::makeInvoiceAction(),
                static::makeDispatchAction(),
                static::makeDeliverAction(),
                static::makeCancelAction(),
                ViewAction::make()->color('gray'),
            ])
            ->emptyStateHeading('No orders yet')
            ->emptyStateDescription('Orders placed by retail shops or recorded by your team will appear here.');
    }

    public static function makeAcceptAction(): Action
    {
        return Action::make('accept')
            ->label('Accept')
            ->icon('heroicon-o-check-circle')
            ->color('success')
            ->requiresConfirmation()
            ->modalDescription('Accepting this order will automatically deduct ordered quantities from stock batches (FIFO).')
            ->visible(fn (Order $record): bool => DistributorContext::isDistributorOwner() && $record->status === Order::STATUS_PENDING)
            ->action(function (Order $record): void {
                try {
                    app(InventoryService::class)->acceptOrder($record);

                    Notification::make()
                        ->title('Order Accepted & Stock Deducted')
                        ->body("Order {$record->order_number} accepted and stock updated automatically.")
                        ->success()
                        ->send();
                } catch (RuntimeException $e) {
                    Notification::make()
                        ->title('Cannot Accept Order')
                        ->body($e->getMessage())
                        ->danger()
                        ->send();
                }
            });
    }

    public static function makeReadyAction(): Action
    {
        return Action::make('markReady')
            ->label('Ready for Delivery')
            ->icon('heroicon-o-cube')
            ->color('info')
            ->requiresConfirmation()
            ->modalDescription('Marks order packed and generates a Printable Invoice for the delivery lorry.')
            ->visible(fn (Order $record): bool => DistributorContext::isDistributorOwner() && $record->status === Order::STATUS_ACCEPTED)
            ->action(function (Order $record): void {
                app(InventoryService::class)->markReadyForDelivery($record);

                Notification::make()
                    ->title('Ready for Delivery — Invoice Generated')
                    ->body("Invoice {$record->fresh()->invoice_number} is now ready to print.")
                    ->success()
                    ->send();
            });
    }

    public static function makeInvoiceAction(): Action
    {
        return Action::make('printInvoice')
            ->label('Invoice')
            ->icon('heroicon-o-printer')
            ->color('gray')
            ->openUrlInNewTab()
            ->visible(fn (Order $record): bool => filled($record->invoice_number))
            ->url(fn (Order $record): string => route('distributor.orders.invoice', ['order' => $record->id]));
    }

    public static function makeDispatchAction(): Action
    {
        return Action::make('dispatch')
            ->label('Out for Delivery')
            ->icon('heroicon-o-truck')
            ->color('warning')
            ->visible(fn (Order $record): bool => DistributorContext::isDistributorOwner() && $record->status === Order::STATUS_READY)
            ->schema([
                Select::make('sales_rep_id')
                    ->label('Assign Sales Rep / Driver (Optional)')
                    ->options(fn () => SalesRep::forCurrentDistributor()->where('is_active', true)->pluck('name', 'id'))
                    ->default(fn (Order $record) => $record->sales_rep_id)
                    ->searchable(),
            ])
            ->action(function (Order $record, array $data): void {
                $otp = app(InventoryService::class)->dispatchOrder($record, $data['sales_rep_id'] ?? null);

                Notification::make()
                    ->title('Order Out for Delivery')
                    ->body("Order {$record->order_number} dispatched. Delivery OTP: {$otp}")
                    ->success()
                    ->send();
            });
    }

    public static function makeDeliverAction(): Action
    {
        return Action::make('confirmDelivery')
            ->label('Confirm Delivery')
            ->icon('heroicon-o-check-badge')
            ->color('success')
            ->visible(fn (Order $record): bool => $record->status === Order::STATUS_OUT_FOR_DELIVERY)
            ->schema([
                TextInput::make('otp')
                    ->label(fn (): string => DistributorContext::isSalesRep()
                        ? 'Delivery OTP or QR Scan (Enter 6-digit code or scan QR from Shop Owner)'
                        : 'Delivery OTP / QR Scan (Leave blank for manual confirmation)')
                    ->placeholder('Enter 6-digit OTP or scan delivery QR code')
                    ->required(fn (): bool => DistributorContext::isSalesRep()),
            ])
            ->action(function (Order $record, array $data): void {
                try {
                    app(InventoryService::class)->confirmDelivery($record, $data['otp'] ?? null);

                    Notification::make()
                        ->title('Delivery Confirmed')
                        ->body("Order {$record->order_number} marked as Delivered.")
                        ->success()
                        ->send();
                } catch (RuntimeException $e) {
                    Notification::make()
                        ->title('OTP Verification Failed')
                        ->body($e->getMessage())
                        ->danger()
                        ->send();
                }
            });
    }

    public static function makeCancelAction(): Action
    {
        return Action::make('cancelOrder')
            ->label('Cancel')
            ->icon('heroicon-o-x-circle')
            ->color('danger')
            ->requiresConfirmation()
            ->modalHeading('Cancel Wholesale Order')
            ->modalDescription('Cancelling an accepted/ready order will automatically restore FIFO warehouse stock and reverse any credit balance added to the shop.')
            ->visible(fn (Order $record): bool => DistributorContext::isDistributorOwner()
                && in_array($record->status, [Order::STATUS_PENDING, Order::STATUS_ACCEPTED, Order::STATUS_READY], true))
            ->schema([
                Textarea::make('reason')
                    ->label('Cancellation Reason (Optional)')
                    ->placeholder('e.g. Out of stock, duplicate order, or requested by shop')
                    ->rows(2)
                    ->maxLength(255),
            ])
            ->action(function (Order $record, array $data): void {
                try {
                    app(InventoryService::class)->cancelOrder($record, $data['reason'] ?? null);

                    Notification::make()
                        ->title('Order Cancelled')
                        ->body("Order {$record->order_number} has been cancelled and stock/credit restored.")
                        ->warning()
                        ->send();
                } catch (RuntimeException $e) {
                    Notification::make()
                        ->title('Cannot Cancel Order')
                        ->body($e->getMessage())
                        ->danger()
                        ->send();
                }
            });
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListOrders::route('/'),
            'create' => Pages\CreateOrder::route('/create'),
            'view' => Pages\ViewOrder::route('/{record}'),
        ];
    }
}
