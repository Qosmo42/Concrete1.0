<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\ShopReturnResource\Pages;
use App\Models\Order;
use App\Models\Product;
use App\Models\ShopReturn;
use App\Services\InventoryService;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Notifications\Notification;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Components\Utilities\Set;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

class ShopReturnResource extends DistributorResourceBase
{
    protected static ?string $model = ShopReturn::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-arrow-path-rounded-square';

    protected static string | UnitEnum | null $navigationGroup = 'Returns';

    protected static ?string $navigationLabel = 'Shop Returns';

    protected static ?int $navigationSort = 2;

    public static function getNavigationBadge(): ?string
    {
        $pending = static::getModel()::forCurrentDistributor()
            ->where('status', ShopReturn::STATUS_PENDING)
            ->count();

        return $pending > 0 ? (string) $pending : null;
    }

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Shop Return Details')
                    ->columns(2)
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
                            ->required()
                            ->live(),

                        Select::make('order_id')
                            ->label('Related Order (Optional)')
                            ->options(fn (Get $get) => Order::forCurrentDistributor()
                                ->when($get('shop_id'), fn (Builder $q, $shopId) => $q->where('shop_id', $shopId))
                                ->latest()
                                ->limit(30)
                                ->pluck('order_number', 'id'))
                            ->searchable(),

                        Select::make('product_id')
                            ->label('Product')
                            ->options(fn () => Product::forCurrentDistributor()->orderBy('name')->pluck('name', 'id'))
                            ->searchable()
                            ->required()
                            ->live()
                            ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                                if ($product = Product::find($state)) {
                                    $set('unit_price', $product->net_wholesale_price);
                                    $set('total_amount', round($product->net_wholesale_price * (float) ($get('quantity') ?? 1), 2));
                                }
                            }),

                        Select::make('condition')
                            ->label('Item Condition')
                            ->options([
                                ShopReturn::CONDITION_RESELLABLE => 'Resellable (Can Restock)',
                                ShopReturn::CONDITION_DAMAGED => 'Damaged (Write-off)',
                                ShopReturn::CONDITION_EXPIRED => 'Expired (Write-off)',
                            ])
                            ->default(ShopReturn::CONDITION_DAMAGED)
                            ->required(),

                        TextInput::make('quantity')
                            ->label('Quantity')
                            ->numeric()
                            ->minValue(0.01)
                            ->default(1)
                            ->required()
                            ->live(onBlur: true)
                            ->afterStateUpdated(fn ($state, Get $get, Set $set) => $set('total_amount', round((float) $state * (float) ($get('unit_price') ?? 0), 2))),

                        TextInput::make('unit_price')
                            ->label('Unit Price (LKR)')
                            ->numeric()
                            ->prefix('LKR')
                            ->minValue(0)
                            ->default(0)
                            ->required()
                            ->live(onBlur: true)
                            ->afterStateUpdated(fn ($state, Get $get, Set $set) => $set('total_amount', round((float) $state * (float) ($get('quantity') ?? 0), 2))),

                        TextInput::make('total_amount')
                            ->label('Credit / Return Value (LKR)')
                            ->numeric()
                            ->prefix('LKR')
                            ->readOnly()
                            ->default(0),

                        DatePicker::make('return_date')
                            ->label('Return Date')
                            ->default(now())
                            ->required(),

                        TextInput::make('reason')
                            ->label('Reason')
                            ->required()
                            ->maxLength(255)
                            ->columnSpanFull(),

                        Textarea::make('notes')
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

                Tables\Columns\TextColumn::make('shop.shop_name')
                    ->label('Shop')
                    ->searchable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('product.name')
                    ->label('Product')
                    ->searchable(),

                Tables\Columns\TextColumn::make('quantity')
                    ->label('Qty'),

                Tables\Columns\TextColumn::make('condition')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => ucfirst($state))
                    ->color(fn (string $state): string => $state === ShopReturn::CONDITION_RESELLABLE ? 'success' : 'danger'),

                Tables\Columns\TextColumn::make('total_amount')
                    ->label('Value')
                    ->money('LKR')
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('status')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => ucfirst($state))
                    ->color(fn (string $state): string => match ($state) {
                        ShopReturn::STATUS_APPROVED => 'success',
                        ShopReturn::STATUS_REJECTED => 'danger',
                        default => 'warning',
                    }),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->options([
                        ShopReturn::STATUS_PENDING => 'Pending',
                        ShopReturn::STATUS_APPROVED => 'Approved',
                        ShopReturn::STATUS_REJECTED => 'Rejected',
                    ]),
            ])
            ->recordActions([
                Action::make('approve')
                    ->label('Approve')
                    ->icon('heroicon-o-check-circle')
                    ->color('success')
                    ->visible(fn (ShopReturn $record): bool => $record->status === ShopReturn::STATUS_PENDING)
                    ->schema([
                        Toggle::make('restock')
                            ->label('Add back to sellable inventory (if Resellable)')
                            ->default(fn (ShopReturn $record): bool => $record->condition === ShopReturn::CONDITION_RESELLABLE),
                    ])
                    ->action(function (ShopReturn $record, array $data): void {
                        app(InventoryService::class)->approveShopReturn($record, (bool) ($data['restock'] ?? false));

                        Notification::make()
                            ->title('Shop Return Approved')
                            ->body("Return {$record->return_no} approved and shop credit balance adjusted.")
                            ->success()
                            ->send();
                    }),

                Action::make('reject')
                    ->label('Reject')
                    ->icon('heroicon-o-x-circle')
                    ->color('danger')
                    ->requiresConfirmation()
                    ->visible(fn (ShopReturn $record): bool => $record->status === ShopReturn::STATUS_PENDING)
                    ->action(fn (ShopReturn $record) => $record->update(['status' => ShopReturn::STATUS_REJECTED])),
            ])
            ->emptyStateHeading('No shop returns yet')
            ->emptyStateDescription('Record or approve returned items from retail shops.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListShopReturns::route('/'),
            'create' => Pages\CreateShopReturn::route('/create'),
        ];
    }
}
