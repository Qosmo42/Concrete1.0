<?php

namespace App\Filament\Resources;

use App\Filament\Resources\AdminOrderResource\Pages;
use App\Models\Distributor;
use App\Models\Order;
use App\Models\Shop;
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
use UnitEnum;

class AdminOrderResource extends Resource
{
    protected static ?string $model = Order::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-shopping-bag';

    protected static string | UnitEnum | null $navigationGroup = 'Orders & Payments';

    protected static ?string $navigationLabel = 'All Orders';

    protected static ?string $modelLabel = 'Wholesale Order';

    protected static ?string $pluralModelLabel = 'All Wholesale Orders';

    protected static ?string $slug = 'orders';

    protected static ?int $navigationSort = 1;

    public static function canCreate(): bool
    {
        return false;
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema
            ->columns(1)
            ->components([
                Section::make('Order & Payment Summary')
                    ->columnSpanFull()
                    ->columns(4)
                    ->schema([
                        TextEntry::make('order_number')->label('Order No')->badge()->color('primary'),
                        TextEntry::make('invoice_number')->label('Invoice No')->badge()->color('info')->placeholder('Not generated'),
                        TextEntry::make('distributor.business_name')->label('Distributor')->weight('bold'),
                        TextEntry::make('shop.shop_name')->label('Retail Shop')->weight('bold'),
                        TextEntry::make('payment_method')
                            ->label('Payment Method')
                            ->badge()
                            ->formatStateUsing(fn (string $state): string => $state === Order::PAYMENT_CREDIT ? 'Credit' : 'Cash on Delivery')
                            ->color(fn (string $state): string => $state === Order::PAYMENT_CREDIT ? 'warning' : 'info'),
                        TextEntry::make('payment_status')
                            ->label('Payment Status')
                            ->badge()
                            ->formatStateUsing(fn (string $state): string => ucfirst($state))
                            ->color(fn (string $state): string => match ($state) {
                                Order::PAYMENT_STATUS_PAID => 'success',
                                Order::PAYMENT_STATUS_PARTIAL => 'warning',
                                default => 'danger',
                            }),
                        TextEntry::make('status')
                            ->label('Order Status')
                            ->badge()
                            ->formatStateUsing(fn (string $state): string => str($state)->replace('_', ' ')->title()->toString())
                            ->color(fn (string $state): string => match ($state) {
                                Order::STATUS_DELIVERED => 'success',
                                Order::STATUS_CANCELLED => 'danger',
                                Order::STATUS_OUT_FOR_DELIVERY, Order::STATUS_READY => 'info',
                                Order::STATUS_ACCEPTED => 'primary',
                                default => 'warning',
                            }),
                        TextEntry::make('total_amount')->label('Order Total')->money('LKR')->weight('bold'),
                        TextEntry::make('salesRep.name')->label('Sales Rep / Driver')->placeholder('Unassigned'),
                        TextEntry::make('created_at')->label('Placed On')->dateTime('M d, Y h:i A'),
                        TextEntry::make('delivered_at')->label('Delivered On')->dateTime('M d, Y h:i A')->placeholder('—'),
                        TextEntry::make('notes')->placeholder('No notes'),
                    ]),

                Section::make('Ordered Line Items')
                    ->columnSpanFull()
                    ->schema([
                        RepeatableEntry::make('items')
                            ->hiddenLabel()
                            ->columns(5)
                            ->schema([
                                TextEntry::make('product_name')->label('Product')->weight('bold')->columnSpan(2),
                                TextEntry::make('unit_price')->label('Unit Price')->money('LKR'),
                                TextEntry::make('quantity')
                                    ->label('Qty')
                                    ->formatStateUsing(fn ($state): string => rtrim(rtrim(number_format((float) $state, 2, '.', ''), '0'), '.')),
                                TextEntry::make('line_total')->label('Line Total')->money('LKR')->weight('bold'),
                            ]),
                    ]),

                Section::make('Payments Recorded Against This Order')
                    ->columnSpanFull()
                    ->schema([
                        RepeatableEntry::make('payments')
                            ->hiddenLabel()
                            ->columns(5)
                            ->schema([
                                TextEntry::make('payment_reference')->label('Ref No')->badge()->color('primary'),
                                TextEntry::make('amount')->label('Amount')->money('LKR')->weight('bold'),
                                TextEntry::make('payment_method')
                                    ->label('Method')
                                    ->formatStateUsing(fn (string $state): string => str($state)->replace('_', ' ')->title()->toString()),
                                TextEntry::make('status')
                                    ->badge()
                                    ->formatStateUsing(fn (string $state): string => ucfirst($state)),
                                TextEntry::make('payment_date')->label('Date')->date('M d, Y'),
                            ]),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('created_at', 'desc')
            ->groups([
                Group::make('distributor.business_name')
                    ->label('Distributor')
                    ->collapsible(),
            ])
            ->defaultGroup('distributor.business_name')
            ->modifyQueryUsing(fn ($query) => $query->with(['distributor', 'shop', 'salesRep']))
            ->columns([
                Tables\Columns\TextColumn::make('order_number')
                    ->label('Order / Invoice')
                    ->badge()
                    ->color('primary')
                    ->description(fn (Order $record): ?string => $record->invoice_number ? "Inv: {$record->invoice_number}" : null)
                    ->searchable(['order_number', 'invoice_number'])
                    ->sortable(),

                Tables\Columns\TextColumn::make('distributor.business_name')
                    ->label('Distributor')
                    ->badge()
                    ->color('info')
                    ->searchable()
                    ->sortable(),

                Tables\Columns\TextColumn::make('shop.shop_name')
                    ->label('Retail Shop')
                    ->description(fn (Order $record): ?string => $record->shop?->owner_name)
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
                SelectFilter::make('distributor_id')
                    ->label('Distributor')
                    ->options(fn () => Distributor::orderBy('business_name')->pluck('business_name', 'id')->all())
                    ->searchable(),
                SelectFilter::make('shop_id')
                    ->label('Shop (Shop-Wise)')
                    ->options(fn () => Shop::with('distributor')
                        ->orderBy('shop_name')
                        ->get()
                        ->mapWithKeys(fn (Shop $s) => [
                            $s->id => "{$s->shop_name}" . ($s->distributor ? " ({$s->distributor->business_name})" : ''),
                        ])
                        ->all())
                    ->searchable(),
                SelectFilter::make('status')
                    ->label('Order Status')
                    ->options([
                        Order::STATUS_PENDING => 'Pending',
                        Order::STATUS_ACCEPTED => 'Accepted',
                        Order::STATUS_READY => 'Ready for Delivery',
                        Order::STATUS_OUT_FOR_DELIVERY => 'Out for Delivery',
                        Order::STATUS_DELIVERED => 'Delivered',
                        Order::STATUS_CANCELLED => 'Cancelled',
                    ]),
                SelectFilter::make('payment_status')
                    ->label('Payment Status')
                    ->options([
                        Order::PAYMENT_STATUS_UNPAID => 'Unpaid',
                        Order::PAYMENT_STATUS_PARTIAL => 'Partial',
                        Order::PAYMENT_STATUS_PAID => 'Paid',
                    ]),
            ])
            ->recordActions([
                ViewAction::make()->color('gray'),
            ])
            ->emptyStateHeading('No wholesale orders placed yet');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListAdminOrders::route('/'),
            'view' => Pages\ViewAdminOrder::route('/{record}'),
        ];
    }
}
