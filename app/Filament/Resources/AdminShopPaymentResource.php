<?php

namespace App\Filament\Resources;

use App\Filament\Resources\AdminShopPaymentResource\Pages;
use App\Models\Distributor;
use App\Models\Shop;
use App\Models\ShopPayment;
use BackedEnum;
use Filament\Resources\Resource;
use Filament\Tables;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Grouping\Group;
use Filament\Tables\Table;
use UnitEnum;

class AdminShopPaymentResource extends Resource
{
    protected static ?string $model = ShopPayment::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-banknotes';

    protected static string | UnitEnum | null $navigationGroup = 'Orders & Payments';

    protected static ?string $navigationLabel = 'Shop Payments';

    protected static ?string $modelLabel = 'Shop Payment';

    protected static ?string $pluralModelLabel = 'All Shop Payments';

    protected static ?string $slug = 'shop-payments';

    protected static ?int $navigationSort = 2;

    public static function canCreate(): bool
    {
        return false;
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('payment_date', 'desc')
            ->groups([
                Group::make('distributor.business_name')
                    ->label('Distributor')
                    ->collapsible(),
            ])
            ->defaultGroup('distributor.business_name')
            ->modifyQueryUsing(fn ($query) => $query->with(['distributor', 'shop', 'order']))
            ->columns([
                Tables\Columns\TextColumn::make('payment_reference')
                    ->label('Ref No')
                    ->badge()
                    ->color('primary')
                    ->searchable(),

                Tables\Columns\TextColumn::make('distributor.business_name')
                    ->label('Distributor')
                    ->badge()
                    ->color('info')
                    ->searchable()
                    ->sortable(),

                Tables\Columns\TextColumn::make('shop.shop_name')
                    ->label('Retail Shop')
                    ->description(fn (ShopPayment $record): ?string => $record->order?->order_number ? "Order: {$record->order->order_number}" : null)
                    ->searchable()
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\ImageColumn::make('bank_slip')
                    ->label('Slip')
                    ->disk(\App\Support\MediaStorage::disk())
                    ->size(38)
                    ->placeholder('—'),

                Tables\Columns\TextColumn::make('amount')
                    ->label('Amount')
                    ->money('LKR')
                    ->weight('bold')
                    ->sortable(),

                Tables\Columns\TextColumn::make('payment_method')
                    ->label('Method')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => str($state)->replace('_', ' ')->title()->toString())
                    ->color('gray'),

                Tables\Columns\TextColumn::make('status')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => ucfirst($state))
                    ->color(fn (string $state): string => match ($state) {
                        ShopPayment::STATUS_APPROVED => 'success',
                        ShopPayment::STATUS_REJECTED => 'danger',
                        default => 'warning',
                    })
                    ->sortable(),

                Tables\Columns\TextColumn::make('payment_date')
                    ->label('Date')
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
                    ->options([
                        ShopPayment::STATUS_PENDING => 'Pending',
                        ShopPayment::STATUS_APPROVED => 'Approved',
                        ShopPayment::STATUS_REJECTED => 'Rejected',
                    ]),
                SelectFilter::make('payment_method')
                    ->label('Method')
                    ->options([
                        'cash' => 'Cash',
                        'bank_transfer' => 'Bank Transfer',
                        'cheque' => 'Cheque',
                    ]),
            ])
            ->emptyStateHeading('No shop payments recorded yet');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListAdminShopPayments::route('/'),
        ];
    }
}
