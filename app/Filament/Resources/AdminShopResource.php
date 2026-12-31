<?php

namespace App\Filament\Resources;

use App\Filament\Pages\ShopAnalytics;
use App\Filament\Resources\AdminShopResource\Pages;
use App\Models\Distributor;
use App\Models\Shop;
use BackedEnum;
use Filament\Actions\Action;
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

class AdminShopResource extends Resource
{
    protected static ?string $model = Shop::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-building-storefront';

    protected static string | UnitEnum | null $navigationGroup = 'Shop Management';

    protected static ?string $navigationLabel = 'Registered Shops';

    protected static ?string $modelLabel = 'Registered Shop';

    protected static ?string $pluralModelLabel = 'Registered Shops';

    protected static ?string $slug = 'shops';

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
                Section::make('Shop & Connected Distributor Details')
                    ->columnSpanFull()
                    ->columns(4)
                    ->schema([
                        TextEntry::make('shop_name')->label('Shop Name')->weight('bold')->columnSpan(2),
                        TextEntry::make('distributor.business_name')->label('Supplying Distributor')->badge()->color('primary'),
                        TextEntry::make('status')
                            ->badge()
                            ->formatStateUsing(fn (string $state): string => ucfirst($state))
                            ->color(fn (string $state): string => match ($state) {
                                Shop::STATUS_APPROVED => 'success',
                                Shop::STATUS_SUSPENDED => 'danger',
                                default => 'warning',
                            }),
                        TextEntry::make('owner_name')->label('Owner Name'),
                        TextEntry::make('contact_no')->label('Contact No'),
                        TextEntry::make('email')->label('Login Email'),
                        TextEntry::make('location')->label('Location'),
                        TextEntry::make('credit_limit')->label('Credit Limit')->money('LKR'),
                        TextEntry::make('credit_balance')->label('Used Credit')->money('LKR')->color('warning'),
                        TextEntry::make('available_credit')
                            ->label('Available Credit')
                            ->state(fn (Shop $record): float => $record->available_credit)
                            ->money('LKR')
                            ->color('success'),
                        TextEntry::make('all_distributors')
                            ->label('All Connected Distributors')
                            ->state(function (Shop $record): string {
                                $names = Shop::query()
                                    ->with('distributor')
                                    ->where(function ($q) use ($record): void {
                                        if ($record->user_id) {
                                            $q->where('user_id', $record->user_id);
                                        }
                                        if (filled($record->email)) {
                                            $q->orWhereRaw('LOWER(email) = ?', [strtolower($record->email)]);
                                        }
                                    })
                                    ->get()
                                    ->pluck('distributor.business_name')
                                    ->filter()
                                    ->unique()
                                    ->values()
                                    ->all();

                                return ! empty($names) ? implode(', ', $names) : ($record->distributor?->business_name ?? '—');
                            }),
                    ]),

                Section::make('Recent Wholesale Orders for This Shop Account')
                    ->columnSpanFull()
                    ->schema([
                        RepeatableEntry::make('orders')
                            ->hiddenLabel()
                            ->columns(5)
                            ->schema([
                                TextEntry::make('order_number')->label('Order No')->badge()->color('primary'),
                                TextEntry::make('payment_method')
                                    ->label('Payment')
                                    ->formatStateUsing(fn (string $state): string => $state === 'credit' ? 'Credit' : 'COD'),
                                TextEntry::make('total_amount')->label('Total')->money('LKR')->weight('bold'),
                                TextEntry::make('status')
                                    ->badge()
                                    ->formatStateUsing(fn (string $state): string => str($state)->replace('_', ' ')->title()->toString()),
                                TextEntry::make('created_at')->label('Placed')->date('M d, Y'),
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
            ->modifyQueryUsing(fn ($query) => $query->with(['distributor', 'user'])->withCount('orders'))
            ->columns([
                Tables\Columns\TextColumn::make('shop_name')
                    ->label('Shop')
                    ->description(fn (Shop $record): string => trim("{$record->owner_name} • {$record->contact_no}"))
                    ->searchable(['shop_name', 'owner_name', 'email', 'contact_no', 'location'])
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('distributor.business_name')
                    ->label('Distributor')
                    ->badge()
                    ->color('primary')
                    ->description(function (Shop $record): ?string {
                        $otherCount = Shop::query()
                            ->where('id', '!=', $record->id)
                            ->where(function ($q) use ($record): void {
                                if ($record->user_id) {
                                    $q->where('user_id', $record->user_id);
                                }
                                if (filled($record->email)) {
                                    $q->orWhereRaw('LOWER(email) = ?', [strtolower($record->email)]);
                                }
                            })
                            ->count();

                        return $otherCount > 0 ? "+{$otherCount} other distributor(s)" : null;
                    })
                    ->searchable()
                    ->sortable(),

                Tables\Columns\TextColumn::make('location')
                    ->label('Location')
                    ->limit(28)
                    ->toggleable(),

                Tables\Columns\TextColumn::make('orders_count')
                    ->label('Orders')
                    ->badge()
                    ->color('info')
                    ->sortable(),

                Tables\Columns\TextColumn::make('credit_balance')
                    ->label('Credit Used / Limit')
                    ->money('LKR')
                    ->description(fn (Shop $record): string => 'Limit: LKR ' . number_format((float) $record->credit_limit, 2))
                    ->sortable(),

                Tables\Columns\TextColumn::make('status')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => ucfirst($state))
                    ->color(fn (string $state): string => match ($state) {
                        Shop::STATUS_APPROVED => 'success',
                        Shop::STATUS_SUSPENDED => 'danger',
                        default => 'warning',
                    })
                    ->sortable(),
            ])
            ->filters([
                SelectFilter::make('distributor_id')
                    ->label('Distributor')
                    ->options(fn () => Distributor::orderBy('business_name')->pluck('business_name', 'id')->all())
                    ->searchable(),
                SelectFilter::make('status')
                    ->options([
                        Shop::STATUS_APPROVED => 'Approved',
                        Shop::STATUS_PENDING => 'Pending',
                        Shop::STATUS_SUSPENDED => 'Suspended',
                    ]),
            ])
            ->recordActions([
                ViewAction::make()->color('gray'),
                Action::make('analytics')
                    ->label('Analytics')
                    ->icon('heroicon-o-chart-bar')
                    ->color('warning')
                    ->visible(fn (Shop $record): bool => filled($record->user_id))
                    ->url(fn (Shop $record): string => ShopAnalytics::getUrl(['shop_user_id' => $record->user_id])),
            ])
            ->emptyStateHeading('No registered shops yet')
            ->emptyStateDescription('Shops added by distributors will appear here with their supplying distributors and credit details.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListAdminShops::route('/'),
            'view' => Pages\ViewAdminShop::route('/{record}'),
        ];
    }
}
